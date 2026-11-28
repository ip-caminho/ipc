import { convexTest } from "convex-test";
import { describe, it, expect } from "vitest";
import { api, internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import schema from "../../schema";
import { modules } from "../../test.setup";
import { getSaoPauloDateString } from "../../_shared/datetime";
import { as, seedUser } from "../../__tests__/helpers";

// #382: eventos criados pela IA (origem "aviso-ia") nao vao para a agenda
// publica. Nascem com publicadoNoSite: false e uma correcao unica despublica os
// que ja existiam em producao.

type T = ReturnType<typeof convexTest>;

function novoTeste() {
  return convexTest(schema, modules);
}

function somaDias(base: string, n: number): string {
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const HOJE = getSaoPauloDateString();
const ONTEM = somaDias(HOJE, -1);
const AMANHA = somaDias(HOJE, 1);
const EM_10_DIAS = somaDias(HOJE, 10);
const EM_20_DIAS = somaDias(HOJE, 20);
const EM_30_DIAS = somaDias(HOJE, 30);

type EventoSeed = {
  titulo: string;
  data: string;
  origem?: string;
  publicadoNoSite?: boolean;
  dataFim?: string;
};

async function seedEvento(t: T, e: EventoSeed): Promise<Id<"calendarioEventos">> {
  return await t.run(async (ctx) =>
    ctx.db.insert("calendarioEventos", { ...e, criadoEm: Date.now() }),
  );
}

async function idsNaAgenda(t: T): Promise<Set<string>> {
  // @ts-ignore Convex TS2589 (instanciacao de tipo profunda)
  const agenda = await t.query(api.public.agenda.list, {});
  return new Set(agenda.map((e) => e.id));
}

async function logsDe(t: T, id: string) {
  return await t.run(async (ctx) => {
    const todos = await ctx.db.query("auditLogs").collect();
    return todos.filter((l) => l.referenciaId === id);
  });
}

async function totalLogs(t: T) {
  return await t.run(async (ctx) => (await ctx.db.query("auditLogs").collect()).length);
}

async function seedAdminCalendario(t: T) {
  const userId = await seedUser(t, {
    role: "teste",
    permissions: ["calendario:update", "site_publico:manage", "gravacoes:read"],
  });
  return as(t, userId);
}

// Tres eventos da IA futuros (sem o campo, com true, com false), um de pessoa
// publicado, um da IA passado e um da IA de varios dias iniciado ontem.
async function seedCenario(t: T) {
  const semCampo = await seedEvento(t, {
    titulo: "Retiro de jovens",
    data: EM_10_DIAS,
    origem: "aviso-ia",
  });
  const comTrue = await seedEvento(t, {
    titulo: "Cafe da manha das irmas",
    data: EM_20_DIAS,
    origem: "aviso-ia",
    publicadoNoSite: true,
  });
  const comFalse = await seedEvento(t, {
    titulo: "Reuniao de diaconos",
    data: EM_30_DIAS,
    origem: "aviso-ia",
    publicadoNoSite: false,
  });
  const pessoa = await seedEvento(t, {
    titulo: "Batismo",
    data: AMANHA,
    publicadoNoSite: true,
  });
  const passado = await seedEvento(t, {
    titulo: "Gincana antiga",
    data: ONTEM,
    origem: "aviso-ia",
  });
  const multiDia = await seedEvento(t, {
    titulo: "Acampamento em andamento",
    data: ONTEM,
    dataFim: AMANHA,
    origem: "aviso-ia",
  });
  return { semCampo, comTrue, comFalse, pessoa, passado, multiDia };
}

const AVISO = {
  titulo: "Culto de louvor especial",
  descricao: "Texto escrito pela IA",
  dataEvento: EM_10_DIAS,
};

describe("createEventosFromAvisos (evento da IA nasce despublicado)", () => {
  it("cria o evento com origem aviso-ia e publicadoNoSite false, fora da agenda publica", async () => {
    const t = novoTeste();
    // @ts-ignore Convex TS2589 (instanciacao de tipo profunda)
    const r = await t.mutation(internal.gravacoes.ai.createEventosFromAvisos, {
      avisos: [AVISO],
    });
    expect(r.created).toBe(1);

    const eventos = await t.run(async (ctx) => ctx.db.query("calendarioEventos").collect());
    expect(eventos).toHaveLength(1);
    expect(eventos[0].origem).toBe("aviso-ia");
    expect(eventos[0].publicadoNoSite).toBe(false);

    expect((await idsNaAgenda(t)).has(eventos[0]._id)).toBe(false);
    const proximos = await t.query(api.public.agenda.proximos, { limit: 50 });
    expect(proximos.some((e) => e.id === eventos[0]._id)).toBe(false);
  });

  it("registra CREATE na auditoria", async () => {
    const t = novoTeste();
    await t.mutation(internal.gravacoes.ai.createEventosFromAvisos, { avisos: [AVISO] });
    const [evento] = await t.run(async (ctx) => ctx.db.query("calendarioEventos").collect());

    const logs = await logsDe(t, evento._id);
    expect(logs).toHaveLength(1);
    expect(logs[0].action).toBe("CREATE");
    expect(logs[0].referenciaTabela).toBe("calendarioEventos");
  });

  it("dedup depois da correcao: nao cria segundo evento e o existente continua false", async () => {
    const t = novoTeste();
    const id = await seedEvento(t, {
      titulo: AVISO.titulo,
      data: AVISO.dataEvento,
      origem: "aviso-ia",
    });
    await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {
      aplicar: true,
    });

    const r = await t.mutation(internal.gravacoes.ai.createEventosFromAvisos, {
      avisos: [AVISO],
    });
    expect(r.created).toBe(0);

    const eventos = await t.run(async (ctx) => ctx.db.query("calendarioEventos").collect());
    expect(eventos).toHaveLength(1);
    expect(eventos[0]._id).toBe(id);
    expect(eventos[0].publicadoNoSite).toBe(false);
  });
});

describe("agenda publica", () => {
  it("evento de pessoa publicado aparece", async () => {
    const t = novoTeste();
    const { pessoa } = await seedCenario(t);
    expect((await idsNaAgenda(t)).has(pessoa)).toBe(true);
  });
});

describe("despublicarEventosAvisoIa", () => {
  it("sem aplicar: lista os eventos da IA, futuros e passados, com o valor atual e nao grava nada", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    const logsAntes = await totalLogs(t);

    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {});

    expect(r.aplicar).toBe(false);
    expect(r.alterados).toBe(0);
    const porId = new Map(r.eventos.map((e) => [e.id as string, e]));
    // Evento de pessoa (c.pessoa) nao entra; os da IA entram, passados inclusive
    expect([...porId.keys()].sort()).toEqual(
      [c.semCampo, c.comTrue, c.comFalse, c.passado, c.multiDia].sort(),
    );
    expect(porId.get(c.semCampo)?.publicadoNoSite).toBeNull();
    expect(porId.get(c.comTrue)?.publicadoNoSite).toBe(true);
    expect(porId.get(c.comFalse)?.publicadoNoSite).toBe(false);
    expect(porId.get(c.passado)?.publicadoNoSite).toBeNull();
    expect(porId.get(c.semCampo)?.alterar).toBe(true);
    expect(porId.get(c.comTrue)?.alterar).toBe(true);
    expect(porId.get(c.comFalse)?.alterar).toBe(false);
    expect(porId.get(c.passado)?.alterar).toBe(true);
    expect(porId.get(c.multiDia)?.alterar).toBe(true);
    expect(porId.get(c.semCampo)?.passado).toBe(false);
    expect(porId.get(c.passado)?.passado).toBe(true);
    expect(porId.get(c.multiDia)?.passado).toBe(true);
    expect(porId.get(c.comTrue)).toMatchObject({ titulo: "Cafe da manha das irmas", data: EM_20_DIAS });

    // Nada gravado: valores e auditoria intactos
    const depois = await t.run(async (ctx) => ({
      semCampo: await ctx.db.get(c.semCampo),
      comTrue: await ctx.db.get(c.comTrue),
      passado: await ctx.db.get(c.passado),
    }));
    expect(depois.semCampo?.publicadoNoSite).toBeUndefined();
    expect(depois.comTrue?.publicadoNoSite).toBe(true);
    expect(depois.passado?.publicadoNoSite).toBeUndefined();
    expect(await totalLogs(t)).toBe(logsAntes);
  });

  it("com aplicar: despublica sem campo e true (futuros e passados), some da agenda e mantem o evento de pessoa", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    const antes = await idsNaAgenda(t);
    expect(antes.has(c.semCampo)).toBe(true);
    expect(antes.has(c.comTrue)).toBe(true);

    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {
      aplicar: true,
    });
    // semCampo, comTrue, passado e multiDia; comFalse ja estava false
    expect(r.alterados).toBe(4);

    const depois = await t.run(async (ctx) => ({
      semCampo: await ctx.db.get(c.semCampo),
      comTrue: await ctx.db.get(c.comTrue),
      comFalse: await ctx.db.get(c.comFalse),
      passado: await ctx.db.get(c.passado),
      multiDia: await ctx.db.get(c.multiDia),
      pessoa: await ctx.db.get(c.pessoa),
    }));
    expect(depois.semCampo?.publicadoNoSite).toBe(false);
    expect(depois.comTrue?.publicadoNoSite).toBe(false);
    expect(depois.comFalse?.publicadoNoSite).toBe(false);
    expect(depois.passado?.publicadoNoSite).toBe(false);
    expect(depois.multiDia?.publicadoNoSite).toBe(false);
    expect(depois.pessoa?.publicadoNoSite).toBe(true);

    const agenda = await idsNaAgenda(t);
    expect(agenda.has(c.semCampo)).toBe(false);
    expect(agenda.has(c.comTrue)).toBe(false);
    expect(agenda.has(c.pessoa)).toBe(true);

    // Auditoria so para quem mudou; quem ja estava false nao ganha registro
    expect((await logsDe(t, c.semCampo)).length).toBeGreaterThan(0);
    expect((await logsDe(t, c.comTrue)).length).toBeGreaterThan(0);
    expect((await logsDe(t, c.passado)).length).toBeGreaterThan(0);
    expect(await logsDe(t, c.comFalse)).toHaveLength(0);
    expect(await logsDe(t, c.pessoa)).toHaveLength(0);
  });

  it("com aplicar e ids: so os eventos informados mudam", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);

    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {
      aplicar: true,
      ids: [c.comTrue],
    });
    expect(r.alterados).toBe(1);

    const depois = await t.run(async (ctx) => ({
      semCampo: await ctx.db.get(c.semCampo),
      comTrue: await ctx.db.get(c.comTrue),
    }));
    expect(depois.comTrue?.publicadoNoSite).toBe(false);
    expect(depois.semCampo?.publicadoNoSite).toBeUndefined();
    expect((await idsNaAgenda(t)).has(c.semCampo)).toBe(true);
  });

  it("ids de evento de pessoa ou inexistente sao ignorados; evento da IA passado informado e alterado", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    const apagado = await seedEvento(t, {
      titulo: "Evento apagado",
      data: AMANHA,
      origem: "aviso-ia",
    });
    await t.run(async (ctx) => ctx.db.delete(apagado));

    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {
      aplicar: true,
      ids: [c.pessoa, apagado, c.passado],
    });
    expect(r.alterados).toBe(1);
    expect([...r.idsIgnorados].sort()).toEqual([c.pessoa, apagado].sort());

    const depois = await t.run(async (ctx) => ({
      pessoa: await ctx.db.get(c.pessoa),
      passado: await ctx.db.get(c.passado),
      multiDia: await ctx.db.get(c.multiDia),
      semCampo: await ctx.db.get(c.semCampo),
    }));
    expect(depois.pessoa?.publicadoNoSite).toBe(true);
    expect(depois.passado?.publicadoNoSite).toBe(false);
    // Fora de `ids`: intactos
    expect(depois.multiDia?.publicadoNoSite).toBeUndefined();
    expect(depois.semCampo?.publicadoNoSite).toBeUndefined();
    expect(await logsDe(t, c.pessoa)).toHaveLength(0);
    expect((await logsDe(t, c.passado)).length).toBeGreaterThan(0);
  });

  it("segunda aplicacao seguida nao grava nem audita nada", async () => {
    const t = novoTeste();
    await seedCenario(t);
    await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, { aplicar: true });
    const logsDepoisDaPrimeira = await totalLogs(t);

    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {
      aplicar: true,
    });
    expect(r.alterados).toBe(0);
    expect(r.eventos.every((e) => e.alterar === false)).toBe(true);
    expect(await totalLogs(t)).toBe(logsDepoisDaPrimeira);
  });

  it("evento de varios dias iniciado ontem: fora da agenda publica, mas dentro da correcao", async () => {
    const t = novoTeste();
    const hoje = await seedEvento(t, {
      titulo: "Reuniao de hoje",
      data: HOJE,
      origem: "aviso-ia",
    });
    const multiDia = await seedEvento(t, {
      titulo: "Acampamento iniciado ontem",
      data: ONTEM,
      dataFim: AMANHA,
      origem: "aviso-ia",
    });

    // A agenda publica comeca em "hoje" pela data de inicio: o de hoje aparece
    // e o iniciado ontem nao (mesmo com dataFim no futuro)
    const agendaAntes = await idsNaAgenda(t);
    expect(agendaAntes.has(hoje)).toBe(true);
    expect(agendaAntes.has(multiDia)).toBe(false);

    // A correcao nao depende dessa janela: cobre os dois
    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {});
    const porId = new Map(r.eventos.map((e) => [e.id as string, e]));
    expect(porId.get(hoje)?.passado).toBe(false);
    expect(porId.get(multiDia)?.passado).toBe(true);
    expect(porId.get(hoje)?.alterar).toBe(true);
    expect(porId.get(multiDia)?.alterar).toBe(true);

    await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, { aplicar: true });
    expect((await idsNaAgenda(t)).has(hoje)).toBe(false);
  });

  it("evento passado sem o campo vira false com auditoria de campo e de motivo", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, { aplicar: true });

    const logs = await logsDe(t, c.passado);
    expect(logs).toHaveLength(2);
    const campo = logs.find((l) => l.action === "FIELD_CHANGE");
    expect(campo?.field).toBe("publicadoNoSite");
    expect(campo?.to).toBe(false);
    expect(campo?.from).toBeUndefined();
    expect(String(logs.find((l) => l.field === "motivo")?.to)).toContain("#382");
  });

  it("evento passado ja com true tambem vira false (decisao 10: despublicar todos os aviso-ia)", async () => {
    // Decisao 10, opcao A: nao ha como distinguir "true por escolha" de "true
    // gravado so porque alguem editou titulo/data". Vale para passados e futuros.
    const t = novoTeste();
    const passadoTrue = await seedEvento(t, {
      titulo: "Evento antigo publicado",
      data: ONTEM,
      origem: "aviso-ia",
      publicadoNoSite: true,
    });
    const passadoFalse = await seedEvento(t, {
      titulo: "Evento antigo ja oculto",
      data: ONTEM,
      origem: "aviso-ia",
      publicadoNoSite: false,
    });

    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {
      aplicar: true,
    });
    expect(r.alterados).toBe(1);

    const depois = await t.run(async (ctx) => ({
      passadoTrue: await ctx.db.get(passadoTrue),
      passadoFalse: await ctx.db.get(passadoFalse),
    }));
    expect(depois.passadoTrue?.publicadoNoSite).toBe(false);
    expect(depois.passadoFalse?.publicadoNoSite).toBe(false);
    expect((await logsDe(t, passadoTrue)).find((l) => l.field === "publicadoNoSite")?.from).toBe(true);
    // Quem ja estava false nao ganha registro
    expect(await logsDe(t, passadoFalse)).toHaveLength(0);
  });

  it("evento passado corrigido nao e republicado ao mudar a data para o futuro", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    const admin = await seedAdminCalendario(t);

    // Sem a correcao, o evento passado sem o campo entra na agenda ao ganhar data futura
    const controle = await seedEvento(t, {
      titulo: "Gincana antiga (controle)",
      data: ONTEM,
      origem: "aviso-ia",
    });
    await admin.mutation(api.calendario.mutations.update, { id: controle, data: EM_10_DIAS });
    expect((await idsNaAgenda(t)).has(controle)).toBe(true);

    await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, { aplicar: true });
    await admin.mutation(api.calendario.mutations.update, { id: c.passado, data: EM_10_DIAS });

    const evento = await t.run(async (ctx) => ctx.db.get(c.passado));
    expect(evento?.data).toBe(EM_10_DIAS);
    expect(evento?.publicadoNoSite).toBe(false);
    expect((await idsNaAgenda(t)).has(c.passado)).toBe(false);
  });

  it("auditoria: por evento alterado, um registro do campo publicadoNoSite e um com o motivo", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, { aplicar: true });

    for (const id of [c.semCampo, c.comTrue, c.passado, c.multiDia]) {
      const logs = await logsDe(t, id);
      expect(logs).toHaveLength(2);

      const campo = logs.filter((l) => l.action === "FIELD_CHANGE");
      expect(campo).toHaveLength(1);
      expect(campo[0].field).toBe("publicadoNoSite");
      expect(campo[0].to).toBe(false);
      expect(campo[0].referenciaTabela).toBe("calendarioEventos");

      const motivo = logs.filter((l) => l.field === "motivo");
      expect(motivo).toHaveLength(1);
      expect(String(motivo[0].to)).toContain("#382");
    }
    const logComTrue = (await logsDe(t, c.comTrue)).find((l) => l.field === "publicadoNoSite");
    expect(logComTrue?.from).toBe(true);
  });
});

