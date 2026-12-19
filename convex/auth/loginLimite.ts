import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

// Limite de tentativas erradas por hora, com a mesma semântica do
// @convex-dev/auth (tabela authRateLimits, identifier = id da conta).
// A biblioteca fazia isso dentro da mutation que confere a senha; como a
// conferência passou para a action (Scrypt estoura 1 s na mutation), o
// controle do limite ficou aqui.
export const MAX_TENTATIVAS_POR_HORA = 10;
const HORA_MS = 60 * 60 * 1000;

async function estadoDoLimite(ctx: MutationCtx, identifier: string) {
  const limite = await ctx.db
    .query("authRateLimits")
    .withIndex("identifier", (q) => q.eq("identifier", identifier))
    .unique();
  if (limite === null) return null;
  const decorrido = Date.now() - limite.lastAttemptTime;
  // Recarrega as tentativas aos poucos, até o máximo por hora
  const tentativasRestantes = Math.min(
    MAX_TENTATIVAS_POR_HORA,
    limite.attemptsLeft + (decorrido * MAX_TENTATIVAS_POR_HORA) / HORA_MS,
  );
  return { limite, tentativasRestantes };
}

/** Verdadeiro quando a conta esgotou as tentativas erradas da hora. */
export const estaBloqueada = internalMutation({
  args: { accountId: v.id("authAccounts") },
  handler: async (ctx, { accountId }) => {
    const estado = await estadoDoLimite(ctx, accountId);
    return estado !== null && estado.tentativasRestantes < 1;
  },
});

/** Consome uma tentativa depois de uma senha errada. */
export const registrarFalha = internalMutation({
  args: { accountId: v.id("authAccounts") },
  handler: async (ctx, { accountId }) => {
    const estado = await estadoDoLimite(ctx, accountId);
    if (estado !== null) {
      await ctx.db.patch(estado.limite._id, {
        attemptsLeft: estado.tentativasRestantes - 1,
        lastAttemptTime: Date.now(),
      });
    } else {
      await ctx.db.insert("authRateLimits", {
        identifier: accountId,
        attemptsLeft: MAX_TENTATIVAS_POR_HORA - 1,
        lastAttemptTime: Date.now(),
      });
    }
  },
});

/** Zera o contador depois de um acerto. */
export const zerar = internalMutation({
  args: { accountId: v.id("authAccounts") },
  handler: async (ctx, { accountId }) => {
    const existente = await ctx.db
      .query("authRateLimits")
      .withIndex("identifier", (q) => q.eq("identifier", accountId as Id<"authAccounts">))
      .unique();
    if (existente !== null) await ctx.db.delete(existente._id);
  },
});
