import { describe, it, expect } from "vitest";
import {
  INITIAL_ROLE_PERMISSIONS,
  VOLUNTEER_PERMISSION_SETS,
  inheritsFromMembro,
  mergeMembroInheritance,
  resolvePermissions,
  hasPermission,
  togglePermission,
} from "../rbacHelpers";
import { ALL_PERMISSIONS } from "../rbac";

describe("INITIAL_ROLE_PERMISSIONS", () => {
  it("admin tem wildcard *", () => {
    expect(INITIAL_ROLE_PERMISSIONS.admin).toEqual(["*"]);
  });

  it("secretaria tem permissoes de CRUD sem delete de membros", () => {
    const perms = INITIAL_ROLE_PERMISSIONS.secretaria;
    expect(perms).toContain("membros:read");
    expect(perms).toContain("membros:create");
    expect(perms).toContain("membros:update");
    expect(perms).not.toContain("membros:delete");
    expect(perms).not.toContain("gravacoes:process_ai");
    expect(perms).toContain("audit:read");
  });

  it("membro tem self_service, gravacoes:read e pedidos de oracao", () => {
    const perms = INITIAL_ROLE_PERMISSIONS.membro;
    expect(perms).toContain("membros:self_service");
    expect(perms).toContain("gravacoes:read"); // ouvir pregacoes/estudos
    expect(perms).toContain("pedidos_oracao:create");
    expect(perms).toContain("pedidos_oracao:read");
    // Calendario ficou visivel a todos (commit 6f91b98)
    expect(perms).toContain("calendario:read");
    // Diretorio/Pessoas e espacos seguem restritos para o membro
    expect(perms).not.toContain("diretorio:read");
    expect(perms).not.toContain("escalas:read");
    expect(perms).not.toContain("louvor:read");
    expect(perms).not.toContain("biblioteca:read");
    expect(perms).not.toContain("salas:read");
  });
});

describe("resolvePermissions", () => {
  it("prioriza permissoes do membro quando existem", () => {
    const result = resolvePermissions(
      ["custom:perm1", "custom:perm2"],
      ["role:perm1"],
      "membro"
    );
    expect(result).toEqual(["custom:perm1", "custom:perm2"]);
  });

  it("ignora permissoes do membro quando array vazio", () => {
    const result = resolvePermissions([], ["role:perm1"], "membro");
    expect(result).toEqual(["role:perm1"]);
  });

  it("ignora permissoes do membro quando undefined", () => {
    const result = resolvePermissions(undefined, ["role:perm1"], "membro");
    expect(result).toEqual(["role:perm1"]);
  });

  it("usa defaults iniciais quando nao tem DB nem membro", () => {
    const result = resolvePermissions(undefined, undefined, "membro");
    expect(result).toEqual(INITIAL_ROLE_PERMISSIONS.membro);
  });

  it("retorna array vazio para role desconhecida sem DB", () => {
    const result = resolvePermissions(undefined, undefined, "inexistente");
    expect(result).toEqual([]);
  });

  it("usa permissoes do DB quando membro nao tem customizacao", () => {
    const customRolePerms = ["gravacoes:read", "gravacoes:create"];
    const result = resolvePermissions(undefined, customRolePerms, "membro");
    expect(result).toEqual(customRolePerms);
  });
});

describe("hasPermission", () => {
  it("wildcard * concede qualquer permissao", () => {
    expect(hasPermission(["*"], "membros:read")).toBe(true);
    expect(hasPermission(["*"], "qualquer:coisa")).toBe(true);
  });

  it("verifica permissao especifica", () => {
    expect(hasPermission(["membros:read", "diretorio:read"], "membros:read")).toBe(true);
    expect(hasPermission(["membros:read", "diretorio:read"], "membros:delete")).toBe(false);
  });

  it("array vazio nao concede nada", () => {
    expect(hasPermission([], "membros:read")).toBe(false);
  });
});

describe("togglePermission", () => {
  it("adiciona permissao quando grant=true", () => {
    const result = togglePermission(["a", "b"], "c", true);
    expect(result).toEqual(["a", "b", "c"]);
  });

  it("nao duplica permissao ja existente", () => {
    const result = togglePermission(["a", "b"], "b", true);
    expect(result).toEqual(["a", "b"]);
  });

  it("remove permissao quando grant=false", () => {
    const result = togglePermission(["a", "b", "c"], "b", false);
    expect(result).toEqual(["a", "c"]);
  });

  it("nao altera array quando removendo permissao inexistente", () => {
    const result = togglePermission(["a", "b"], "c", false);
    expect(result).toEqual(["a", "b"]);
  });

  it("nao muta o array original", () => {
    const original = ["a", "b"];
    togglePermission(original, "c", true);
    expect(original).toEqual(["a", "b"]);
  });
});

