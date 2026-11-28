import { convexTest } from "convex-test";
import { describe, it, expect, vi } from "vitest";
import { api, internal } from "../../_generated/api";
import type { Doc } from "../../_generated/dataModel";
import schema from "../../schema";
import { modules } from "../../test.setup";
import {
  extrairFrases,
  preservarTextosSuspensos,
  semTextosSuspensos,
} from "../iaHelpers";
import { as, seedUser } from "../../__tests__/helpers";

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
  it("updateIaStatus grava transcricao/resultado em gravacoesIA e iaFrases na gravacao", async () => {
    const t = convexTest(schema, modules);
    const id = await seedSermao(t);

    // @ts-ignore Convex TS2589
    await t.mutation(internal.gravacoes.ai.updateIaStatus, {
      id,
      iaStatus: "ANALISANDO",
      iaTranscricao: "transcricao longa...",
    });
    await t.mutation(internal.gravacoes.ai.updateIaStatus, {
      id,
      iaStatus: "CONCLUIDO",
      iaResultado: RESULTADO,
    });

    await t.run(async (ctx) => {
      const gravacao = await ctx.db.get(id);
      expect(gravacao!.iaTranscricao).toBeUndefined();
      expect(gravacao!.iaResultado).toBeUndefined();
      expect(gravacao!.iaFrases).toEqual([
        "Frase chave do sermao",
        "Frase social 1",
        "Frase social 2",
      ]);
      expect(gravacao!.iaStatus).toBe("CONCLUIDO");

      const ia = await ctx.db
        .query("gravacoesIA")
        .withIndex("by_gravacao", (q) => q.eq("gravacaoId", id))
        .collect();
      expect(ia).toHaveLength(1);
      expect(ia[0].transcricao).toBe("transcricao longa...");
      expect(ia[0].resultado).toEqual(RESULTADO);
    });
  });

  it("getById faz merge da transcricao/resultado de gravacoesIA", async () => {
    const t = convexTest(schema, modules);
    const admin = await seedAdmin(t);
    const id = await seedSermao(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("gravacoesIA", {
        gravacaoId: id,
        transcricao: "trans",
        resultado: RESULTADO,
      });
    });

    // @ts-ignore Convex TS2589
    const g = await admin.query(api.gravacoes.queries.getById, { id });
    expect(g!.iaTranscricao).toBe("trans");
    expect(g!.iaResultado).toEqual(RESULTADO);
  });

  it("getById mantem fallback aos campos legados pre-migracao", async () => {
    const t = convexTest(schema, modules);
    const admin = await seedAdmin(t);
    const id = await seedSermao(t, { iaTranscricao: "legado", iaResultado: RESULTADO });

    const g = await admin.query(api.gravacoes.queries.getById, { id });
    expect(g!.iaTranscricao).toBe("legado");
    expect(g!.iaResultado).toEqual(RESULTADO);
  });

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

