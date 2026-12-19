import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth, retrieveAccount } from "@convex-dev/auth/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

type AuthorizeFn = (
  params: Record<string, unknown>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
) => Promise<{ userId: Id<"users">; sessionId?: Id<"authSessions"> } | null>;

type ProviderInterno = {
  options: {
    authorize: AuthorizeFn;
    crypto: {
      verifySecret: (secret: string, hash: string) => Promise<boolean>;
    };
  };
};

const base = Password();
const { authorize: authorizeOriginal, crypto } = (
  base as unknown as ProviderInterno
).options;

/**
 * No signIn, a biblioteca confere a senha dentro de uma mutation, e o Scrypt
 * estoura o limite de 1 s dela. Aqui a conta é buscada sem secret e a senha
 * é conferida na action. Os demais fluxos (signUp, reset) seguem o original.
 */
export const authorize: AuthorizeFn = async (params, ctx) => {
  if (params.flow !== "signIn") {
    return authorizeOriginal(params, ctx);
  }
  const email = params.email as string;
  const password = params.password as string | undefined;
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

  if (await ctx.runMutation(internal.auth.loginLimite.estaBloqueada, { accountId: account._id })) {
    throw new Error("Invalid credentials");
  }

  let senhaCorreta = false;
  try {
    senhaCorreta = await crypto.verifySecret(password, (account.secret as string | undefined) ?? "");
  } catch {
    // Hash malformado conta como senha errada
    senhaCorreta = false;
  }

  if (!senhaCorreta) {
    await ctx.runMutation(internal.auth.loginLimite.registrarFalha, { accountId: account._id });
    throw new Error("Invalid credentials");
  }
  await ctx.runMutation(internal.auth.loginLimite.zerar, { accountId: account._id });
  return { userId: user._id };
};

const passwordProvider = {
  ...base,
  options: { ...(base as unknown as ProviderInterno).options, authorize },
} as typeof base;

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [passwordProvider],
  session: {
    inactiveDurationMs: TWELVE_HOURS_MS,
    totalDurationMs: THIRTY_DAYS_MS,
  },
});