describe("herança do papel membro por todo papel", () => {
  it("U1: constante do obreiro contém gravacoes:read", () => {
    expect(INITIAL_ROLE_PERMISSIONS.obreiro).toContain("gravacoes:read");
  });

  it("U2: inheritsFromMembro vale para todo papel menos admin; membro só com snapshot", () => {
    for (const role of [
      "obreiro",
      "presbitero",
      "pastor",
      "secretaria",
      "secretario_executivo",
      "comunicacao",
      "papel_inexistente",
    ]) {
      expect(inheritsFromMembro(role, false)).toBe(true);
      expect(inheritsFromMembro(role, true)).toBe(true);
    }
    expect(inheritsFromMembro("membro", false)).toBe(false);
    expect(inheritsFromMembro("admin", false)).toBe(false);
    expect(inheritsFromMembro("membro", true)).toBe(true);
    expect(inheritsFromMembro("admin", true)).toBe(false);
  });

  it("U3: une sem duplicata, base primeiro", () => {
    expect(
      mergeMembroInheritance(
        "obreiro",
        ["membros:read"],
        ["gravacoes:read", "membros:read"],
        false
      )
    ).toEqual(["membros:read", "gravacoes:read"]);
  });

  it("U4: sem linha do membro cai na constante do membro", () => {
    const result = mergeMembroInheritance("obreiro", ["membros:read"], undefined, false);
    expect(new Set(result)).toEqual(
      new Set(["membros:read", ...INITIAL_ROLE_PERMISSIONS.membro])
    );
  });

  it("U5: linha do membro vazia vale como vazia", () => {
    expect(mergeMembroInheritance("obreiro", ["membros:read"], [], false)).toEqual([
      "membros:read",
    ]);
  });

  it("U6: presbitero e secretario_executivo herdam; admin devolve a própria base", () => {
    for (const role of ["presbitero", "secretario_executivo"]) {
      expect(
        mergeMembroInheritance(role, ["membros:read"], ["gravacoes:read"], false)
      ).toEqual(["membros:read", "gravacoes:read"]);
    }
    for (const hasSnapshot of [false, true]) {
      const base = ["membros:read"];
      expect(mergeMembroInheritance("admin", base, ["gravacoes:read"], hasSnapshot)).toBe(
        base
      );
    }
  });

  it("U7: base com * devolve a própria base", () => {
    const base = ["*"];
    expect(mergeMembroInheritance("obreiro", base, ["gravacoes:read"], false)).toBe(base);
  });

  it("U8: não muta os arrays de entrada", () => {
    const base = ["membros:read"];
    const membro = ["gravacoes:read"];
    mergeMembroInheritance("obreiro", base, membro, false);
    expect(base).toEqual(["membros:read"]);
    expect(membro).toEqual(["gravacoes:read"]);
  });

  it("U9: membro só une quando tem snapshot", () => {
    const base = ["membros:self_service"];
    expect(mergeMembroInheritance("membro", base, ["louvor:read"], false)).toBe(base);
    expect(mergeMembroInheritance("membro", base, ["louvor:read"], true)).toEqual([
      "membros:self_service",
      "louvor:read",
    ]);
  });
});

describe("permissao gravacoes:process_ai removida", () => {
  it("nao existe em ALL_PERMISSIONS, nos papeis iniciais nem nos conjuntos de voluntario", () => {
    expect(ALL_PERMISSIONS).not.toContain("gravacoes:process_ai");
    for (const [papel, perms] of Object.entries(INITIAL_ROLE_PERMISSIONS)) {
      expect(perms, `papel ${papel}`).not.toContain("gravacoes:process_ai");
    }
    for (const [chave, conjunto] of Object.entries(VOLUNTEER_PERMISSION_SETS)) {
      expect(conjunto.permissions, `conjunto ${chave}`).not.toContain("gravacoes:process_ai");
    }
  });

  it("papeis que criavam com IA seguem com create e update", () => {
    for (const papel of ["pastor", "secretaria"]) {
      expect(INITIAL_ROLE_PERMISSIONS[papel]).toEqual(
        expect.arrayContaining(["gravacoes:create", "gravacoes:update"])
      );
    }
    expect(VOLUNTEER_PERMISSION_SETS.voluntario_multimidia.permissions).toEqual(
      expect.arrayContaining(["gravacoes:create", "gravacoes:update"])
    );
  });
});
