import { convexTest } from "convex-test";
import { describe, it, expect, beforeAll } from "vitest";
import { Scrypt } from "lucia";
import { exportJWK, exportPKCS8, generateKeyPair } from "jose";
import schema from "../../schema";
import { modules } from "../../test.setup";
import { makeFunctionReference } from "convex/server";
import { passwordProvider, authorize } from "../auth";
import { opcoesBase } from "../senha";

// Referência por string evita TS2589 (árvore `api` profunda)
const refSignIn = makeFunctionReference<
  "action",
  { provider: string; params: Record<string, string> },
  { tokens: unknown }
>("auth:signIn");

const LOGIN = "5511999998888@membro.local";

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  process.env.JWT_PRIVATE_KEY = (await exportPKCS8(privateKey)).trimEnd().replace(/\n/g, " ");
  process.env.JWKS = JSON.stringify({ keys: [{ use: "sig", ...(await exportJWK(publicKey)) }] });
  process.env.SITE_URL = "http://localhost:3000";
  process.env.CONVEX_SITE_URL = "http://localhost:3000";
});

describe("provider sobrescrito", () => {
  it("o provider materializado usa o authorize e o crypto nossos", () => {
    const opcoes = (passwordProvider as unknown as { options: typeof opcoesBase }).options;
    expect(opcoes.authorize).toBe(authorize);
    expect(opcoes.authorize).not.toBe(opcoesBase.authorize);
    expect(opcoes.crypto).not.toBe(opcoesBase.crypto);
  });

  it("crypto devolve o hash recebido e nunca confere senha", async () => {
    const { crypto } = (passwordProvider as unknown as { options: typeof opcoesBase }).options;
    const hash = `${"a".repeat(32)}:${"b".repeat(128)}`;
    expect(await crypto.hashSecret(hash)).toBe(hash);
    // Senha em texto puro nunca é gravada
    await expect(crypto.hashSecret("senha-crua-123")).rejects.toThrow();
    expect(await crypto.verifySecret("x", "x")).toBe(false);
  });
});

describe("signUp e signIn pela action real", () => {
  it("signUp grava hash Scrypt valido e o signIn com a mesma senha entra", async () => {
    const t = convexTest(schema, modules);
    await t.action(refSignIn, {
      provider: "password",
      params: { flow: "signUp", email: LOGIN, password: "senha-certa-1" },
    });
    const [conta] = await t.run((ctx) => ctx.db.query("authAccounts").collect());
    expect(conta.secret).not.toBe("senha-certa-1");
    expect(await new Scrypt().verify(conta.secret as string, "senha-certa-1")).toBe(true);

    const entrou = await t.action(refSignIn, {
      provider: "password",
      params: { flow: "signIn", email: LOGIN, password: "senha-certa-1" },
    });
    expect(entrou.tokens).not.toBeNull();
    await expect(
      t.action(refSignIn, {
        provider: "password",
        params: { flow: "signIn", email: LOGIN, password: "errada-123" },
      }),
    ).rejects.toThrow();
  }, 30_000);

  it("signUp recusa senha curta e conta ja existente", async () => {
    const t = convexTest(schema, modules);
    await expect(
      t.action(refSignIn, {
        provider: "password",
        params: { flow: "signUp", email: LOGIN, password: "curta" },
      }),
    ).rejects.toThrow();
    await t.action(refSignIn, {
      provider: "password",
      params: { flow: "signUp", email: LOGIN, password: "senha-certa-1" },
    });
    await expect(
      t.action(refSignIn, {
        provider: "password",
        params: { flow: "signUp", email: LOGIN, password: "senha-certa-1" },
      }),
    ).rejects.toThrow();
  }, 30_000);
});
