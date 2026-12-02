# CLAUDE.md — IPC (Igreja Presbiteriana - Church Management System)

Regras e contexto para o projeto. Rules em `.claude/rules/` sao carregadas automaticamente.

## Stack

- **Frontend**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4
- **UI**: shadcn/ui (New York) + Sonner (obrigatorio, sem HTML cru)
- **Backend**: Convex (real-time serverless)
- **Auth**: Convex Auth (provider Password, login por telefone+senha; bypass em dev via `NEXT_PUBLIC_AUTH_BYPASS_MODE`)
- **State**: nuqs (URL) → React Hook Form (forms) → useState (local)
- **Forms**: React Hook Form + Zod 4
- **Tables**: TanStack Table v8
- **Testes**: Vitest
- **Arquivos**: Backblaze B2 via presigned URL (upload direto do browser)
- **Deploy**: Vercel (web) + Convex Cloud (backend)

## Path Aliases

```
@/*          # root
@features/*  # features/
@shared/*    # shared/
@convex/*    # convex/
```

## Estrutura

```
app/
  (auth)/         # Rotas publicas (signin, convite)
  (ready)/        # Rotas autenticadas com sidebar
features/         # Modulos de dominio (membros/, gravacoes/)
shared/           # Componentes, providers, hooks, utils
convex/           # Backend (schema, queries, mutations, auth)
types/            # TypeScript types
```

## Decisoes Arquiteturais

- **Entidades**: Tabela polimorfica base (PF/PJ com papeis). Membros e extensao com auth + RBAC
- **Criacao atomica**: Entidade + Membro criados na mesma mutation
- **RBAC**: 3 roles iniciais (admin, secretaria, membro). Permissoes explicitas por papel, com uma heranca: **todo mundo tem sempre tudo o que o papel membro tem** (inclusive com permissoes personalizadas; admin ja tem `*`). Papel novo herda sem configuracao; papel para quem nao e membro (ex.: `ouvinte`, planejado) precisa entrar como excecao em `inheritsFromMembro`. Todo ponto que resolve permissao aplica `withMembroInheritance` (`convex/_shared/requirePermission.ts`) ou `mergeMembroInheritance` (`convex/preferencias/rbacHelpers.ts`)
- **Bypass de login (dev)**: controlado pela env var `NEXT_PUBLIC_AUTH_BYPASS_MODE` em `signin/page.tsx` — login direto sem verificacao. Nunca habilitar em producao
- **Audit**: Campos CPF/RG mascarados nos logs (ex: ***.456.789-**)
- **Self-service**: Ownership check no backend (membro.userId === ctx.auth.userId)
- **Status check**: Membros TRANSFERIDO/DESLIGADO/INATIVO bloqueados no login
- **Upload de arquivos**: Sempre usar o modulo `shared/files/` (componente `FileUpload` + hook `useFileUpload`). Upload via presigned URL direto para B2 — nunca via base64/Convex action (limite de 10MB). Backend em `convex/files/`

## Pipeline de Audio (Gravacoes)

```
Selecao → Compressao (FFmpeg.wasm) → Validacao pos-compressao → Upload (B2) → Publicacao
```

1. **Selecao**: `FileUpload` com `accept="audio/*"` no `GravacaoForm`
2. **Sem limite de tamanho na entrada**: audio aceita qualquer tamanho (WAV de 600MB ok). Limite so se aplica apos compressao. Para outros tipos de arquivo (fotos, PDFs), o limite (maxSizeMB) vale antes do upload.
3. **Compressao client-side** (`useAudioCompressor`):
   - FFmpeg.wasm single-threaded (core do jsDelivr CDN)
   - Converte qualquer audio para **64kbps mono MP3** (`-vn -ac 1 -ab 64k -acodec libmp3lame`)
   - Pula compressao se ja for MP3 < 5MB
   - UI: "Comprimindo audio... X%" + toast com reducao de tamanho
