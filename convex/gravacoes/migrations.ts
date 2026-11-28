import { internalMutation } from "../_generated/server";
import { v } from "convex/values";
import { extrairFrases } from "./iaHelpers";
import { getSaoPauloDateString } from "../_shared/datetime";
import { createActionAuditLog, createFieldAuditLogs } from "../_shared/auditHelpers";

// Lazy-load to avoid TS2589 "type instantiation excessively deep"
function getMigrarIaRef() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { internal } = require("../_generated/api");
  return internal.gravacoes.migrations.migrarIaParaTabela;
}

function getBackfillContadoresRef() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { internal } = require("../_generated/api");
  return internal.gravacoes.migrations.backfillContadores;
}

/**
 * Recalcula reacoesResumo + comentariosCount + ultimoComentarioEm (valor
 * absoluto, idempotente) para cada gravacao. Rodar APOS deploy das mutations
 * que mantem os campos (gravacoes/comentarios.ts) — assim escritas concorrentes
 * durante o backfill sao absorvidas pelo delta e o backfill so corrige o
 * baseline.
 *
 * Rodar: npx convex run gravacoes/migrations:backfillContadores --prod
 */
export const backfillContadores = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("gravacoes")
      .paginate({ cursor: args.cursor ?? null, numItems: 20 });

    for (const g of page.page) {
      const reacoes = await ctx.db
        .query("reacoesGravacao")
        .withIndex("by_gravacao", (q) => q.eq("gravacaoId", g._id))
        .collect();
      const counts: Record<string, number> = {};
      for (const r of reacoes) counts[r.tipo] = (counts[r.tipo] ?? 0) + 1;
      const resumo = Object.entries(counts).map(([tipo, count]) => ({ tipo, count }));

      const comentarios = await ctx.db
        .query("comentarios")
        .withIndex("by_entidade", (q) =>
          q.eq("entidadeTipo", "gravacoes").eq("entidadeId", g._id),
        )
        .collect();

      // Timestamp do comentario mais recente (undefined se nao houver nenhum)
      const ultimoComentarioEm = comentarios.reduce<number | undefined>(
        (max, c) => (max == null || c.criadoEm > max ? c.criadoEm : max),
        undefined,
      );

      await ctx.db.patch(g._id, {
        reacoesResumo: resumo,
        comentariosCount: comentarios.length,
        ultimoComentarioEm,
      });
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, getBackfillContadoresRef(), {
        cursor: page.continueCursor,
      });
    }

    console.log(
      `backfillContadores: ${page.page.length} gravacoes neste lote, isDone=${page.isDone}`,
    );
    return { processados: page.page.length, isDone: page.isDone };
  },
});

/**
 * Move iaTranscricao/iaResultado dos docs de gravacoes para a tabela
 * gravacoesIA e denormaliza iaFrases. Roda em lotes pequenos (docs legados
 * tem ~60 KB) e se auto-agenda ate terminar.
 *
 * Rodar apos deploy: npx convex run gravacoes/migrations:migrarIaParaTabela --prod
 */
export const migrarIaParaTabela = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("gravacoes")
      .paginate({ cursor: args.cursor ?? null, numItems: 20 });

    let movidos = 0;
    for (const g of page.page) {
      if (g.iaTranscricao === undefined && g.iaResultado === undefined) continue;

      const pesado: Record<string, unknown> = {};
      if (g.iaTranscricao !== undefined) pesado.transcricao = g.iaTranscricao;
      if (g.iaResultado !== undefined) pesado.resultado = g.iaResultado;

      const existente = await ctx.db
        .query("gravacoesIA")
        .withIndex("by_gravacao", (q) => q.eq("gravacaoId", g._id))
        .first();
      if (existente) {
        await ctx.db.patch(existente._id, pesado);
      } else {
        await ctx.db.insert("gravacoesIA", { gravacaoId: g._id, ...pesado });
      }

      await ctx.db.patch(g._id, {
        iaTranscricao: undefined,
        iaResultado: undefined,
        iaFrases: g.iaFrases ?? extrairFrases(g.iaResultado),
      });
      movidos++;
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, getMigrarIaRef(), {
        cursor: page.continueCursor,
      });
    }

    console.log(`migrarIaParaTabela: ${movidos} movidos neste lote, isDone=${page.isDone}`);
    return { movidos, isDone: page.isDone };
  },
});

