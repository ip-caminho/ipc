import { convexTest, type TestConvex } from "convex-test";
import { describe, it, expect } from "vitest";
import { internal } from "../../_generated/api";
import schema from "../../schema";
import { modules } from "../../test.setup";

async function getValor(t: TestConvex<typeof schema>, chave: string) {
  return await t.run(async (ctx) => {
    const doc = await ctx.db
      .query("preferencias")
      .withIndex("by_chave", (q) => q.eq("chave", chave))
      .unique();
    return doc ? doc.valor : "(ausente)";
  });
}

describe("preferencias.migrations.corrigirIgrejaInfo", () => {
  it("não altera igreja.descricao já preenchida", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("preferencias", {
        chave: "igreja.descricao",
        valor: "Texto escrito por uma pessoa",
        atualizadoEm: 1,
      });
    });

    // @ts-ignore Convex TS2589 (instanciacao de tipo profunda)
    const res = await t.mutation(internal.preferencias.migrations.corrigirIgrejaInfo, {});

    expect(res.atualizados).not.toContain("igreja.descricao");
    expect(await getValor(t, "igreja.descricao")).toBe("Texto escrito por uma pessoa");
    expect(await getValor(t, "igreja.nome")).toBe("Igreja Presbiteriana do Caminho");
  });

  it("não cria igreja.descricao quando ela não existe", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.preferencias.migrations.corrigirIgrejaInfo, {});
    expect(await getValor(t, "igreja.descricao")).toBe("(ausente)");
  });
});
