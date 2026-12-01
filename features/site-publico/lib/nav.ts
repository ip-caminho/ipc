// Navegação do site público (rotas sem auth). Vazia enquanto o site está em
// construção: /agenda, /visite e /inscricoes redirecionam para a nota da home
// (ver next.config.ts).
export const NAV_PUBLICO: ReadonlyArray<{ label: string; href: string }> = [];

// Retorno de convex `preferencias.getIgrejaInfo`
export type IgrejaInfo = {
  nome?: string;
  descricao?: string;
  foto?: string;
  endereco?: string;
  googleMapsEmbed?: string;
  horarios?: Array<{ dia: string; horario: string; tipo: string }>;
  whatsapp?: string;
  telefone?: string;
  email?: string;
  banco?: string;
  agencia?: string;
  conta?: string;
  pix?: string;
  educacional?: Array<{ turma: string; responsavel: string }>;
};