/**
 * Despublica do site os eventos criados pela IA (origem "aviso-ia"), futuros e
 * passados (#382). Eventos de pessoa nao sao tocados.
 *
 * Passados entram porque o formulario de edicao abre um evento sem o campo com
 * o botao de publicar ligado (`?? true`): corrigir a data de um evento antigo da
 * IA para o futuro o republicaria sem ninguem escolher. Vale a decisao 10 do PRD:
 * despublicar todos os de origem "aviso-ia" que nao estao com `false`, inclusive
 * os que estao com `true` (nao ha como saber se foi escolha ou so edicao de
 * titulo/data); uma pessoa republica no painel Agenda os que quiser.
 *
 * Sem `aplicar`: so lista (simulacao) — id, titulo, data, se e passado, valor
 * atual de `publicadoNoSite` e se sera alterado. Com `aplicar: true`: grava
 * `publicadoNoSite: false` nos que nao estao com `false` (em todos, ou so nos
 * `ids` informados) e registra auditoria (campo alterado + motivo) para cada um.
 * Aplicar roda UMA vez so. Depois disso, so a simulacao (para conferir) e
 * `ids` para casos pontuais: uma segunda aplicacao sem `ids` despublicaria
 * eventos que uma pessoa republicou de proposito no painel Agenda.
 *
 * Leitura: nao ha indice por `origem`, entao le a tabela inteira pelo indice
 * by_data e seleciona em memoria (sem `.filter()` de banco). Volume (estimado,
 * nao medido em producao): o calendario de uma igreja tem ordem de centenas de
 * eventos no total; a funcao roda so por linha de comando, poucas vezes (uma aplicacao), e
 * cabe folgado no limite de uma transacao.
 *
 * Simular: npx convex run gravacoes/migrations:despublicarEventosAvisoIa --prod
 * Aplicar: npx convex run gravacoes/migrations:despublicarEventosAvisoIa '{"aplicar":true}' --prod
 */
export const despublicarEventosAvisoIa = internalMutation({
  args: {
    aplicar: v.optional(v.boolean()),
    ids: v.optional(v.array(v.id("calendarioEventos"))),
  },
  handler: async (ctx, { aplicar, ids }) => {
    // Mesmo "hoje" da agenda publica (convex/public/agenda.ts); aqui so serve
    // para marcar quais eventos ja passaram
    const hoje = getSaoPauloDateString();
    const todos = await ctx.db.query("calendarioEventos").withIndex("by_data").collect();
    const eventosIa = todos.filter((e) => e.origem === "aviso-ia");

    const escolhidos = ids ? new Set<string>(ids) : null;
    const deveAlterar = (e: (typeof eventosIa)[number]) =>
      e.publicadoNoSite !== false && (!escolhidos || escolhidos.has(e._id));

    const eventos = eventosIa.map((e) => ({
      id: e._id,
      titulo: e.titulo,
      data: e.data,
      passado: e.data < hoje,
      publicadoNoSite: e.publicadoNoSite ?? null,
      alterar: deveAlterar(e),
    }));

    // Ids informados que nao sao evento da IA (de pessoa ou inexistente):
    // ignorados, so reportados.
    const idsIgnorados = ids
      ? ids.filter((id) => !eventosIa.some((e) => e._id === id))
      : [];

    let alterados = 0;
    if (aplicar) {
      for (const e of eventosIa) {
        if (!deveAlterar(e)) continue;
        await ctx.db.patch(e._id, { publicadoNoSite: false });
        await createFieldAuditLogs(
          ctx,
          e,
          { ...e, publicadoNoSite: false },
          "calendarioEventos",
          e._id,
        );
        await createActionAuditLog(ctx, "UPDATE", "calendarioEventos", e._id, {
          field: "motivo",
          to: "correção em lote #382, linha de comando",
        });
        alterados++;
      }
    }

    console.log(
      `despublicarEventosAvisoIa: ${eventos.length} eventos da IA (hoje = ${hoje}), aplicar=${!!aplicar}, alterados=${alterados}`,
    );
    return { aplicar: !!aplicar, hoje, eventos, idsIgnorados, alterados };
  },
});
