import { describe, it, expect, vi } from "vitest";

vi.mock("@features/site-publico/lib/data", () => ({
  getInscricoesAtivas: vi.fn().mockResolvedValue([{ slug: "retiro-2026" }]),
}));

import sitemap from "@/app/sitemap";

describe("sitemap", () => {
  it("não lista as páginas que redirecionam para a nota e mantém as demais", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    for (const path of ["/trajetoria", "/quem-somos", "/agenda", "/visite", "/inscricoes"]) {
      expect(urls.some((u) => u.endsWith(path))).toBe(false);
    }
    for (const path of ["/acervo", "/privacidade"]) {
      expect(urls.some((u) => u.endsWith(path))).toBe(true);
    }
    expect(urls.some((u) => u.endsWith("/inscricoes/retiro-2026"))).toBe(true);
  });
});