4. **Validacao pos-compressao**: Rejeita se comprimido ainda > maxSizeMB (100MB no GravacaoForm)
5. **Upload**: Presigned URL (S3 SDK → B2), chave `gravacoes-audio/{entityId}_{timestamp}.mp3`
6. **CDN**: URL publica via `https://cdn.yhc.com.br/` (Cloudflare + B2 Bandwidth Alliance)
7. **Cadastro manual** (sem IA; nenhum audio ou texto vai para servico externo de IA):
   - `/gravacoes/nova` e `/gravacoes/lote` criam por `gravacoes.mutations.create`, que ja grava a gravacao PUBLICADA (exige `gravacoes:create` e `gravacoes:update` e so aceita `audioUrl` da pasta `gravacoes-audio/`)
   - Titulo, pregador e passagem sao digitados; o trecho do sermao (`inicioSermao`/`fimSermao`) e opcional, marcado na aba Trechos da edicao
   - `/subir-audio` (voluntarios, sem login, com token) cria ja PUBLICADO por `gravacoes.publicUpload.create`, com passagem biblica (sermao) ou titulo e a data do culto informados pelo voluntario
   - Campos `ia*`, `youtubeUrl` e `inicioAvisos`/`fimAvisos` seguem no schema e nos documentos antigos, sem leitura nem escrita pelo sistema
8. **Playback**: Media Fragment URI (`#t=inicio,fim`) restringe seek ao trecho do sermao; sem trecho marcado, toca o audio inteiro

### Arquivos-chave

- `shared/files/hooks/useAudioCompressor.ts` — FFmpeg.wasm hook
- `shared/files/components/FileUpload.tsx` — componente de upload com compressao integrada
- `shared/files/components/SecureAudioPlayer.tsx` — player com restricao de trecho via Media Fragment
- `convex/gravacoes/mutations.ts` — criacao (ja publica), edicao, publicacao e exclusao
- `convex/files/helpers.ts` — S3/B2 helpers, CDN URL, presigned upload

## Comandos

```bash
npm run dev              # Frontend + Convex
npm run dev:frontend     # Apenas Next.js
npm run dev:backend      # Apenas Convex
npm run build            # Build de producao
npm run lint             # ESLint
npm test                 # Vitest
```

## Convencoes

- Commits concisos em portugues
- Zod 4: usar `import { z } from "zod/v4"`
- shadcn/ui obrigatorio para todos os componentes de UI
- Feature-based organization, nao table-based
- Convex mutations para writes, queries para reads

## Convex — regras de eficiencia (bandwidth)

Convex cobra bandwidth pelos BYTES de documentos lidos/escritos, nao pelo
que a funcao usa depois. Documento tocado = documento pago, inteiro.

### Leitura
- NUNCA usar `.filter()` para reduzir resultado. `.filter()` roda em memoria
  DEPOIS de ler tudo — nao economiza bandwidth. Use `.withIndex()`.
- Todo acesso recorrente a uma tabela deve passar por um indice definido no
  schema. Se for filtrar/ordenar por um campo, crie `.index("by_x", ["x"])`.
- Proibido `.collect()` sem range de indice em tabela que cresce. Para listas:
  `.withIndex(...).order(...).take(n)` ou `.paginate()`. Nunca
  `collect()` + `.slice()` / `.sort()` em memoria.
- Buscou 1 registro? Use `.unique()` ou `.first()`, nao `.collect()[0]`.

### Reatividade
- Queries re-executam (e re-leem) a cada mudanca em documento que tocaram.
  Evite queries de leitura ampla em tabelas com escrita frequente.
- Nao fazer `collect()` "defensivo" de tabela inteira em query reativa.

### Modelagem
- Nao armazenar blobs/base64/payloads grandes em documentos lidos com
  frequencia. Usar `ctx.storage` e guardar so o `storageId`.
- Documento lido em loop/lista deve ser enxuto. Campos pesados ficam em
  tabela separada, carregada sob demanda.
- Denormalizar um contador/campo computado e preferivel a ler N documentos
  para calcular o mesmo valor em toda query.

### Antes de finalizar
- Toda nova query: confirmar que existe indice cobrindo o filtro/ordenacao.
- Se aparecer `.filter()` numa query de banco, parar e justificar ou trocar
  por indice.

## DevContext

Ao criar ou modificar uma pagina, **sempre** atualizar o `CONTEXT_MAP` em `shared/components/layout/DevContext.tsx`:
- Nova pagina → adicionar entrada com nome, pagina, arquivos, queries, mutations, componentes, notas
- Pagina modificada (novos queries/mutations/componentes) → atualizar a entrada existente
- Rota dinamica → adicionar pattern no `resolveRoute()`
- O DevContext so e visivel para admins (double-click no canto inferior direito)
