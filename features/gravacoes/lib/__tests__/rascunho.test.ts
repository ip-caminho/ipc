import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  dataISOValida,
  hojeLocalISO,
  hojeSaoPauloISO,
  tituloDoArquivo,
  tituloProvisorio,
} from "../rascunho";

describe("tituloProvisorio", () => {
  it("usa o rotulo do tipo e a data em dd/MM/yyyy", () => {
    expect(tituloProvisorio("SERMAO", "2026-11-29")).toBe("Sermão — 29/11/2026");
    expect(tituloProvisorio("ESTUDO_BIBLICO", "2026-01-05")).toBe(
      "Estudo Bíblico — 05/01/2026"
    );
    expect(tituloProvisorio("PALESTRA", "2026-03-01")).toBe("Palestra — 01/03/2026");
    expect(tituloProvisorio("OUTRO", "2026-03-01")).toBe("Outro — 01/03/2026");
  });

  it("sem data valida, fica so o rotulo do tipo", () => {
    expect(tituloProvisorio("SERMAO", "")).toBe("Sermão");
    expect(tituloProvisorio("PALESTRA", "2026-13-01")).toBe("Palestra");
  });
});

describe("tituloDoArquivo", () => {
  it("tira a extensao e o prefixo de data nos tres formatos", () => {
    expect(tituloDoArquivo("2025 03 30 sermao do filho prodigo.mp3", "SERMAO", "2025-03-30")).toBe(
      "sermao do filho prodigo"
    );
    expect(tituloDoArquivo("2025-03-30 sermao.m4a", "SERMAO", "2025-03-30")).toBe("sermao");
    expect(tituloDoArquivo("20250330_Culto de Pascoa.wav", "SERMAO", "2025-03-30")).toBe(
      "Culto de Pascoa"
    );
  });

  it("mantem o nome quando nao ha prefixo de data", () => {
    expect(tituloDoArquivo("Romanos 8.mp3", "SERMAO", "2026-11-29")).toBe("Romanos 8");
  });

  it("nome so com data ou so com extensao cai no titulo provisorio", () => {
    expect(tituloDoArquivo("2025 03 30.mp3", "SERMAO", "2025-03-30")).toBe(
      "Sermão — 30/03/2025"
    );
    expect(tituloDoArquivo("20250330.mp3", "PALESTRA", "2025-03-30")).toBe(
      "Palestra — 30/03/2025"
    );
    expect(tituloDoArquivo(".mp3", "OUTRO", "2026-11-29")).toBe("Outro — 29/11/2026");
    expect(tituloDoArquivo("   ", "SERMAO", "2026-11-29")).toBe("Sermão — 29/11/2026");
  });

  it("limita nome muito longo", () => {
    const longo = `${"a".repeat(300)}.mp3`;
    const titulo = tituloDoArquivo(longo, "SERMAO", "2026-11-29");
    expect(titulo.length).toBeLessThanOrEqual(120);
    expect(titulo.startsWith("aaaa")).toBe(true);
  });
});

describe("dataISOValida", () => {
  it("recusa mes e dia que nao existem", () => {
    expect(dataISOValida("2025-13-45")).toBe(false);
    expect(dataISOValida("1234-56-78")).toBe(false);
    expect(dataISOValida("2025-02-30")).toBe(false);
    expect(dataISOValida("2025-3-30")).toBe(false);
    expect(dataISOValida("")).toBe(false);
  });

  it("aceita data real, inclusive 29 de fevereiro de ano bissexto", () => {
    expect(dataISOValida("2026-11-29")).toBe(true);
    expect(dataISOValida("2024-02-29")).toBe(true);
    expect(dataISOValida("2025-02-29")).toBe(false);
  });
});

describe("hojeLocalISO", () => {
  const tzOriginal = process.env.TZ;

  beforeAll(() => {
    process.env.TZ = "America/Sao_Paulo";
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(() => {
    if (tzOriginal === undefined) delete process.env.TZ;
    else process.env.TZ = tzOriginal;
  });

  it("devolve a data local as 22h de Sao Paulo (nao o dia seguinte em UTC)", () => {
    // 22h em Sao Paulo (UTC-3) de 29/11/2026 = 01h UTC de 30/11/2026
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T01:00:00Z"));
    expect(hojeLocalISO()).toBe("2026-11-29");
  });

  it("aceita a data informada", () => {
    expect(hojeLocalISO(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("hojeSaoPauloISO", () => {
  it("usa o dia de Sao Paulo, nao o de UTC: 22h de 06/12 em SP ja e 07/12 em UTC", () => {
    expect(hojeSaoPauloISO(new Date("2026-12-07T01:00:00Z"))).toBe("2026-12-06");
  });

  it("vira o dia a meia-noite de Sao Paulo (03h UTC)", () => {
    expect(hojeSaoPauloISO(new Date("2026-12-07T02:59:59Z"))).toBe("2026-12-06");
    expect(hojeSaoPauloISO(new Date("2026-12-07T03:00:00Z"))).toBe("2026-12-07");
  });
});
