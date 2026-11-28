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
  it("sem aplicar: lista os eventos da IA futuros com o valor atual e nao grava nada", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    const logsAntes = await totalLogs(t);

    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {});

    expect(r.aplicar).toBe(false);
    expect(r.alterados).toBe(0);
    const porId = new Map(r.eventos.map((e) => [e.id as string, e]));
    expect([...porId.keys()].sort()).toEqual([c.semCampo, c.comTrue, c.comFalse].sort());
    expect(porId.get(c.semCampo)?.publicadoNoSite).toBeNull();
    expect(porId.get(c.comTrue)?.publicadoNoSite).toBe(true);
    expect(porId.get(c.comFalse)?.publicadoNoSite).toBe(false);
    expect(porId.get(c.semCampo)?.alterar).toBe(true);
    expect(porId.get(c.comTrue)?.alterar).toBe(true);
    expect(porId.get(c.comFalse)?.alterar).toBe(false);
    expect(porId.get(c.comTrue)).toMatchObject({ titulo: "Cafe da manha das irmas", data: EM_20_DIAS });

    // Nada gravado: valores e auditoria intactos
    const depois = await t.run(async (ctx) => ({
      semCampo: await ctx.db.get(c.semCampo),
      comTrue: await ctx.db.get(c.comTrue),
    }));
    expect(depois.semCampo?.publicadoNoSite).toBeUndefined();
    expect(depois.comTrue?.publicadoNoSite).toBe(true);
    expect(await totalLogs(t)).toBe(logsAntes);
  });

  it("com aplicar: despublica sem campo e true, some da agenda e mantem o evento de pessoa", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    const antes = await idsNaAgenda(t);
    expect(antes.has(c.semCampo)).toBe(true);
    expect(antes.has(c.comTrue)).toBe(true);

    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {
      aplicar: true,
    });
    expect(r.alterados).toBe(2);

    const depois = await t.run(async (ctx) => ({
      semCampo: await ctx.db.get(c.semCampo),
      comTrue: await ctx.db.get(c.comTrue),
      comFalse: await ctx.db.get(c.comFalse),
      pessoa: await ctx.db.get(c.pessoa),
    }));
    expect(depois.semCampo?.publicadoNoSite).toBe(false);
    expect(depois.comTrue?.publicadoNoSite).toBe(false);
    expect(depois.comFalse?.publicadoNoSite).toBe(false);
    expect(depois.pessoa?.publicadoNoSite).toBe(true);

    const agenda = await idsNaAgenda(t);
    expect(agenda.has(c.semCampo)).toBe(false);
    expect(agenda.has(c.comTrue)).toBe(false);
    expect(agenda.has(c.pessoa)).toBe(true);

    // Auditoria so para quem mudou; quem ja estava false nao ganha registro
    expect((await logsDe(t, c.semCampo)).length).toBeGreaterThan(0);
    expect((await logsDe(t, c.comTrue)).length).toBeGreaterThan(0);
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

  it("ids de evento de pessoa ou de evento passado sao ignorados", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);

    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {
      aplicar: true,
      ids: [c.pessoa, c.passado, c.multiDia],
    });
    expect(r.alterados).toBe(0);
    expect([...r.idsIgnorados].sort()).toEqual([c.pessoa, c.passado, c.multiDia].sort());

    const depois = await t.run(async (ctx) => ({
      pessoa: await ctx.db.get(c.pessoa),
      passado: await ctx.db.get(c.passado),
      semCampo: await ctx.db.get(c.semCampo),
    }));
    expect(depois.pessoa?.publicadoNoSite).toBe(true);
    expect(depois.passado?.publicadoNoSite).toBeUndefined();
    expect(depois.semCampo?.publicadoNoSite).toBeUndefined();
    expect(await totalLogs(t)).toBe(0);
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

  it("janela igual a da agenda publica: data de hoje entra; evento de varios dias iniciado ontem nao", async () => {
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

    const r = await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, {});
    const ids = r.eventos.map((e) => e.id as string);
    expect(ids).toContain(hoje);
    expect(ids).not.toContain(multiDia);
  });

  it("auditoria: por evento alterado, um registro do campo publicadoNoSite e um com o motivo", async () => {
    const t = novoTeste();
    const c = await seedCenario(t);
    await t.mutation(internal.gravacoes.migrations.despublicarEventosAvisoIa, { aplicar: true });

    for (const id of [c.semCampo, c.comTrue]) {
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
    expect(membro?.gravacaoId).toBe(rascunhoId);
  });
});
