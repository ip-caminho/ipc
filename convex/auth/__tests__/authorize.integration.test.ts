import { convexTest } from "convex-test";
import { describe, it, expect } from "vitest";
import { Scrypt } from "lucia";
import { getFunctionName, makeFunctionReference } from "convex/server";
import schema from "../../schema";
import { modules } from "../../test.setup";

// O authorize do signIn confere a senha na action: aqui o ctx é simulado
// (auth:store devolve a conta, as mutations de limite rodam no convex-test).
async function montar(senha: string) {
  const t = convexTest(schema, modules);
  const hash = await new Scrypt().hash(senha);
  const { accountId, userId } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", {});
    const accountId = await ctx.db.insert("authAccounts", {
      userId,
      provider: "password",
      providerAccountId: "5511999998888@membro.local",
      secret: hash,
    });
    return { accountId, userId };
  });
  const ctx = {
    // As internalActions "use node" de senha rodam no convex-test
    runAction: async (ref: unknown, args: Record<string, unknown>) => {
      const destino = makeFunctionReference<"action", Record<string, unknown>>(
        getFunctionName(ref as never),
      );
      return t.action(destino, args);
    },
    runMutation: async (ref: unknown, args: Record<string, unknown>) => {
      if (ref === "auth:store") {
        const a = (args.args as { account: { id: string; secret?: string } }).account;
        expect(a.secret).toBeUndefined(); // nunca confere o secret na mutation
        return t.run(async (c) => {
          const conta = await c.db
            .query("authAccounts")
            .withIndex("providerAndAccountId", (q) =>
              q.eq("provider", "password").eq("providerAccountId", a.id),
            )
            .unique();
          if (!conta) return "InvalidAccountId";
          return { account: conta, user: await c.db.get(conta.userId) };
        });
      }
      const nome = getFunctionName(ref as never);
      // Referência por string evita TS2589 (árvore `internal` profunda)
      const destino = makeFunctionReference<"mutation", Record<string, unknown>>(nome);
      return t.mutation(destino, args);
    },
  };
  return { t, ctx, accountId, userId };
}

const params = (password: string, email = "5511999998888@membro.local") => ({
  flow: "signIn",
  email,
  password,
});

describe("authorize signIn", () => {
  it("aceita senha correta e devolve o usuário", async () => {
    const { ctx, userId } = await montar("senha-certa-1");
    const { authorize } = await import("../auth");
    expect(await authorize(params("senha-certa-1"), ctx)).toEqual({ userId });
  });

  it("recusa senha errada e conta inexistente", async () => {
    const { ctx } = await montar("senha-certa-1");
    const { authorize } = await import("../auth");
    await expect(authorize(params("errada"), ctx)).rejects.toThrow("Invalid credentials");
    await expect(
      authorize(params("senha-certa-1", "outro@membro.local"), ctx),
    ).rejects.toThrow("Invalid credentials");
  });

  it("bloqueia após 10 erros, mesmo com a senha certa, e acerto zera o contador", async () => {
    const { t, ctx } = await montar("senha-certa-1");
    const { authorize } = await import("../auth");
    for (let i = 0; i < 5; i++) {
      await expect(authorize(params("errada"), ctx)).rejects.toThrow();
    }
    await authorize(params("senha-certa-1"), ctx);
    expect(await t.run((c) => c.db.query("authRateLimits").collect())).toHaveLength(0);
    for (let i = 0; i < 10; i++) {
      await expect(authorize(params("errada"), ctx)).rejects.toThrow();
    }
    await expect(authorize(params("senha-certa-1"), ctx)).rejects.toThrow("Invalid credentials");
  }, 30_000);
});