describe("edicao depois da correcao", () => {
  it("calendario.update sem publicadoNoSite mantem o evento corrigido despublicado", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, { aplicar: true });
    const admin = await seedAdminCalendario(t);

    await admin.mutation(api.calendario.mutations.update, {
      id: c.semCampo,
      titulo: "Retiro de jovens (titulo corrigido)",
    });

    const evento = await t.run(async (ctx) => ctx.db.get(c.semCampo));
    expect(evento?.titulo).toBe("Retiro de jovens (titulo corrigido)");
    expect(evento?.publicadoNoSite).toBe(false);
    expect((await idsNaAgenda(t)).has(c.semCampo)).toBe(false);
  });

  it("calendario.update com publicadoNoSite true republica o evento da IA", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, { aplicar: true });
    const admin = await seedAdminCalendario(t);
    expect((await idsNaAgenda(t)).has(c.semCampo)).toBe(false);

    await admin.mutation(api.calendario.mutations.update, {
      id: c.semCampo,
      publicadoNoSite: true,
    });

    expect((await idsNaAgenda(t)).has(c.semCampo)).toBe(true);
  });
});

describe("painel Agenda do site", () => {
  it("evento novo da IA vem com statusSite oculto", async () => {
    const t = novoTeste();
    await t.mutation(internal.gravacoes.ai.createEventosFromAvisos, { avisos: [AVISO] });
    const admin = await seedAdminCalendario(t);

    const itens = await admin.query(api.site.queries.getAgendaAdmin, {});
    const item = itens.find((i) => i.titulo === AVISO.titulo);
    expect(item?.statusSite).toBe("oculto");
    expect(item?.evento?.publicadoNoSite).toBe(false);
  });
});

