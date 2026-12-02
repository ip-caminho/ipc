import { convexTest } from "convex-test";
import { describe, it, expect, vi } from "vitest";
import { api, internal } from "../../_generated/api";
import type { Doc } from "../../_generated/dataModel";
import schema from "../../schema";
import { modules } from "../../test.setup";
import { extrairFrases } from "../iaHelpers";
import { as, seedUser, seedUserComMembro } from "../../__tests__/helpers";

async function seedAdmin(t: ReturnType<typeof convexTest>) {
  const userId = await t.run(async (ctx) => ctx.db.insert("users", {}));
  await t.run(async (ctx) => {
    const eid = await ctx.db.insert("entidades", {
      tipoEntidade: "PF",
      papeis: [],
      status: "ATIVO",
      nomeCompleto: "Admin",
    });
    await ctx.db.insert("membros", { entidadeId: eid, role: "admin", userId });
  });
  return t.withIdentity({ subject: `${userId}|s` });
}

async function seedSermao(t: ReturnType<typeof convexTest>, extra: Partial<Doc<"gravacoes">> = {}) {
  return t.run(async (ctx) =>
    ctx.db.insert("gravacoes", {
      titulo: "Sermao Teste",
      tipo: "SERMAO",
      data: "2026-06-01",
      status: "PUBLICADO",
      ...extra,
    })
  );
}

const RESULTADO = {
  temaCentral: { titulo: "Tema", passagemBiblica: "Jo 3.16" },
  fraseChave: "Frase chave do sermao",
  frasesRedesSociais: ["Frase social 1", "Frase social 2"],
};

describe("extrairFrases", () => {
  it("junta fraseChave + frasesRedesSociais e ignora vazios", () => {
    expect(extrairFrases(RESULTADO)).toEqual([
      "Frase chave do sermao",
      "Frase social 1",
      "Frase social 2",
    ]);
    expect(extrairFrases({ frasesRedesSociais: ["", "  ", "ok"] })).toEqual(["ok"]);
    expect(extrairFrases({})).toBeUndefined();
    expect(extrairFrases(null)).toBeUndefined();
  });
});

