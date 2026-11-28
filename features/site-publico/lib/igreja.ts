import { IGREJA_SEO } from "./seo";

// Defaults corretos da igreja — fallback caso o banco (getIgrejaInfo) esteja
// vazio. Mesma verdade do JSON-LD/rodapé; mantém o site robusto se a preferência
// sumir. Editar no painel sobrescreve estes valores no banco.
export const IGREJA_DEFAULTS = {
  nome: IGREJA_SEO.nome,
  endereco: `${IGREJA_SEO.endereco.rua} — ${IGREJA_SEO.endereco.bairro}, ${IGREJA_SEO.endereco.cidade}, ${IGREJA_SEO.endereco.uf}`,
  // Versão sem travessão para a busca do Google Maps.
  enderecoMapa: `${IGREJA_SEO.endereco.rua}, ${IGREJA_SEO.endereco.bairro}, ${IGREJA_SEO.endereco.cidade}, ${IGREJA_SEO.endereco.uf}`,
  horario: "Domingos · 10h",
  email: IGREJA_SEO.email,
  instagram: IGREJA_SEO.instagram,
  // Dados de ofertas (dízimos). Sem campo no SEO — defaults aqui.
  banco: "Santander (033)",
  agencia: "0108",
  conta: "13007643-7",
  pix: "48.792.102/0001-13",
} as const;

// Descrição factual da home (metadata): nome, horário e endereço, sem prosa.
export const SITE_DESCRICAO = `${IGREJA_DEFAULTS.nome}. Culto aos domingos, 10h. ${IGREJA_DEFAULTS.endereco}.`;

// Textos editáveis do hero da home (chaves `site.*`). Sem título no banco, o
// título é o nome da igreja; sem subtítulo, o parágrafo não é renderizado. Valor
// vazio, só espaços ou que não seja string conta como ausente.
export function resolverTextosHero(textos: { heroTitulo?: unknown; heroSub?: unknown }): {
  titulo: string;
  sub: string;
  tituloPadrao: boolean;
} {
  const limpar = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const titulo = limpar(textos.heroTitulo);
  return {
    titulo: titulo || IGREJA_DEFAULTS.nome,
    sub: limpar(textos.heroSub),
    tituloPadrao: !titulo,
  };
}

// "Dom · 10h — Culto" a partir da lista de horários do banco (ou null).
export function formatHorarios(
  horarios?: Array<{ dia: string; horario: string; tipo?: string }>,
): string | null {
  if (!horarios || horarios.length === 0) return null;
  return horarios
    .map((h) => `${h.dia} · ${h.horario}${h.tipo ? ` — ${h.tipo}` : ""}`)
    .join("  ·  ");
}
