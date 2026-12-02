import { mutation, query } from "../_generated/server";
import { v } from "convex/values";
import { getPublicUrl } from "../files/helpers";
import { createActionAuditLog } from "../_shared/auditHelpers";

const TIPO = v.union(
  v.literal("SERMAO"),
  v.literal("ESTUDO_BIBLICO"),
  v.literal("PALESTRA"),
  v.literal("OUTRO"),
);

// Mesmo teto de TITULO_MAX (features/gravacoes/lib/rascunho.ts); convex nao
// importa de features/.
const TITULO_MAX = 120;

function tokenOk(token: string): boolean {
  const expected = process.env.AUDIO_UPLOAD_TOKEN;
  return !!expected && token === expected;
}

// Data de hoje (yyyy-MM-dd) no horario de Sao Paulo (UTC-3, sem horario de verao desde 2019).
// Offset manual evita depender de Intl com timeZone no runtime do Convex.
function hojeBR(): { iso: string } {
  const sp = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const y = sp.getUTCFullYear();
  const m = String(sp.getUTCMonth() + 1).padStart(2, "0");
  const d = String(sp.getUTCDate()).padStart(2, "0");
  return { iso: `${y}-${m}-${d}` };
}

// true se for "YYYY-MM-DD" e a data existir no calendario (mes e dia reais).
// Mesma regra de dataISOValida (features/gravacoes/lib/rascunho.ts); convex nao
// importa de features/.
function dataISOValida(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return (
    d.getUTCFullYear() === ano &&
    d.getUTCMonth() === mes - 1 &&
    d.getUTCDate() === dia
  );
}

// Valida o token sem expor nada — usado pela pagina /subir-audio para decidir se
// mostra o formulario ou um aviso de link invalido.
export const checkToken = query({
  args: { token: v.string() },
  handler: async (_ctx, args) => {
    return { valid: tokenOk(args.token) };
  },
});

// Cria a gravacao ja PUBLICADA (decisao do Andre, 02/12/2026: sem IA, nao ha o
// que revisar antes). A compressao ja aconteceu no browser (useAudioCompressor)
// antes do upload. Quem tem o link publica para os membros. A data do culto vem
// do voluntario (a tela ja a preenche com a de hoje); nao pode ser futura.
export const create = mutation({
  args: {
    token: v.string(),
    tipo: TIPO,
    audioUrl: v.string(),
    // Passagem biblica (SERMAO) ou titulo (demais tipos); obrigatorio
    titulo: v.string(),
    // Data do culto (yyyy-MM-dd); nao pode ser posterior a hoje em Sao Paulo
    data: v.string(),
    nome: v.optional(v.string()),
    observacao: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (!tokenOk(args.token)) {
      throw new Error("Link invalido ou expirado");
    }
    // So aceita URL gerada pelo nosso B2 na pasta de audio — evita injecao de URL
    const prefixo = getPublicUrl("gravacoes-audio/");
    if (!args.audioUrl.startsWith(prefixo)) {
      throw new Error("Audio invalido");
    }

    const titulo = args.titulo.trim();
    if (!titulo) {
      throw new Error(
        args.tipo === "SERMAO" ? "Informe a passagem bíblica" : "Informe o título",
      );
    }
    if (titulo.length > TITULO_MAX) {
      throw new Error(`Texto muito longo (máximo de ${TITULO_MAX} caracteres)`);
    }

    const { iso: hoje } = hojeBR();
    if (!dataISOValida(args.data) || args.data > hoje) {
      throw new Error("Data inválida");
    }

    const enviadoPor = args.nome?.trim();
    const obs = args.observacao?.trim();
    const descricaoPartes = [
      enviadoPor ? `Enviado por ${enviadoPor}` : "Enviado pelo formulario publico",
      obs || null,
    ].filter(Boolean);

    const id = await ctx.db.insert("gravacoes", {
      titulo,
      // No sermao o texto digitado e a passagem; textoBase alimenta filtro e busca
      ...(args.tipo === "SERMAO" ? { textoBase: titulo } : {}),
      tipo: args.tipo,
      data: args.data,
      audioUrl: args.audioUrl,
      status: "PUBLICADO",
      descricao: descricaoPartes.join(". "),
    });

    // O log registra a origem; fica sem autor quando nao ha login (com sessao
    // ativa, getAuditActor usa o usuario logado)
    await createActionAuditLog(ctx, "CREATE", "gravacoes", id, {
      field: "origem",
      to: "link público de envio",
    });

    return { id };
  },
});
