import { convexAuth, createAccount, retrieveAccount } from "@convex-dev/auth/server";
import { makeFunctionReference } from "convex/server";
import type { Id } from "../_generated/dataModel";
import {
  hashSenha,
  opcoesBase,
  passwordBase,
  validarSenha,
  verificarSenha,
  type OpcoesInternasPassword,
} from "./senha";

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// Referências por string: evita TS2589 (profundidade da árvore `internal`).
const refReservarTentativa = makeFunctionReference<
  "mutation",
  { accountId: Id<"authAccounts"> },
  boolean
>("auth/loginLimite:reservarTentativa");
const refZerarLimite = makeFunctionReference<
  "mutation",
  { accountId: Id<"authAccounts"> }
>("auth/loginLimite:zerar");

/**
 * O Scrypt estoura o limite de 1 s das mutations. Por isso a biblioteca não
 * pode mais ter senha em texto puro dentro das mutations dela:
 * - signIn: a conta é buscada sem secret e a senha é conferida aqui, na action;
 * - signUp: o hash é gerado aqui e a biblioteca grava o hash pronto;
 * - esqueci-senha: recuperarSenha.ts gera o hash na action (hashSenha).
 * Os demais fluxos (reset, verificação por e-mail) não estão habilitados e
 * seguem o authorize original.
 */
export const authorize: OpcoesInternasPassword["authorize"] = async (params, ctx) => {
  const email = params.email as string;
  const password = params.password as string | undefined;

  if (params.flow === "signUp") {
    validarSenha(password);
    const { user } = await createAccount(ctx, {
      provider: "password",
      // Hash pronto: o crypto abaixo grava o secret como veio
      account: { id: email, secret: await hashSenha(ctx, password) },
      profile: { email },
      shouldLinkViaEmail: false,
      shouldLinkViaPhone: false,
    });
    return { userId: user._id };
  }

  if (params.flow !== "signIn") {
    return opcoesBase.authorize(params, ctx);
  }
  if (password === undefined) {
    throw new Error("Missing `password` param for `signIn` flow");
  }

  // Lança se a conta não existe
  let retrieved;
  try {
    retrieved = await retrieveAccount(ctx, {
      provider: "password",
      account: { id: email },
    });
  } catch {
    throw new Error("Invalid credentials");
  }
  const { account, user } = retrieved;

  // Confere e já desconta a tentativa numa só mutation (sem corrida entre
  // tentativas paralelas); o acerto zera o contador.
  const liberada = await ctx.runMutation(refReservarTentativa, {
    accountId: account._id,
  });
  if (!liberada) throw new Error("Invalid credentials");

  if (!(await verificarSenha(ctx, password, (account.secret as string | undefined) ?? ""))) {
    throw new Error("Invalid credentials");
  }
  await ctx.runMutation(refZerarLimite, { accountId: account._id });
  return { userId: user._id };
};

/**
 * crypto sobrescrito: a biblioteca só chama hashSecret/verifySecret dentro de
 * mutations (createAccountFromCredentials, modifyAccount e
 * retrieveAccountWithCredentials com secret). Todos os nossos chamadores
 * passam o hash já pronto, então hashSecret devolve o valor recebido. E
 * verifySecret devolve sempre false: a única conferência real de senha é a do
 * signIn acima, e o único caminho que cairia aqui é signUp de conta já
 * existente, que a página de ativação trata caindo para signIn.
 */
const crypto: OpcoesInternasPassword["crypto"] = {
  hashSecret: async (hashPronto) => {
    // Defesa: recusa senha em texto puro, para nunca gravá-la sem hash
    if (!/^[0-9a-f]{32}:[0-9a-f]{128}$/.test(hashPronto)) {
      throw new Error("Esperado hash Scrypt pronto");
    }
    return hashPronto;
  },
  verifySecret: async () => false,
};

export const passwordProvider = {
  ...passwordBase,
  options: { ...opcoesBase, authorize, crypto },
} as typeof passwordBase;

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [passwordProvider],
  session: {
    inactiveDurationMs: TWELVE_HOURS_MS,
    totalDurationMs: THIRTY_DAYS_MS,
  },
});
