import { describe, it, expect } from "vitest";
import { churchJsonLd, IGREJA_SEO } from "../seo";

describe("churchJsonLd", () => {
  it("não tem description e mantém nome e endereço", () => {
    const ld = churchJsonLd();
    expect(ld).not.toHaveProperty("description");
    expect(ld.name).toBe(IGREJA_SEO.nome);
    expect(ld.address.streetAddress).toBe(IGREJA_SEO.endereco.rua);
    expect(ld.address.addressLocality).toBe("São Paulo");
  });

  it("mantém e-mail, redes e horário", () => {
    const ld = churchJsonLd();
    expect(ld.email).toBe(IGREJA_SEO.email);
    expect(ld.sameAs).toEqual([IGREJA_SEO.instagram, IGREJA_SEO.facebook]);
    expect(ld.openingHoursSpecification).toHaveLength(1);
  });
});