describe("gravacoesIA (campos pesados separados)", () => {
  it("list e listRecentesByTipo nao retornam campos pesados legados", async () => {
    const t = convexTest(schema, modules);
    const admin = await seedAdmin(t);
    await seedSermao(t, { iaTranscricao: "legado", iaResultado: RESULTADO });

    const lista = await admin.query(api.gravacoes.queries.list, {});
    expect(lista).toHaveLength(1);
    expect("iaTranscricao" in lista[0]).toBe(false);
    expect("iaResultado" in lista[0]).toBe(false);

    const recentes = await admin.query(api.gravacoes.queries.listRecentesByTipo, {
      tipo: "SERMAO",
    });
    expect(recentes).toHaveLength(1);
    expect("iaTranscricao" in recentes[0]).toBe(false);
    expect("iaResultado" in recentes[0]).toBe(false);
  });

  it("list e listRecentesByTipo nao retornam resumo, descricao nem iaFrases (#383)", async () => {
    const t = convexTest(schema, modules);
    const admin = await seedAdmin(t);
    await seedSermao(t, {
      resumo: "Resumo da IA",
      descricao: "Descricao da IA",
      iaFrases: ["Frase 1", "Frase 2"],
    });

    const lista = await admin.query(api.gravacoes.queries.list, {});
    expect(lista).toHaveLength(1);
    const recentes = await admin.query(api.gravacoes.queries.listRecentesByTipo, {
      tipo: "SERMAO",
    });
    expect(recentes).toHaveLength(1);
    for (const item of [lista[0], recentes[0]]) {
      expect(item.titulo).toBe("Sermao Teste");
      expect("resumo" in item).toBe(false);
      expect("descricao" in item).toBe(false);
      expect("iaFrases" in item).toBe(false);
    }
  });

  it("list e listRecentesByTipo nao retornam iaAvisos, iaStatus nem iaErro", async () => {
    const t = convexTest(schema, modules);
    const admin = await seedAdmin(t);
    await seedSermao(t, {
      iaAvisos: [{ titulo: "Aviso", descricao: "Descricao do aviso" }],
      iaStatus: "ERRO",
      iaErro: "falha antiga",
    });

    const lista = await admin.query(api.gravacoes.queries.list, {});
    expect(lista).toHaveLength(1);
    const recentes = await admin.query(api.gravacoes.queries.listRecentesByTipo, {
      tipo: "SERMAO",
    });
    expect(recentes).toHaveLength(1);
    for (const item of [lista[0], recentes[0]]) {
      expect(item.titulo).toBe("Sermao Teste");
      expect("iaAvisos" in item).toBe(false);
      expect("iaStatus" in item).toBe(false);
      expect("iaErro" in item).toBe(false);
    }
  });

  it("migrarIaParaTabela move campos legados e limpa a gravacao", async () => {
    const t = convexTest(schema, modules);
    const id = await seedSermao(t, { iaTranscricao: "legado", iaResultado: RESULTADO });
    const semIa = await seedSermao(t, { titulo: "Sem IA" });

    const res = await t.mutation(internal.gravacoes.migrations.migrarIaParaTabela, {});
    expect(res.isDone).toBe(true);
    expect(res.movidos).toBe(1);

    await t.run(async (ctx) => {
      const g = await ctx.db.get(id);
      expect(g!.iaTranscricao).toBeUndefined();
      expect(g!.iaResultado).toBeUndefined();
      expect(g!.iaFrases).toEqual([
        "Frase chave do sermao",
        "Frase social 1",
        "Frase social 2",
      ]);

      const ia = await ctx.db
        .query("gravacoesIA")
        .withIndex("by_gravacao", (q) => q.eq("gravacaoId", id))
        .first();
      expect(ia!.transcricao).toBe("legado");
      expect(ia!.resultado).toEqual(RESULTADO);

      const outras = await ctx.db
        .query("gravacoesIA")
        .withIndex("by_gravacao", (q) => q.eq("gravacaoId", semIa))
        .collect();
      expect(outras).toHaveLength(0);
    });
  });
});

