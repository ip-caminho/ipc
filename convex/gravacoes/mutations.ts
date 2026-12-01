import { mutation } from "../_generated/server";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import { getAuthUserId } from "@convex-dev/auth/server";
import { createFieldAuditLogs, createActionAuditLog } from "../_shared/auditHelpers";
import { requirePermission } from "../_shared/requirePermission";
import { apagarArquivosSumidos } from "../files/orfaos";
import { getPublicUrl } from "../files/urls";

export const create = mutation({
  args: {
    titulo: v.string(),
    tipo: v.union(
      v.literal("SERMAO"),
      v.literal("ESTUDO_BIBLICO"),
      v.literal("PALESTRA"),
      v.literal("OUTRO")
    ),
    pregadorId: v.optional(v.id("membros")),
    pregadorNome: v.optional(v.string()),
    data: v.string(),
    descricao: v.optional(v.string()),
    resumo: v.optional(v.string()),
    textoBase: v.optional(v.string()),
    audioUrl: v.string(),
    serieId: v.optional(v.id("serieGravacoes")),
    materiaisComplementares: v.optional(v.array(v.string())),
    tags: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    // Cadastro manual ja publica: criar exige tambem o poder de publicar
    // (gravacoes:update, o mesmo de `publish`).
    await requirePermission(ctx, "gravacoes:create");
    await requirePermission(ctx, "gravacoes:update");

    // So aceita o endereco gerado pelo nosso upload na pasta de audio — evita
    // injecao de URL (mesma regra do /subir-audio).
    if (!args.audioUrl.startsWith(getPublicUrl("gravacoes-audio/"))) {
      throw new Error("Audio invalido");
    }
    if (!args.titulo.trim()) {
      throw new Error("Titulo obrigatorio");
    }

    const id = await ctx.db.insert("gravacoes", {
      ...args,
      titulo: args.titulo.trim(),
      status: "PUBLICADO",
    });

    await createActionAuditLog(ctx, "CREATE", "gravacoes", id);
    return id;
  },
});

export const update = mutation({
  args: {
    id: v.id("gravacoes"),
    data: v.any(),
  },
  handler: async (ctx, { id, data }) => {
    await requirePermission(ctx, "gravacoes:update");

    const oldRecord = await ctx.db.get(id);
    if (!oldRecord) throw new Error("Gravacao not found");

    // Player e UI preferem inicioConteudo/fimConteudo. Ao editar o trecho do
    // sermao (inicioSermao/fimSermao), sincroniza esses campos — senao o
    // playback continua usando o valor antigo de inicioConteudo.
    const patch = { ...data };
    if (data.inicioSermao !== undefined) patch.inicioConteudo = data.inicioSermao;
    if (data.fimSermao !== undefined) patch.fimConteudo = data.fimSermao;

    await ctx.db.patch(id, patch);
    const newRecord = await ctx.db.get(id);

    await createFieldAuditLogs(ctx, oldRecord, newRecord, "gravacoes", id);
    await apagarArquivosSumidos(ctx, "gravacoes", oldRecord, newRecord);
    return id;
  },
});

export const publish = mutation({
  args: { id: v.id("gravacoes") },
  handler: async (ctx, { id }) => {
    // Publicar/despublicar e o mesmo poder editorial que editar (a UI usa
    // can("gravacoes:update") para os dois botoes).
    await requirePermission(ctx, "gravacoes:update");

    const oldRecord = await ctx.db.get(id);
    if (!oldRecord) throw new Error("Gravacao not found");

    await ctx.db.patch(id, { status: "PUBLICADO" });
    const newRecord = await ctx.db.get(id);

    await createFieldAuditLogs(ctx, oldRecord, newRecord, "gravacoes", id);
    return id;
  },
});

export const remove = mutation({
  args: { id: v.id("gravacoes") },
  handler: async (ctx, { id }) => {
    // Apaga tambem o audio no B2, comentarios, reacoes e escutas — destrutivo.
    await requirePermission(ctx, "gravacoes:delete");

    const gravacao = await ctx.db.get(id);
    if (!gravacao) throw new Error("Gravacao nao encontrada");

    // Delete audio file from B2
    if (gravacao.audioUrl) {
      // @ts-ignore Convex TS2589 (instanciacao de tipo profunda)
      await ctx.scheduler.runAfter(0, internal.files.upload.deleteFile, {
        url: gravacao.audioUrl,
      });
    }

    // Delete comentarios (tabela unificada)
    const comentarios = await ctx.db
      .query("comentarios")
      .withIndex("by_entidade", (q: any) =>
        q.eq("entidadeTipo", "gravacoes").eq("entidadeId", id)
      )
      .collect();
    for (const c of comentarios) {
      await ctx.db.delete(c._id);
    }

    // Delete reacoes
    const reacoes = await ctx.db
      .query("reacoesGravacao")
      .withIndex("by_gravacao", (q: any) => q.eq("gravacaoId", id))
      .collect();
    for (const r of reacoes) {
      await ctx.db.delete(r._id);
    }

    // Delete escutas
    const escutas = await ctx.db
      .query("escutasGravacao")
      .withIndex("by_gravacao", (q: any) => q.eq("gravacaoId", id))
      .collect();
    for (const e of escutas) {
      await ctx.db.delete(e._id);
    }

    await createActionAuditLog(ctx, "DELETE", "gravacoes", id);
    await ctx.db.delete(id);
  },
});
