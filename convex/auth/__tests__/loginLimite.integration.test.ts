import { convexTest } from "convex-test";
import { describe, it, expect } from "vitest";
import { internal } from "../../_generated/api";
import schema from "../../schema";
import { modules } from "../../test.setup";
import { MAX_TENTATIVAS_POR_HORA } from "../loginLimite";

async function seedConta(t: ReturnType<typeof convexTest>) {
  return t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {});
    return ctx.db.insert("authAccounts", {
      userId,
      provider: "password",
      providerAccountId: "5511999998888@membro.local",
      secret: "hash",
    });
  });
}

describe("limite de tentativas de login", () => {
  it("bloqueia depois de esgotar as tentativas e libera ao zerar", async () => {
    const t = convexTest(schema, modules);
    const accountId = await seedConta(t);

    expect(await t.mutation(internal.auth.loginLimite.estaBloqueada, { accountId })).toBe(false);
    for (let i = 0; i < MAX_TENTATIVAS_POR_HORA - 1; i++) {
      await t.mutation(internal.auth.loginLimite.registrarFalha, { accountId });
    }
    expect(await t.mutation(internal.auth.loginLimite.estaBloqueada, { accountId })).toBe(false);
    await t.mutation(internal.auth.loginLimite.registrarFalha, { accountId });
    expect(await t.mutation(internal.auth.loginLimite.estaBloqueada, { accountId })).toBe(true);

    await t.mutation(internal.auth.loginLimite.zerar, { accountId });
    expect(await t.mutation(internal.auth.loginLimite.estaBloqueada, { accountId })).toBe(false);
    const restantes = await t.run((ctx) => ctx.db.query("authRateLimits").collect());
    expect(restantes).toHaveLength(0);
  });

  it("recarrega as tentativas com o passar do tempo", async () => {
    const t = convexTest(schema, modules);
    const accountId = await seedConta(t);
    await t.run((ctx) =>
      ctx.db.insert("authRateLimits", {
        identifier: accountId,
        attemptsLeft: 0,
        lastAttemptTime: Date.now() - 20 * 60 * 1000,
      }),
    );
    // 20 min recarregam ~3,3 tentativas
    expect(await t.mutation(internal.auth.loginLimite.estaBloqueada, { accountId })).toBe(false);
  });
});
