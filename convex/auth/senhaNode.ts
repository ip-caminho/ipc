"use node";

import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { v } from "convex/values";
import { internalAction } from "../_generated/server";

// Scrypt nativo do Node, no mesmo formato da biblioteca (lucia):
// `${salt}:${hex(key)}`, salt = 16 bytes aleatórios em hex usado como string
// (utf8), senha normalizada NFKC, N=16384, r=16, p=1, 64 bytes.
// O Scrypt em JS puro leva ~15 s no runtime V8 do Convex; o nativo, ~0,1 s.
const OPCOES = { N: 16384, r: 16, p: 1, maxmem: 128 * 1024 * 1024 };
const TAMANHO_CHAVE = 64;

function derivarChave(senha: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(senha.normalize("NFKC"), salt, TAMANHO_CHAVE, OPCOES, (erro, chave) =>
      erro ? reject(erro) : resolve(chave),
    );
  });
}

export const hashSenhaNode = internalAction({
  args: { senha: v.string() },
  handler: async (_ctx, { senha }): Promise<string> => {
    const salt = randomBytes(16).toString("hex");
    const chave = await derivarChave(senha, salt);
    return `${salt}:${chave.toString("hex")}`;
  },
});

export const verificarSenhaNode = internalAction({
  args: { senha: v.string(), hash: v.string() },
  handler: async (_ctx, { senha, hash }): Promise<boolean> => {
    const partes = hash.split(":");
    if (partes.length !== 2) return false;
    const [salt, chaveHex] = partes;
    if (!salt || !/^[0-9a-f]{128}$/i.test(chaveHex)) return false;
    const esperada = Buffer.from(chaveHex, "hex");
    const obtida = await derivarChave(senha, salt);
    return timingSafeEqual(obtida, esperada);
  },
});