describe("/subir-audio publica direto sem processamento", () => {
  const AUDIO_URL = "https://cdn.yhc.com.br/gravacoes-audio/x.mp3";
  // Relogio fixo (12h em Sao Paulo): o teste nao depende de quando nem de onde roda
  const AGORA = "2026-12-02T15:00:00Z";
  const HOJE = "2026-12-02";
  const AMANHA = "2026-12-03";

  // Stub do token de teste, como em producao o token vem de AUDIO_UPLOAD_TOKEN.
  // So o Date e simulado; os timers reais continuam (o convex-test usa setTimeout).
  async function comToken(
    fn: (t: ReturnType<typeof convexTest>) => Promise<void>,
    agora: string = AGORA,
  ) {
    vi.stubEnv("AUDIO_UPLOAD_TOKEN", "token-de-teste");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(agora));
    try {
      await fn(convexTest(schema, modules));
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    }
  }

  async function totalGravacoes(t: ReturnType<typeof convexTest>) {
    return t.run(async (ctx) => (await ctx.db.query("gravacoes").collect()).length);
  }

  it("sermao: PUBLICADO, titulo e textoBase iguais a passagem aparada, descricao 'Enviado por', log de criacao", async () => {
    await comToken(async (t) => {
      const { id } = await t.mutation(api.gravacoes.publicUpload.create, {
        token: "token-de-teste",
        tipo: "SERMAO",
        audioUrl: AUDIO_URL,
        titulo: "  Romanos 8:28-30  ",
        data: HOJE,
        nome: "Fulano",
        observacao: "Culto de domingo",
      });

      await t.run(async (ctx) => {
        const g = await ctx.db.get(id);
        expect(g!.status).toBe("PUBLICADO");
        expect(g!.iaStatus).toBeUndefined();
        expect(g!.titulo).toBe("Romanos 8:28-30");
        expect(g!.textoBase).toBe("Romanos 8:28-30");
        expect(g!.descricao).toBe("Enviado por Fulano. Culto de domingo");
        const agendadas = await ctx.db.system.query("_scheduled_functions").collect();
        expect(agendadas).toHaveLength(0);
        // Banco de teste novo: o unico log e o desta criacao
        const logs = await ctx.db.query("auditLogs").collect();
        expect(logs).toHaveLength(1);
        expect(logs[0].referenciaTabela).toBe("gravacoes");
        expect(logs[0].referenciaId).toBe(id);
        expect(logs[0].action).toBe("CREATE");
        expect(logs[0].userId).toBeUndefined();
        expect(logs[0].field).toBe("origem");
        expect(logs[0].to).toBe("link público de envio");
      });
    });
  });

  it("palestra: grava o titulo e nao grava textoBase", async () => {
    await comToken(async (t) => {
      const { id } = await t.mutation(api.gravacoes.publicUpload.create, {
        token: "token-de-teste",
        tipo: "PALESTRA",
        audioUrl: AUDIO_URL,
        titulo: "Estudo sobre oracao",
        data: HOJE,
      });

      await t.run(async (ctx) => {
        const g = await ctx.db.get(id);
        expect(g!.status).toBe("PUBLICADO");
        expect(g!.titulo).toBe("Estudo sobre oracao");
        expect(g!.textoBase).toBeUndefined();
      });
    });
  });

  it("titulo vazio ou so com espacos e recusado e nada e criado", async () => {
    await comToken(async (t) => {
      await expect(
        t.mutation(api.gravacoes.publicUpload.create, {
          token: "token-de-teste",
          tipo: "SERMAO",
          audioUrl: AUDIO_URL,
          titulo: "",
          data: HOJE,
        }),
      ).rejects.toThrow("Informe a passagem bíblica");
      await expect(
        t.mutation(api.gravacoes.publicUpload.create, {
          token: "token-de-teste",
          tipo: "PALESTRA",
          audioUrl: AUDIO_URL,
          titulo: "   ",
          data: HOJE,
        }),
      ).rejects.toThrow("Informe o título");
      expect(await totalGravacoes(t)).toBe(0);
    });
  });

  it("121 caracteres e recusado, exatamente 120 e aceito", async () => {
    await comToken(async (t) => {
      await expect(
        t.mutation(api.gravacoes.publicUpload.create, {
          token: "token-de-teste",
          tipo: "OUTRO",
          audioUrl: AUDIO_URL,
          titulo: "a".repeat(121),
          data: HOJE,
        }),
      ).rejects.toThrow("Texto muito longo");
      expect(await totalGravacoes(t)).toBe(0);

      const limite = "a".repeat(120);
      const { id } = await t.mutation(api.gravacoes.publicUpload.create, {
        token: "token-de-teste",
        tipo: "OUTRO",
        audioUrl: AUDIO_URL,
        titulo: limite,
        data: HOJE,
      });
      await t.run(async (ctx) => {
        expect((await ctx.db.get(id))!.titulo).toBe(limite);
      });
    });
  });

  it("token errado com titulo valido e recusado e nada e criado", async () => {
    await comToken(async (t) => {
      await expect(
        t.mutation(api.gravacoes.publicUpload.create, {
          token: "outro-token",
          tipo: "SERMAO",
          audioUrl: AUDIO_URL,
          titulo: "Romanos 8:28-30",
          data: HOJE,
        }),
      ).rejects.toThrow("Link invalido ou expirado");
      expect(await totalGravacoes(t)).toBe(0);
    });
  });

  it("token errado com titulo vazio recusa pelo token, sem revelar a regra do titulo", async () => {
    await comToken(async (t) => {
      await expect(
        t.mutation(api.gravacoes.publicUpload.create, {
          token: "outro-token",
          tipo: "SERMAO",
          audioUrl: AUDIO_URL,
          titulo: "",
          data: HOJE,
        }),
      ).rejects.toThrow("Link invalido ou expirado");
      expect(await totalGravacoes(t)).toBe(0);
    });
  });

  it("grava a data escolhida pelo voluntario, nao a de hoje", async () => {
    await comToken(async (t) => {
      const { id } = await t.mutation(api.gravacoes.publicUpload.create, {
        token: "token-de-teste",
        tipo: "SERMAO",
        audioUrl: AUDIO_URL,
        titulo: "Romanos 8:28-30",
        data: "2026-11-29",
      });
      await t.run(async (ctx) => {
        expect((await ctx.db.get(id))!.data).toBe("2026-11-29");
      });
    });
  });

  it("aceita a data de hoje em Sao Paulo, mesmo que em UTC ja seja o dia seguinte", async () => {
    // 23h30 de 02/12 em Sao Paulo = 02h30 de 03/12 em UTC
    await comToken(
      async (t) => {
        const { id } = await t.mutation(api.gravacoes.publicUpload.create, {
          token: "token-de-teste",
          tipo: "OUTRO",
          audioUrl: AUDIO_URL,
          titulo: "Culto de domingo",
          data: HOJE,
        });
        await t.run(async (ctx) => {
          expect((await ctx.db.get(id))!.data).toBe(HOJE);
        });
        await expect(
          t.mutation(api.gravacoes.publicUpload.create, {
            token: "token-de-teste",
            tipo: "OUTRO",
            audioUrl: AUDIO_URL,
            titulo: "Culto de domingo",
            data: AMANHA,
          }),
        ).rejects.toThrow("Data inválida");
      },
      "2026-12-03T02:30:00Z",
    );
  });

  it("data inexistente, fora do formato ou futura e recusada e nada e criado", async () => {
    await comToken(async (t) => {
      for (const data of ["2026-02-30", "30/11/2026", "", AMANHA]) {
        await expect(
          t.mutation(api.gravacoes.publicUpload.create, {
            token: "token-de-teste",
            tipo: "SERMAO",
            audioUrl: AUDIO_URL,
            titulo: "Romanos 8:28-30",
            data,
          }),
        ).rejects.toThrow("Data inválida");
      }
      expect(await totalGravacoes(t)).toBe(0);
    });
  });

  it("token errado com data invalida recusa pelo token, sem revelar a regra da data", async () => {
    await comToken(async (t) => {
      await expect(
        t.mutation(api.gravacoes.publicUpload.create, {
          token: "outro-token",
          tipo: "SERMAO",
          audioUrl: AUDIO_URL,
          titulo: "Romanos 8:28-30",
          data: "2026-02-30",
        }),
      ).rejects.toThrow("Link invalido ou expirado");
      expect(await totalGravacoes(t)).toBe(0);
    });
  });
});