describe("semTextosSuspensos / preservarTextosSuspensos", () => {
  it("semTextosSuspensos remove resumo e descricao e mantem as outras chaves", () => {
    const resultado = {
      ...RESULTADO,
      resumo: "texto",
      descricao: "texto curto",
      avisos: [{ titulo: "Retiro", descricao: "do aviso" }],
    };
    const limpo = semTextosSuspensos(resultado);
    expect("resumo" in limpo).toBe(false);
    expect("descricao" in limpo).toBe(false);
    expect(limpo.temaCentral).toEqual(RESULTADO.temaCentral);
    expect(limpo.frasesRedesSociais).toEqual(RESULTADO.frasesRedesSociais);
    // a descricao de cada aviso e outro campo: nao e tocada
    expect(limpo.avisos).toEqual([{ titulo: "Retiro", descricao: "do aviso" }]);
    // nao altera o objeto recebido
    expect(resultado.resumo).toBe("texto");
  });

  it("semTextosSuspensos deixa passar valor que nao e objeto", () => {
    expect(semTextosSuspensos(null)).toBeNull();
    expect(semTextosSuspensos("texto")).toBe("texto");
  });

  it("preservarTextosSuspensos copia resumo e descricao do anterior", () => {
    const novo = { temaCentral: { titulo: "Novo" } };
    const anterior = { resumo: "antigo", descricao: "desc antiga", temaCentral: { titulo: "Velho" } };
    expect(preservarTextosSuspensos(novo, anterior)).toEqual({
      temaCentral: { titulo: "Novo" },
      resumo: "antigo",
      descricao: "desc antiga",
    });
  });

  it("preservarTextosSuspensos nao acrescenta chave sem anterior ou sem os campos", () => {
    const novo = { temaCentral: { titulo: "Novo" } };
    expect(preservarTextosSuspensos(novo, undefined)).toEqual(novo);
    expect(preservarTextosSuspensos(novo, null)).toEqual(novo);
    const semCampos = preservarTextosSuspensos(novo, { temaCentral: { titulo: "Velho" } });
    expect("resumo" in semCampos).toBe(false);
    expect("descricao" in semCampos).toBe(false);
    // so um dos dois no anterior
    const soResumo = preservarTextosSuspensos(novo, { resumo: "antigo" });
    expect(soResumo).toEqual({ temaCentral: { titulo: "Novo" }, resumo: "antigo" });
  });

  it("preservarTextosSuspensos: quando os dois trazem resumo, vence o anterior", () => {
    const novo = { resumo: "do novo", descricao: "do novo" };
    const anterior = { resumo: "do anterior", descricao: "do anterior" };
    expect(preservarTextosSuspensos(novo, anterior)).toEqual(anterior);
  });
});

