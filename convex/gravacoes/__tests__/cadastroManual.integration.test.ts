import { convexTest } from "convex-test";
import { describe, it, expect } from "vitest";
import { api } from "../../_generated/api";
import schema from "../../schema";
import { modules } from "../../test.setup";
import { seedUser, as } from "../../__tests__/helpers";

// Cadastro manual da gravacao (sem IA): `nova` e `lote` chamam
// gravacoes.mutations.create, que ja publica o que foi enviado.

const AUDIO = "https://cdn.yhc.com.br/gravacoes-audio/new_1764374400000.mp3";

// Corpo exato enviado por /gravacoes/nova
const corpoNova = {
  titulo: "Sermão — 29/11/2026",
  tipo: "SERMAO" as const,
  data: "2026-11-29",
  pregadorNome: "Fulano de Tal",
  textoBase: "Jo 3.16",
  audioUrl: AUDIO,
};

// Corpo exato enviado por /gravacoes/lote
const corpoLote = {
  titulo: "Culto de Páscoa",
  tipo: "ESTUDO_BIBLICO" as const,
  data: "2026-04-05",
  audioUrl: AUDIO,
};

const PERMS_CRIAR = ["gravacoes:create", "gravacoes:update"];

describe("gravacoes.mutations.create — cadastro manual publicado", () => {
  it.each([
    ["nova", corpoNova],
    ["lote", corpoLote],
  ])("corpo de %s: nasce PUBLICADO, com audio, sem iaStatus, com log CREATE e sem agendamento", async (_nome, corpo) => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "secretaria", permissions: PERMS_CRIAR });

    const id = await as(t, userId).mutation(api.gravacoes.mutations.create, corpo);

    await t.run(async (ctx) => {
      const g = await ctx.db.get(id);
      expect(g).toMatchObject({
        titulo: corpo.titulo,
        tipo: corpo.tipo,
        data: corpo.data,
        audioUrl: AUDIO,
        status: "PUBLICADO",
      });
      expect(g!.iaStatus).toBeUndefined();

      const logs = await ctx.db.query("auditLogs").collect();
      const create = logs.filter(
        (l) => l.action === "CREATE" && l.referenciaTabela === "gravacoes" && l.referenciaId === id
      );
      expect(create).toHaveLength(1);
      expect(create[0].userId).toBe(userId);
      expect(create[0].membroId).toBeDefined();

      const agendadas = await ctx.db.system.query("_scheduled_functions").collect();
      expect(agendadas).toHaveLength(0);
    });
  });

  it("guarda pregador e passagem de nova", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "secretaria", permissions: PERMS_CRIAR });
    const id = await as(t, userId).mutation(api.gravacoes.mutations.create, corpoNova);
    const g = await t.run(async (ctx) => await ctx.db.get(id));
    expect(g?.pregadorNome).toBe("Fulano de Tal");
    expect(g?.textoBase).toBe("Jo 3.16");
  });

  it("recusa titulo em branco", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "secretaria", permissions: PERMS_CRIAR });
    await expect(
      as(t, userId).mutation(api.gravacoes.mutations.create, { ...corpoLote, titulo: "   " })
    ).rejects.toThrow();
  });
});

describe("gravacoes.mutations.create — exige create e update", () => {
  it("so gravacoes:create e recusado", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "secretaria", permissions: ["gravacoes:create"] });
    await expect(
      as(t, userId).mutation(api.gravacoes.mutations.create, corpoNova)
    ).rejects.toThrow();
    const todas = await t.run(async (ctx) => await ctx.db.query("gravacoes").collect());
    expect(todas).toHaveLength(0);
  });

  it("so gravacoes:update e recusado", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "secretaria", permissions: ["gravacoes:update"] });
    await expect(
      as(t, userId).mutation(api.gravacoes.mutations.create, corpoNova)
    ).rejects.toThrow();
    const todas = await t.run(async (ctx) => await ctx.db.query("gravacoes").collect());
    expect(todas).toHaveLength(0);
  });

  it("as duas juntas sao aceitas", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "secretaria", permissions: PERMS_CRIAR });
    const id = await as(t, userId).mutation(api.gravacoes.mutations.create, corpoNova);
    expect(id).toBeDefined();
  });

  it("snapshot com so o residuo gravacoes:process_ai e recusado", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, {
      role: "secretaria",
      permissions: ["gravacoes:process_ai"],
    });
    await expect(
      as(t, userId).mutation(api.gravacoes.mutations.create, corpoNova)
    ).rejects.toThrow();
  });
});

describe("gravacoes.mutations.create — endereco do audio", () => {
  it.each([
    ["host de fora", "https://exemplo.com/gravacoes-audio/x.mp3"],
    ["outra pasta do CDN", "https://cdn.yhc.com.br/membros/fotos/x.mp3"],
    ["sem a pasta", "https://cdn.yhc.com.br/x.mp3"],
    ["texto solto", "x.mp3"],
  ])("recusa audioUrl: %s", async (_nome, audioUrl) => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "secretaria", permissions: PERMS_CRIAR });
    await expect(
      as(t, userId).mutation(api.gravacoes.mutations.create, { ...corpoLote, audioUrl })
    ).rejects.toThrow();
    const todas = await t.run(async (ctx) => await ctx.db.query("gravacoes").collect());
    expect(todas).toHaveLength(0);
  });

  it("aceita audioUrl da pasta gravacoes-audio", async () => {
    const t = convexTest(schema, modules);
    const userId = await seedUser(t, { role: "secretaria", permissions: PERMS_CRIAR });
    const id = await as(t, userId).mutation(api.gravacoes.mutations.create, corpoLote);
    expect(id).toBeDefined();
  });
});
