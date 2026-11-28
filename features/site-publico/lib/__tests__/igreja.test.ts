import { describe, it, expect } from "vitest";
import { IGREJA_DEFAULTS, SITE_DESCRICAO, resolverTextosHero } from "../igreja";

describe("resolverTextosHero", () => {
  it("sem textos: nome da igreja, sem subtítulo e título padrão", () => {
    expect(resolverTextosHero({})).toEqual({
      titulo: IGREJA_DEFAULTS.nome,
      sub: "",
      tituloPadrao: true,
    });
  });

  it("caso de produção depois da limpeza (título vazio, subtítulo com um espaço)", () => {
    expect(resolverTextosHero({ heroTitulo: "", heroSub: " " })).toEqual({
      titulo: IGREJA_DEFAULTS.nome,
      sub: "",
      tituloPadrao: true,
    });
  });

  it("título só com espaços cai no nome da igreja", () => {
    expect(resolverTextosHero({ heroTitulo: "   " }).titulo).toBe(IGREJA_DEFAULTS.nome);
  });

  it("título e subtítulo escritos por uma pessoa", () => {
    expect(resolverTextosHero({ heroTitulo: "Título escrito", heroSub: "Sub" })).toEqual({
      titulo: "Título escrito",
      sub: "Sub",
      tituloPadrao: false,
    });
  });

  it("valor não-string (null) não lança erro e vale como ausente", () => {
    const r = resolverTextosHero({ heroTitulo: null, heroSub: 42 });
    expect(r).toEqual({ titulo: IGREJA_DEFAULTS.nome, sub: "", tituloPadrao: true });
  });

  it("apara espaços do título", () => {
    expect(resolverTextosHero({ heroTitulo: "  Título  " }).titulo).toBe("Título");
  });

  it("título escrito com subtítulo em branco devolve só o título", () => {
    expect(resolverTextosHero({ heroTitulo: "Título", heroSub: "   " })).toEqual({
      titulo: "Título",
      sub: "",
      tituloPadrao: false,
    });
  });
});

describe("SITE_DESCRICAO", () => {
  it("traz nome, horário e endereço, sem prosa", () => {
    expect(SITE_DESCRICAO).toContain(IGREJA_DEFAULTS.nome);
    expect(SITE_DESCRICAO).toContain("10h");
    expect(SITE_DESCRICAO).toContain("Rua Pedra Azul, 674A");
    expect(SITE_DESCRICAO).toContain("Vila Mariana");
    expect(SITE_DESCRICAO).not.toMatch(/comunidade|discipulado|missão/i);
  });
});
