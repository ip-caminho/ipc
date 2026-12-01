import type { NextConfig } from "next";
import createMDX from "@next/mdx";

const nextConfig: NextConfig = {
  // inclui mdx para permitir conteudo estatico (site publico)
  pageExtensions: ["ts", "tsx", "js", "jsx", "mdx"],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.yhc.com.br",
      },
    ],
  },
  async redirects() {
    // Rotas antigas de "acampamento" -> "retiro" (feature renomeada).
    // Preserva links ja enviados (ex.: /acampamento/retiro27).
    return [
      { source: "/acampamento/:slug", destination: "/retiro/:slug", permanent: true },
      { source: "/admin/acampamento", destination: "/admin/retiro", permanent: true },
      { source: "/admin/acampamento/:path*", destination: "/admin/retiro/:path*", permanent: true },
      // Rota antiga da pagina de membros -> /membros (nome coerente com o menu).
      { source: "/secretario-executivo", destination: "/membros", permanent: true },
      { source: "/secretario-executivo/:path*", destination: "/membros/:path*", permanent: true },
      // Site em construção: as páginas institucionais (e os links antigos de
      // /quem-somos e /trajetoria) levam à nota de esclarecimento da home.
      // Temporário (307) para não ficar em cache quando o site voltar.
      { source: "/agenda", destination: "/", permanent: false },
      { source: "/visite", destination: "/", permanent: false },
      { source: "/inscricoes", destination: "/", permanent: false },
      { source: "/quem-somos", destination: "/", permanent: false },
      { source: "/trajetoria", destination: "/", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-cache, must-revalidate',
          },
        ],
      },
      {
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },
  experimental: {
    optimizeCss: false,
    viewTransition: true,
  },
};

// Sem plugins remark/rehype: mantem compatibilidade com Turbopack (Next 16),
// que exige plugins referenciados por string, nao funcao.
const withMDX = createMDX({});

export default withMDX(nextConfig);
