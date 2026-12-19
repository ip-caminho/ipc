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
  it("bloqueia na 11a tentativa, sem deixar o contador negativo, e libera ao zerar", async () => {
    const t = convexTest(schema, modules);
    const accountId = await seedConta(t);

    for (let i = 0; i < MAX_TENTATIVAS_POR_HORA; i++) {
      expect(await t.mutation(internal.auth.loginLimite.reservarTentativa, { accountId })).toBe(true);
    }
    expect(await t.mutation(internal.auth.loginLimite.reservarTentativa, { accountId })).toBe(false);
    expect(await t.mutation(internal.auth.loginLimite.reservarTentativa, { accountId })).toBe(false);
    const [estado] = await t.run((ctx) => ctx.db.query("authRateLimits").collect());
    expect(estado.attemptsLeft).toBeGreaterThanOrEqual(0);

    await t.mutation(internal.auth.loginLimite.zerar, { accountId });
    expect(await t.run((ctx) => ctx.db.query("authRateLimits").collect())).toHaveLength(0);
    expect(await t.mutation(internal.auth.loginLimite.reservarTentativa, { accountId })).toBe(true);
  });

  it("tentativas paralelas nao passam do limite", async () => {
    const t = convexTest(schema, modules);
    const accountId = await seedConta(t);
    const res = await Promise.all(
      Array.from({ length: MAX_TENTATIVAS_POR_HORA + 5 }, () =>
        t.mutation(internal.auth.loginLimite.reservarTentativa, { accountId }),
      ),
    );
    expect(res.filter(Boolean)).toHaveLength(MAX_TENTATIVAS_POR_HORA);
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
    expect(await t.mutation(internal.auth.loginLimite.reservarTentativa, { accountId })).toBe(true);
  });
});
