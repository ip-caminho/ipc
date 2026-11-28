import type { Metadata } from "next";
import { MDXLayout } from "@features/site-publico/components/MDXLayout";
import { getIgrejaInfoPublic } from "@features/site-publico/lib/data";
import { IGREJA_DEFAULTS, formatHorarios } from "@features/site-publico/lib/igreja";

export const metadata: Metadata = {
  title: "Visite — IPC",
};

// Dados da igreja mudam raramente; lê de getIgrejaInfo (editável no painel) com
// fallback para IGREJA_DEFAULTS. Culto único: domingo, 10h.
export const revalidate = 900;

export default async function VisitePage() {
  const i = await getIgrejaInfoPublic();
  const endereco = i.endereco || IGREJA_DEFAULTS.endereco;
  const enderecoMapa = i.endereco || IGREJA_DEFAULTS.enderecoMapa;
  const horario = formatHorarios(i.horarios) || IGREJA_DEFAULTS.horario;

  return (
    <MDXLayout>
      <p className="eyebrow">Igreja Presbiteriana do Caminho · São Paulo</p>
      <h1 className="mt-3 font-[family-name:var(--font-spectral)] text-[length:clamp(1.9rem,4.5vw,2.5rem)] font-semibold leading-[1.14] tracking-[-0.015em] text-[color:var(--text-strong)]">
        Visite
      </h1>

      <dl className="mt-8 grid grid-cols-1 gap-6 border-y border-[color:var(--border-subtle)] py-8 sm:grid-cols-2">
        <div>
          <dt className="eyebrow">Quando</dt>
          <dd className="mt-2 font-[family-name:var(--font-source-sans)] text-[length:var(--text-sm)] text-[color:var(--text-body)]">
            {horario}
          </dd>
        </div>
        <div>
          <dt className="eyebrow">Onde</dt>
          <dd className="mt-2 font-[family-name:var(--font-source-sans)] text-[length:var(--text-sm)] text-[color:var(--text-body)]">
            {endereco}
          </dd>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(enderecoMapa)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="link-quiet mt-2 inline-block"
          >
            Ver no mapa →
          </a>
        </div>
      </dl>
    </MDXLayout>
  );
}