describe("pipeline de IA sem resumo e descricao (#383)", () => {
  const ANTIGO = { ...RESULTADO, resumo: "resumo antigo", descricao: "descricao antiga" };
  const NOVO = {
    temaCentral: { titulo: "Tema novo", passagemBiblica: "Rm 8" },
    fraseChave: "Frase nova",
    frasesRedesSociais: ["Social nova"],
    avisos: [],
  };

  it("reprocessar mantem resumo e descricao guardados, na gravacao e em gravacoesIA", async () => {
    const t = convexTest(schema, modules);
    const id = await seedSermao(t, { resumo: "texto antigo", descricao: "desc antiga" });
    await t.run(async (ctx) => {
      await ctx.db.insert("gravacoesIA", { gravacaoId: id, transcricao: "trans", resultado: ANTIGO });
    });

    // @ts-ignore Convex TS2589
    await t.mutation(internal.gravacoes.ai.updateIaStatus, {
      id,
      iaStatus: "CONCLUIDO",
      iaResultado: NOVO,
    });

    await t.run(async (ctx) => {
      const g = await ctx.db.get(id);
      expect(g!.resumo).toBe("texto antigo");
      expect(g!.descricao).toBe("desc antiga");
      const ia = await ctx.db
        .query("gravacoesIA")
        .withIndex("by_gravacao", (q) => q.eq("gravacaoId", id))
        .collect();
      expect(ia).toHaveLength(1);
      expect(ia[0].resultado).toEqual({
        ...NOVO,
        resumo: "resumo antigo",
        descricao: "descricao antiga",
      });
      expect(ia[0].transcricao).toBe("trans");
    });
  });

  it("action antiga: resumo e descricao nos args e no resultado sao descartados", async () => {
    const t = convexTest(schema, modules);
    const id = await seedSermao(t, { resumo: "texto antigo", descricao: "desc antiga" });

    // @ts-ignore Convex TS2589
    await t.mutation(internal.gravacoes.ai.updateIaStatus, {
      id,
      iaStatus: "CONCLUIDO",
      iaResultado: { ...NOVO, resumo: "resumo novo", descricao: "descricao nova" },
      resumo: "resumo novo",
      descricao: "descricao nova",
      titulo: "Titulo da IA",
    });

    await t.run(async (ctx) => {
      const g = await ctx.db.get(id);
      expect(g!.resumo).toBe("texto antigo");
      expect(g!.descricao).toBe("desc antiga");
      // o que continua sendo gerado continua sendo gravado
      expect(g!.titulo).toBe("Titulo da IA");
      const ia = await ctx.db
        .query("gravacoesIA")
        .withIndex("by_gravacao", (q) => q.eq("gravacaoId", id))
        .first();
      expect(ia!.resultado).toEqual(NOVO);
      expect("resumo" in ia!.resultado).toBe(false);
      expect("descricao" in ia!.resultado).toBe(false);
    });
  });

  it("gravacao nova fica sem resumo e descricao, mesmo se o modelo os devolver", async () => {
    const t = convexTest(schema, modules);
    const id = await seedSermao(t);

    // @ts-ignore Convex TS2589
    await t.mutation(internal.gravacoes.ai.updateIaStatus, {
      id,
      iaStatus: "CONCLUIDO",
      iaResultado: { ...NOVO, resumo: "resumo do modelo", descricao: "descricao do modelo" },
    });

    await t.run(async (ctx) => {
      const g = await ctx.db.get(id);
      expect(g!.resumo).toBeUndefined();
      expect(g!.descricao).toBeUndefined();
      expect(g!.iaStatus).toBe("CONCLUIDO");
    });
  });

  it("gravacao legada reprocessada: o registro novo leva resumo e descricao do legado", async () => {
    const t = convexTest(schema, modules);
    const id = await seedSermao(t, {
      resumo: "texto antigo",
      iaTranscricao: "legado",
      iaResultado: ANTIGO,
    });

    // Sem registro em gravacoesIA: cria ja com os textos do legado
    // @ts-ignore Convex TS2589
    await t.mutation(internal.gravacoes.ai.updateIaStatus, {
      id,
      iaStatus: "CONCLUIDO",
      iaResultado: NOVO,
    });
    await t.run(async (ctx) => {
      const ia = await ctx.db
        .query("gravacoesIA")
        .withIndex("by_gravacao", (q) => q.eq("gravacaoId", id))
        .collect();
      expect(ia).toHaveLength(1);
      expect(ia[0].resultado).toEqual({
        ...NOVO,
        resumo: "resumo antigo",
        descricao: "descricao antiga",
      });
      expect((await ctx.db.get(id))!.resumo).toBe("texto antigo");
    });
  });

  it("gravacao legada reprocessada com a transcricao ja salva em gravacoesIA (fluxo real)", async () => {
    const t = convexTest(schema, modules);
    const id = await seedSermao(t, { iaTranscricao: "legado", iaResultado: ANTIGO });

    // Passo de transcricao cria o registro so com a transcricao...
    // @ts-ignore Convex TS2589
    await t.mutation(internal.gravacoes.ai.updateIaStatus, {
      id,
      iaStatus: "ANALISANDO",
      iaTranscricao: "transcricao nova",
    });
    // ...e o resultado entra depois
    await t.mutation(internal.gravacoes.ai.updateIaStatus, {
      id,
      iaStatus: "CONCLUIDO",
      iaResultado: NOVO,
    });

    await t.run(async (ctx) => {
      const ia = await ctx.db
        .query("gravacoesIA")
        .withIndex("by_gravacao", (q) => q.eq("gravacaoId", id))
        .collect();
      expect(ia).toHaveLength(1);
      expect(ia[0].transcricao).toBe("transcricao nova");
      expect(ia[0].resultado).toEqual({
        ...NOVO,
        resumo: "resumo antigo",
        descricao: "descricao antiga",
      });
    });
  });

  it("rascunho do /subir-audio processado depois: a descricao 'Enviado por' permanece", async () => {
    vi.stubEnv("AUDIO_UPLOAD_TOKEN", "token-de-teste");
    try {
      const t = convexTest(schema, modules);
      const { id } = await t.mutation(api.gravacoes.publicUpload.createRascunho, {
        token: "token-de-teste",
        tipo: "SERMAO",
        audioUrl: "https://cdn.yhc.com.br/gravacoes-audio/x.mp3",
        nome: "Fulano",
        observacao: "Culto de domingo",
      });

      // @ts-ignore Convex TS2589
      await t.mutation(internal.gravacoes.ai.updateIaStatus, {
        id,
        iaStatus: "CONCLUIDO",
        iaResultado: { ...NOVO, resumo: "resumo do modelo", descricao: "descricao do modelo" },
        descricao: "descricao do modelo",
      });

      await t.run(async (ctx) => {
        const g = await ctx.db.get(id);
        expect(g!.descricao).toBe("Enviado por Fulano. Culto de domingo");
        expect(g!.iaStatus).toBe("CONCLUIDO");
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("getById entrega textos de IA so a quem gerencia (#383)", () => {
  const COMPLETA = {
    resumo: "Resumo da IA",
    descricao: "Descricao da IA",
    iaFrases: ["Frase 1"],
  };

  async function seedComTextos(t: ReturnType<typeof convexTest>, legado = false) {
    const id = await seedSermao(
      t,
      legado ? { ...COMPLETA, iaTranscricao: "legado", iaResultado: RESULTADO } : COMPLETA
    );
    if (!legado) {
      await t.run(async (ctx) => {
        await ctx.db.insert("gravacoesIA", {
          gravacaoId: id,
          transcricao: "trans",
          resultado: RESULTADO,
        });
      });
    }
    return id;
  }

  it("membro (so gravacoes:read) recebe a gravacao sem os textos de IA", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "membro", permissions: ["gravacoes:read"] });
    const id = await seedComTextos(t);

    const g = await as(t, userId).query(api.gravacoes.queries.getById, { id });
    expect(g!.titulo).toBe("Sermao Teste");
    for (const campo of ["resumo", "descricao", "iaTranscricao", "iaResultado", "iaFrases"]) {
      expect(campo in g!).toBe(false);
    }
  });

  it("membro tambem nao recebe os campos legados do proprio documento", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "membro", permissions: ["gravacoes:read"] });
    const id = await seedComTextos(t, true);

    const g = await as(t, userId).query(api.gravacoes.queries.getById, { id });
    expect(g!.titulo).toBe("Sermao Teste");
    for (const campo of ["resumo", "descricao", "iaTranscricao", "iaResultado", "iaFrases"]) {
      expect(campo in g!).toBe(false);
    }
  });

  it("quem so tem gravacoes:process_ai recebe os textos", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "obreiro", permissions: ["gravacoes:process_ai"] });
    const id = await seedComTextos(t);

    const g = await as(t, userId).query(api.gravacoes.queries.getById, { id });
    expect(g!.resumo).toBe("Resumo da IA");
    expect(g!.descricao).toBe("Descricao da IA");
    expect(g!.iaTranscricao).toBe("trans");
    expect(g!.iaResultado).toEqual(RESULTADO);
  });

  it("quem so tem gravacoes:update recebe os textos", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "secretaria", permissions: ["gravacoes:update"] });
    const id = await seedComTextos(t);

    const g = await as(t, userId).query(api.gravacoes.queries.getById, { id });
    expect(g!.resumo).toBe("Resumo da IA");
    expect(g!.descricao).toBe("Descricao da IA");
    expect(g!.iaTranscricao).toBe("trans");
    expect(g!.iaResultado).toEqual(RESULTADO);
  });

  it("sem login continua negando", async () => {
    const t = convexTest(schema, modules);
    const id = await seedComTextos(t);
    await expect(t.query(api.gravacoes.queries.getById, { id })).rejects.toThrow(
      /Not authenticated/
    );
  });
});
