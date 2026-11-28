import { getAuthUserId } from "@convex-dev/auth/server";
import { internalQuery } from "../_generated/server";
import { v } from "convex/values";
import {
  EDU_VOLUNTARIO_DERIVED,
  derivedEduVoluntarioPerms,
} from "./eduVoluntarioPerms";
import {
  inheritsFromMembro,
  mergeMembroInheritance,
} from "../preferencias/rbacHelpers";

const DERIVED_SET = new Set<string>(EDU_VOLUNTARIO_DERIVED);

/**
 * Herança do papel membro (vale para todo mundo, menos admin). Une a `base` já
 * calculada pelo chamador com a linha do papel "membro" do banco. Para admin,
 * membro sem snapshot ou base com "*", devolve a base sem ler o banco. A união
 * é só na leitura: nunca é gravada no snapshot nem na linha do papel.
 */
export async function withMembroInheritance(
  ctx: any,
  membro: { role: string; permissions?: string[] },
  base: string[]
): Promise<string[]> {
  const hasSnapshot = (membro.permissions?.length ?? 0) > 0;
  if (!inheritsFromMembro(membro.role, hasSnapshot) || base.includes("*")) return base;
  const membroRole = await ctx.db
    .query("rolePermissions")
    .withIndex("by_role", (q: any) => q.eq("role", "membro"))
    .first();
  return mergeMembroInheritance(membro.role, base, membroRole?.permissions, hasSnapshot);
}

async function loadAuthAndPerms(ctx: any) {
  const userId = await getAuthUserId(ctx);
  if (!userId) return null;

  const membro = await ctx.db
    .query("membros")
    .withIndex("by_user_id", (q: any) => q.eq("userId", userId))
    .first();
  if (!membro) return null;

  if (membro.role === "admin") return { userId, membro, perms: ["*"] };

  const rolePerms = await ctx.db
    .query("rolePermissions")
    .withIndex("by_role", (q: any) => q.eq("role", membro.role))
    .first();
  const base: string[] = membro.permissions?.length > 0
    ? membro.permissions
    : (rolePerms?.permissions ?? []);
  const perms = await withMembroInheritance(ctx, membro, base);

  return { userId, membro, perms };
}

function permsAllow(perms: string[], permission: string): boolean {
  if (perms.includes("*")) return true;
  if (perms.includes(permission)) return true;
  return false;
}

// Permite se a base concede OU se a permissão pedida é derivada de ser
// voluntário (Prof/Aux) do educacional. A leitura de eduVoluntarios só ocorre
// quando a base nega E a permissão pedida é uma das derivadas.
async function allows(
  ctx: any,
  membro: any,
  perms: string[],
  permission: string
): Promise<boolean> {
  if (permsAllow(perms, permission)) return true;
  if (DERIVED_SET.has(permission)) {
    const derived = await derivedEduVoluntarioPerms(ctx, membro._id);
    if (derived.includes(permission)) return true;
  }
  return false;
}

/**
 * Shared permission check for mutations.
 * Verifies authentication + role-based permission.
 * Returns userId and membro if authorized.
 */
export async function requirePermission(ctx: any, permission: string) {
  const ctxData = await loadAuthAndPerms(ctx);
  if (!ctxData) throw new Error("Not authenticated");
  const { userId, membro, perms } = ctxData;

  if (!(await allows(ctx, membro, perms, permission))) {
    throw new Error("Sem permissao");
  }

  return { userId, membro };
}

/**
 * Variante silenciosa de requirePermission: retorna null em vez de lançar.
 * Use em queries que devem degradar graciosamente (ex: widget de dashboard
 * que precisa retornar [] quando o usuário não tem a permissão).
 */
export async function checkPermission(ctx: any, permission: string) {
  const ctxData = await loadAuthAndPerms(ctx);
  if (!ctxData) return null;
  const { userId, membro, perms } = ctxData;

  if (!(await allows(ctx, membro, perms, permission))) return null;

  return { userId, membro };
}

/**
 * Variante silenciosa de requireAnyPermission: retorna null em vez de lançar.
 * Uma só carga de autenticação/papel para várias permissões.
 */
export async function checkAnyPermission(ctx: any, permissions: string[]) {
  const ctxData = await loadAuthAndPerms(ctx);
  if (!ctxData) return null;
  const { userId, membro, perms } = ctxData;

  for (const p of permissions) {
    if (await allows(ctx, membro, perms, p)) return { userId, membro };
  }
  return null;
}

/**
 * Como requirePermission, mas aceita qualquer uma de várias permissões.
 * Útil para queries compartilhadas entre fluxos (ex: "membros:read" OU
 * "diretorio:read").
 */
export async function requireAnyPermission(ctx: any, permissions: string[]) {
  const ctxData = await loadAuthAndPerms(ctx);
  if (!ctxData) throw new Error("Not authenticated");
  const { userId, membro, perms } = ctxData;

  let ok = false;
  for (const p of permissions) {
    if (await allows(ctx, membro, perms, p)) {
      ok = true;
      break;
    }
  }
  if (!ok) throw new Error("Sem permissao");

  return { userId, membro };
}

/**
 * Query interna para checar permissão de dentro de uma `action` (actions não
 * têm `ctx.db`, então não podem chamar os helpers acima diretamente). A action
 * chama esta query via `ctx.runQuery` e a identidade autenticada é propagada.
 * Passe `"*"` para exigir admin.
 */
export const currentUserHasPermission = internalQuery({
  args: { permission: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { permission }) => {
    const data = await loadAuthAndPerms(ctx);
    if (!data) return false;
    return await allows(ctx, data.membro, data.perms, permission);
  },
});
