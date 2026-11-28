import type { Metadata } from "next";
import Link from "next/link";
import SiteLayout from "./(public)/(site)/layout";

export const metadata: Metadata = {
  title: "Página não encontrada — IPC",
};

// 404 global: endereço inexistente cai aqui, com o cabeçalho e o rodapé do site público.
export default function NotFound() {
  return (
    <SiteLayout>
      <div className="site-v2">
        <section className="hub-section">
          <div className="wrap">
            <div className="page-intro" style={{ padding: 0 }}>
              <p className="eyebrow">Erro 404</p>
              <h1>Página não encontrada</h1>
              <p className="sub">O endereço pode ter mudado ou a página não existe mais.</p>
            </div>
            <div className="cta-row">
              <Link href="/" className="btn btn-primary">
                Ir para a página inicial →
              </Link>
            </div>
          </div>
        </section>
      </div>
    </SiteLayout>
  );
}
