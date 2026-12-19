import { Password } from "@convex-dev/auth/providers/Password";
import { makeFunctionReference } from "convex/server";
import type { ActionCtx } from "../_generated/server";

// Scrypt do mesmo formato que a biblioteca usa (lucia), para que as senhas
// já gravadas continuem valendo. Fica fora de auth.ts para poder ser
// importado por outros módulos sem arrastar a configuração do convexAuth.
type CryptoPassword = {
  hashSecret: (secret: string) => Promise<string>;
  verifySecret: (secret: string, hash: string) => Promise<boolean>;
};

export type OpcoesInternasPassword = {
  authorize: (
    params: Record<string, unknown>,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ctx: any,
  ) => Promise<{ userId: string; sessionId?: string } | null>;
  crypto: CryptoPassword;
};

export const passwordBase = Password();
export const opcoesBase = (
  passwordBase as unknown as { options: OpcoesInternasPassword }
).options;

// Referências por string: evita TS2589 (profundidade da árvore `internal`).
const refHashSenhaNode = makeFunctionReference<"action", { senha: string }, string>(
  "auth/senhaNode:hashSenhaNode",
);
const refVerificarSenhaNode = makeFunctionReference<
  "action",
  { senha: string; hash: string },
  boolean
>("auth/senhaNode:verificarSenhaNode");

type CtxAction = Pick<ActionCtx, "runAction">;

/** Gera o hash Scrypt nativo (Node) numa action; o JS puro leva ~15 s. */
export const hashSenha = (ctx: CtxAction, senha: string): Promise<string> =>
  ctx.runAction(refHashSenhaNode, { senha });

/**
 * Confere a senha contra o hash; hash malformado conta como senha errada
 * (tratado em verificarSenhaNode). Falha de infraestrutura sobe como erro,
 * para aparecer no log em vez de virar "senha incorreta".
 */
export const verificarSenha = (ctx: CtxAction, senha: string, hash: string): Promise<boolean> =>
  ctx.runAction(refVerificarSenhaNode, { senha, hash });

/** Mesma regra mínima da biblioteca (validateDefaultPasswordRequirements). */
export function validarSenha(senha: string | undefined): asserts senha is string {
  if (!senha || senha.length < 8) throw new Error("Invalid password");
}