describe("getById nao entrega os campos do antigo processamento por IA", () => {
  const CAMPOS_IA = [
    "iaTranscricao",
    "iaResultado",
    "iaFrases",
    "iaAvisos",
    "inicioAvisos",
    "fimAvisos",
    "iaStatus",
    "iaErro",
    "iaProcessadoEm",
    "iaProcessadoPor",
  ];

  // Gravacao antiga processada: texto, trecho do sermao e todos os campos de IA
  // (inclusive o legado dentro do proprio documento) mais uma linha em gravacoesIA.
  async function seedProcessada(t: ReturnType<typeof convexTest>) {
    const { membroId } = await seedUserComMembro(t, { role: "membro" });
    const id = await seedSermao(t, {
      titulo: "Sermao processado",
      pregadorNome: "Fulano de Tal",
      textoBase: "Jo 3.16",
      resumo: "Resumo guardado",
      descricao: "Descricao guardada",
      inicioSermao: 100,
      fimSermao: 900,
      audioUrl: "https://cdn.yhc.com.br/gravacoes-audio/x.mp3",
      iaTranscricao: "legado",
      iaResultado: RESULTADO,
      iaFrases: ["Frase 1"],
      iaAvisos: [{ titulo: "Aviso", descricao: "Descricao do aviso" }],
      inicioAvisos: 10,
      fimAvisos: 20,
      iaStatus: "CONCLUIDO",
      iaErro: "erro antigo",
      iaProcessadoEm: 1_780_000_000_000,
      iaProcessadoPor: membroId,
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("gravacoesIA", {
        gravacaoId: id,
        transcricao: "trans",
        resultado: RESULTADO,
      });
    });
    return id;
  }

  function expectSemCamposIa(g: object) {
    for (const campo of CAMPOS_IA) {
      expect(campo in g, campo).toBe(false);
    }
  }

  async function seedLinhaMembro(t: ReturnType<typeof convexTest>, permissions: string[]) {
    await t.run(async (ctx) => {
      await ctx.db.insert("rolePermissions", { role: "membro", permissions, updatedAt: Date.now() });
    });
  }

  it("quem tem gravacoes:update recebe resumo e descricao, sem os campos de IA", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "secretaria", permissions: ["gravacoes:update"] });
    const id = await seedProcessada(t);

    const g = await as(t, userId).query(api.gravacoes.queries.getById, { id });
    expect(g!.titulo).toBe("Sermao processado");
    expect(g!.pregadorNome).toBe("Fulano de Tal");
    expect(g!.textoBase).toBe("Jo 3.16");
    expect(g!.inicioSermao).toBe(100);
    expect(g!.fimSermao).toBe(900);
    expect(g!.resumo).toBe("Resumo guardado");
    expect(g!.descricao).toBe("Descricao guardada");
    expectSemCamposIa(g!);
  });

  it("membro (so gravacoes:read) nao recebe resumo, descricao nem campos de IA", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "membro", permissions: ["gravacoes:read"] });
    const id = await seedProcessada(t);

    const g = await as(t, userId).query(api.gravacoes.queries.getById, { id });
    expect(g!.titulo).toBe("Sermao processado");
    expect(g!.inicioSermao).toBe(100);
    expect(g!.fimSermao).toBe(900);
    expect("resumo" in g!).toBe(false);
    expect("descricao" in g!).toBe(false);
    expectSemCamposIa(g!);
  });

  it("quem so tem o residuo gravacoes:process_ai e le pela heranca do membro, sem textos", async () => {
    const t = convexTest(schema, modules);
    await seedLinhaMembro(t, ["gravacoes:read"]);
    const userId = await seedUser(t, { role: "obreiro", permissions: ["gravacoes:process_ai"] });
    const id = await seedProcessada(t);

    const g = await as(t, userId).query(api.gravacoes.queries.getById, { id });
    expect(g!.titulo).toBe("Sermao processado");
    expect("resumo" in g!).toBe(false);
    expect("descricao" in g!).toBe(false);
    expectSemCamposIa(g!);
  });

  it("o residuo gravacoes:process_ai nao abre a gravacao se o papel membro nao le", async () => {
    const t = convexTest(schema, modules);
    // Todo nao-admin herda a linha do papel membro: sem gravacoes:read nela, o
    // residuo nao concede nada.
    await seedLinhaMembro(t, ["membros:self_service"]);
    const userId = await seedUser(t, { role: "obreiro", permissions: ["gravacoes:process_ai"] });
    const id = await seedProcessada(t);

    await expect(
      as(t, userId).query(api.gravacoes.queries.getById, { id })
    ).rejects.toThrow(/Sem permissao/);
  });

  it("sem login continua negando", async () => {
    const t = convexTest(schema, modules);
    const id = await seedProcessada(t);
    await expect(t.query(api.gravacoes.queries.getById, { id })).rejects.toThrow(
      /Not authenticated/
    );
  });
});