describe("curadoria de avisos e painel do membro apontam para a mesma gravacao", () => {
  it("com o ultimo sermao processado em rascunho, as duas queries devolvem a mesma gravacao", async () => {
    const t = novoTeste();
    const avisos = [{ titulo: "Aviso da semana", descricao: "Descricao" }];
    await t.run(async (ctx) => {
      // Antigo, publicado, com avisos
      await ctx.db.insert("gravacoes", {
        titulo: "Sermao antigo",
        tipo: "SERMAO",
        data: "2026-05-24",
        status: "PUBLICADO",
        iaStatus: "CONCLUIDO",
        iaAvisos: avisos,
      });
    });
    const rascunhoId = await t.run(async (ctx) =>
      ctx.db.insert("gravacoes", {
        titulo: "Sermao do domingo (rascunho)",
        tipo: "SERMAO",
        data: "2026-05-31",
        status: "RASCUNHO",
        iaStatus: "CONCLUIDO",
        iaProcessadoEm: 1_780_000_000_000,
        iaAvisos: avisos,
      }),
    );
    // Mais novo ainda, mas a IA nao concluiu: as duas ignoram
    await t.run(async (ctx) => {
      await ctx.db.insert("gravacoes", {
        titulo: "Sermao em processamento",
        tipo: "SERMAO",
        data: "2026-06-07",
        status: "RASCUNHO",
        iaStatus: "ANALISANDO",
        iaAvisos: avisos,
      });
    });
    const admin = await seedAdminCalendario(t);

    const curadoria = await admin.query(api.site.queries.getGravacaoDoSite, {});
    const membro = await admin.query(api.gravacoes.queries.getLatestAvisos, {});

    expect(curadoria?.gravacaoId).toBe(rascunhoId);
    expect(curadoria?.iaProcessadoEm).toBe(1_780_000_000_000);
    expect(membro?.gravacaoId).toBe(rascunhoId);
  });
});
