import { TIPO_GRAVACAO_OPTIONS } from "./constants";

const TITULO_MAX = 120;

// Prefixo de data no nome do arquivo: "2025 03 30 ", "2025-03-30 " ou "20250330 ".
// Mesmos tres formatos que a tela de lote reconhece para a data.
const PREFIXO_DATA = /^(?:\d{4}\s+\d{2}\s+\d{2}|\d{4}-\d{2}-\d{2}|\d{8})[\s._-]*/;

function rotuloDoTipo(tipo: string): string {
  return TIPO_GRAVACAO_OPTIONS.find((o) => o.value === tipo)?.label ?? "Gravação";
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** true se for "YYYY-MM-DD" e a data existir no calendario (mes e dia reais). */
export function dataISOValida(s: string): boolean {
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

/** Data de hoje no relogio local ("YYYY-MM-DD"), sem passar por UTC. */
export function hojeLocalISO(agora: Date = new Date()): string {
  return `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`;
}

/**
 * Data de hoje em Sao Paulo ("YYYY-MM-DD"), seja qual for o fuso do aparelho.
 * Mesmo calculo de hojeBR em convex/gravacoes/publicUpload.ts (UTC-3, sem
 * horario de verao desde 2019): tela e servidor concordam sobre "hoje".
 */
export function hojeSaoPauloISO(agora: Date = new Date()): string {
  const sp = new Date(agora.getTime() - 3 * 60 * 60 * 1000);
  return `${sp.getUTCFullYear()}-${pad(sp.getUTCMonth() + 1)}-${pad(sp.getUTCDate())}`;
}

/** Titulo sugerido: "<rotulo do tipo> — dd/MM/yyyy". Recebe a data ja escolhida. */
export function tituloProvisorio(tipo: string, dataISO: string): string {
  if (!dataISOValida(dataISO)) return rotuloDoTipo(tipo);
  const [ano, mes, dia] = dataISO.split("-");
  return `${rotuloDoTipo(tipo)} — ${dia}/${mes}/${ano}`;
}

/**
 * Titulo a partir do nome do arquivo: sem extensao e sem o prefixo de data.
 * Se sobrar vazio, cai no titulo provisorio do tipo e da data.
 */
export function tituloDoArquivo(
  nomeArquivo: string,
  tipo: string,
  dataISO: string
): string {
  const semExtensao = nomeArquivo.replace(/\.[A-Za-z0-9]{1,5}$/, "");
  const titulo = semExtensao
    .trim()
    .replace(PREFIXO_DATA, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TITULO_MAX)
    .trim();
  return titulo || tituloProvisorio(tipo, dataISO);
}
