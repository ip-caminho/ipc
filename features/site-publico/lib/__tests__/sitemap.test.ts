import { describe, it, expect, vi } from "vitest";

vi.mock("@features/site-publico/lib/data", () => ({
  getInscricoesAtivas: vi.fn().mockResolvedValue([{ slug: "retiro-2026" }]),
}));

import sitemap from "@/app/sitemap";

describe("sitemap", () => {
  it("não lista /trajetoria (rota removida) e mantém as demais", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/trajetoria"))).toBe(false);
    for (const path of ["/agenda", "/visite", "/inscricoes", "/privacidade"]) {
      expect(urls.some((u) => u.endsWith(path))).toBe(true);
    }
    expect(urls.some((u) => u.endsWith("/inscricoes/retiro-2026"))).toBe(true);
  });
});
