import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Igreja Presbiteriana do Caminho",
  description: "Nota de esclarecimento da Igreja Presbiteriana do Caminho.",
};

// Estilos com as variáveis da landing.css (escopo .site-v2), como o resto do
// site público. Margens inline porque `.site-v2 h1/p/img` zeram as margens.
// Logo, título e botão centralizados; o texto é um bloco justificado (com
// hifenização pt-BR) para ter as duas margens retas sob o eixo central.
export default function NotaEsclarecimentoPage() {
  return (
    <div
      style={{
        width: "100%",
        maxWidth: 560,
        margin: "0 auto",
        padding: "var(--space-16) var(--space-6)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png"
        alt="Igreja Presbiteriana do Caminho"
        style={{ height: 56, width: "auto", marginBottom: "var(--space-10)" }}
      />

      <h1 style={{ fontSize: "clamp(1.625rem, 4vw, 2rem)", lineHeight: 1.2, marginBottom: "var(--space-6)" }}>
        Nota de esclarecimento
      </h1>

      <p
        style={{
          fontSize: "1.0625rem",
          lineHeight: 1.7,
          marginBottom: "var(--space-10)",
          textAlign: "justify",
          hyphens: "auto",
          textWrap: "wrap",
        }}
      >
        O conteúdo anterior deste site não representa com acurácia os valores da Igreja
        Presbiteriana do Caminho. Uma falha nos processos ocasionou a publicação de uma versão
        teste inválida. Este espaço ainda está em construção e, em breve, teremos as informações
        corretas. A seção de membros segue funcionando normalmente. Pedimos desculpas pelo
        transtorno e agradecemos pela compreensão.
      </p>

      <Link href="/dashboard" className="btn btn-outline" style={{ minHeight: 44 }}>
        Área de membros&nbsp;→
      </Link>
    </div>
  );
}
