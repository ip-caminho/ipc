import { describe, it, expect } from "vitest";
import { Scrypt } from "lucia";
import { convexTest } from "convex-test";
import { makeFunctionReference } from "convex/server";
import schema from "../../schema";
import { modules } from "../../test.setup";

const refHash = makeFunctionReference<"action", { senha: string }, string>(
  "auth/senhaNode:hashSenhaNode",
);
const refVerificar = makeFunctionReference<
  "action",
  { senha: string; hash: string },
  boolean
>("auth/senhaNode:verificarSenhaNode");

describe("senhaNode compatível com o Scrypt do lucia", () => {
  const t = convexTest(schema, modules);

  it("hash do node é aceito pelo lucia", async () => {
    const hash = await t.action(refHash, { senha: "senha-certa-1" });
    expect(hash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(await new Scrypt().verify(hash, "senha-certa-1")).toBe(true);
    expect(await new Scrypt().verify(hash, "errada-123")).toBe(false);
  }, 30_000);

  it("hash do lucia é aceito pelo node (inclusive NFKC)", async () => {
    const hash = await new Scrypt().hash("ｓenha-ção-1");
    expect(await t.action(refVerificar, { senha: "ｓenha-ção-1", hash })).toBe(true);
    expect(await t.action(refVerificar, { senha: "senha-ção-1", hash })).toBe(true);
    expect(await t.action(refVerificar, { senha: "errada-123", hash })).toBe(false);
  }, 30_000);

  it("hash malformado vira false", async () => {
    for (const hash of ["", "abc", "a:b:c", `${"a".repeat(32)}:zz`, `${"a".repeat(32)}:${"b".repeat(10)}`]) {
      expect(await t.action(refVerificar, { senha: "senha-certa-1", hash })).toBe(false);
    }
  });
});
