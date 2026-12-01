import { spectral, sourceSans } from "@features/site-publico/lib/fonts";
import "../landing.css";

// Home enquanto o site está em construção: só a nota de esclarecimento, sem o
// header e o rodapé do site (que ficam nas rotas funcionais em (site)).
export default function NotaLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${spectral.variable} ${sourceSans.variable} site-v2`}
      style={{ minHeight: "100dvh", display: "flex", alignItems: "center" }}
    >
      <main id="conteudo" style={{ width: "100%" }}>
        {children}
      </main>
    </div>
  );
}
