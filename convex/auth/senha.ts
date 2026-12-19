import { Password } from "@convex-dev/auth/providers/Password";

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

/** Gera o hash Scrypt (rodar sempre em action: na mutation estoura 1 s). */
export const hashSenha = (senha: string) => opcoesBase.crypto.hashSecret(senha);

/** Confere a senha contra o hash; hash malformado conta como senha errada. */
export async function verificarSenha(senha: string, hash: string) {
  try {
    return await opcoesBase.crypto.verifySecret(senha, hash);
  } catch {
    return false;
  }
}

/** Mesma regra mínima da biblioteca (validateDefaultPasswordRequirements). */
export function validarSenha(senha: string | undefined): asserts senha is string {
  if (!senha || senha.length < 8) throw new Error("Invalid password");
}
