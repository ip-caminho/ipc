# Sem IA externa (issue #388)

## Escopo

O sistema deixa de enviar qualquer dado para Deepgram, Google Gemini, Groq e Anthropic. Nova gravação e envio em lote viram cadastro manual que já publica; somem o botão e a permissão "Processar com IA", a importação do YouTube, a leitura de capa por foto na biblioteca, a aba de resultado da IA e o recurso de avisos do culto (aba Avisos da gravação, painel dos membros, contador de não lidos, curadoria no admin do site).

Fora do escopo: mudança de schema, exclusão de dados já guardados, `/subir-audio`, busca de livro por título/ISBN (Google Books), limpeza de permissão no banco, o módulo `/avisos` (pauta interna, `features/avisos/`), visibilidade de rascunho.

Base conferida: `origin/main` 223985a. Linhas citadas são desse commit.

## Decisões

Respostas do André (01/12/2026) e o que decorre delas:

1. **Player depende só de haver áudio.** `app/(ready)/gravacoes/[id]/page.tsx:107` vira `hasAudio = !!gravacao.audioUrl` e some "Áudio em preparação" (`:172-176`). Gravações antigas publicadas com `iaStatus: "ERRO"` passam a tocar no detalhe (no link público e no quiosque já tocam hoje).
2. **Sem aba de análise.** Transcrição e análise guardadas ficam só no banco, sem tela. `getById` deixa de ler `gravacoesIA` e de devolver esses campos.
3. **Sem avisos do culto nas telas.** Nada de avisos digitados na gravação. Saem a aba Avisos e os campos de trecho dos avisos da edição, o card "Avisos" do painel dos membros com o contador de não lidos, e a seção Avisos de `/admin/site-publico`. Dados (`iaAvisos`, `inicioAvisos`/`fimAvisos`, tabela `avisosLeituras`) ficam no banco.
4. **Sem bloqueio por trecho.** Publicar sem trecho marcado é permitido; toca o áudio inteiro. O trecho continua opcional, marcado na aba Trechos.
5. **`nova` e `lote` publicam direto.** A gravação nasce PUBLICADO. Rascunho continua existindo só para `/subir-audio` (voluntários) e para quem despublicar à mão. Sem confirmação extra ao publicar.
6. **Regra de permissão para criar.** Hoje publicar é poder de `gravacoes:update` (`publish`, `convex/gravacoes/mutations.ts:73-75`) e `create` aceita `status: "PUBLICADO"` só com `gravacoes:create` (`:28-36`). Como criar passa a publicar, `gravacoes.mutations.create` exige **`gravacoes:create` e `gravacoes:update`**, grava sempre PUBLICADO (sai o argumento `status`) e valida o endereço do áudio como `/subir-audio` (prefixo `gravacoes-audio/`, `convex/gravacoes/publicUpload.ts:57-61`). `nova` e `lote` mostram "Sem permissão" a quem não tem as duas, antes de qualquer envio (o upload aceita `create` ou `update`, `convex/files/authz.ts:10`).
7. **Visibilidade de rascunho: sem mudança.**

Decisões de desenho:

8. `titulo` é obrigatório no schema. `nova` pede título (pré-preenchido com `"<rótulo do tipo> — dd/MM/yyyy"`, acompanhando a data enquanto a pessoa não editar), pregador e passagem (opcionais) no passo da data, antes do envio. `lote` usa o nome do arquivo sem extensão e sem o prefixo de data; se sobrar vazio, o formato de `nova`. Rótulos de `TIPO_GRAVACAO_OPTIONS` ("Sermão", "Estudo Bíblico", "Palestra", "Outro"); `/subir-audio` tem rótulos próprios (`publicUpload.ts:12-17`) e não muda.
9. Depois de criar, `nova` vai para `/gravacoes/<id>/admin` com `router.replace` e toast "Gravação publicada", para marcar o trecho se quiser.
10. `convex/gravacoes/ai.ts` é apagado inteiro: as seis funções só servem ao pipeline.
11. YouTube sai junto: `youtubeAction.ts` e `youtubei.js` só têm o pipeline como chamador. `scripts/download-youtube.sh` usa `yt-dlp` local e fica.
12. Datas: a data vinda do nome do arquivo é validada (mês/dia reais); inválida cai em hoje. "Hoje" e "último domingo" usam a data local, não `toISOString()` (depois das 21h de Brasília saía o dia seguinte).
13. Não existe `convex.json` nem `externalPackages`: nada a ajustar.

## Modelos Afetados

| Tabela | Tipo de Mudança |
|--------|-----------------|
| `gravacoes` | Sem mudança de schema. Gravação nova de `nova`/`lote` nasce PUBLICADO e sem `iaStatus`. Campos `ia*`, `youtubeUrl`, `inicioAvisos`/`fimAvisos` continuam no schema e nos documentos antigos, sem leitura nem escrita por tela |
| `gravacoesIA` | Fica no banco; nenhuma leitura ou escrita pelo app (só a migração `migrarIaParaTabela`) |
| `avisosLeituras` | Fica no schema e no banco; nenhuma leitura ou escrita (o arquivo `convex/gravacoes/avisosLeituras.ts` sai) |
| `calendarioEventos` | Nenhum evento novo com `origem: "aviso-ia"`. Os existentes ficam, despublicados do site salvo se uma pessoa publicou; seguem visíveis e editáveis no calendário interno |
| `rolePermissions`, `membros.permissions` | Sem migração. A string `gravacoes:process_ai` guardada vira resíduo inofensivo |
| `auditLogs` | Criação por `nova` e `lote` passa a gerar CREATE com usuário, membro e hora (hoje `createFromAudio` não audita). Cada campo editado depois gera FIELD_CHANGE (`mutations.ts:64`, `:83`) |

## Permissões

- Criar gravação (`nova`, `lote`): `gravacoes:create` **e** `gravacoes:update` (antes `gravacoes:process_ai`).
- Tela de edição: só `gravacoes:update` (antes `update` OU `process_ai`).
- `gravacoes:process_ai` deixa de existir no código (tipo, lista, rótulo, descrição, padrões de papel).
- Os três lugares que concediam `process_ai` no código também concedem `create` e `update`: `pastor` (`convex/preferencias/rbacHelpers.ts:26`), `secretaria` (`:111`), conjunto `voluntario_multimidia` (`:221`).
- Isso não garante produção: no backend a base do papel vem só da linha `rolePermissions` do banco (`convex/_shared/requirePermission.ts:47-53`). Linha de papel ou snapshot individual com `process_ai` e sem `create` **e** `update` perde `nova` e `lote`. Conferência obrigatória no pré-deploy.
- `site_publico:manage` continua existindo; só perde a seção Avisos do hub.

## Impacto em Shared

- [x] Toca arquivos sensíveis:
  - `convex/preferencias/rbac.ts`, `convex/preferencias/rbacHelpers.ts`, `types/auth.ts` (nenhuma outra feature pode mexer neles em paralelo)
  - `shared/components/layout/DevContext.tsx`
  - `package.json` / `package-lock.json`
  - `convex/_generated/*` (versionado; regenerar com `npx convex codegen`)
- [ ] Não toca `convex/schema.ts`, `FileUpload.tsx`, `useAudioCompressor.ts`, `convex/files/helpers.ts`, auth.
- Risco de regressão: gravações (criar, editar, ouvir), dashboard, `/admin/site-publico`, tela de permissões, biblioteca › novo livro.

## Dados antigos

- Transcrições, análises (`gravacoesIA`, campos legados), `iaFrases`, `iaAvisos`, trechos de avisos, `iaStatus`/`iaErro`/`iaProcessadoPor` (prod: 91 CONCLUIDO, 83 ERRO): ficam no banco, sem exclusão, sem migração e sem tela.
- Título, pregador, passagem e trecho do sermão já extraídos continuam aparecendo e editáveis.
- `avisosLeituras`: as leituras registradas ficam; nada mais lê nem grava. Excluir uma gravação já não apaga essas linhas hoje (`mutations.ts:88-137`) e continua assim.
- Eventos `aviso-ia`: ficam em `calendarioEventos`. `despublicarEventosAvisoIa` (`convex/gravacoes/migrations.ts:157`) continua existindo.
- Permissão guardada: `membros.permissions` e `rolePermissions.permissions` são `v.array(v.string())` (`convex/schema.ts:164`, `:425`), sem validação de nome; as telas listam a partir de `ALL_PERMISSIONS` e dos conjuntos de voluntário. A string antiga não quebra nem aparece.
- Link público `/g/[token]` (`convex/gravacoes/share.ts:83-97`), quiosque (`convex/gravacoes/queries.ts:309-320`, `:335-347`) e convidado devolvem só título, tipo, data, pregador, passagem, áudio e trecho; não mudam.

## Arquivos a Criar/Modificar

### Apagar

| Arquivo | Motivo |
|---------|--------|
| `convex/gravacoes/ai.ts`, `aiAction.ts`, `youtubeAction.ts` | Pipeline |
| `convex/_shared/llm/index.ts`, `gemini.ts`, `groq.ts`, `anthropic.ts`, `types.ts` | Cadeia de provedores |
| `convex/biblioteca/ocrAction.ts` | Leitura de capa por foto |
| `convex/gravacoes/avisosLeituras.ts` | `countNaoLidos` e `marcarComoLido` ficam sem chamador |
| `features/gravacoes/components/IaProcessarButton.tsx`, `IaProgressPanel.tsx`, `IaStatusBadge.tsx` | Botão, progresso e estado da IA |
| `features/gravacoes/components/IaResultadoDisplay.tsx` | Aba de resultado (decisão 2) |
| `features/gravacoes/components/AvisosWidget.tsx` | Painel de avisos do culto |
| `features/gravacoes/components/AvisosSection.tsx` | Avisos do culto; já sem chamador hoje (não confundir com `features/avisos/components/AvisosSection.tsx`, que fica) |
| `features/dashboard/components/TodaySection.tsx` | Só tinha o card "Avisos" |
| `features/site-publico/components/paineis/AvisosPanel.tsx`, `features/site-publico/components/AvisosCuradoria.tsx` | Curadoria |
| `app/(ready)/admin/site-publico/avisos/page.tsx` | Redirecionava para a seção que sai |
| `convex/gravacoes/__tests__/avisosDedup.test.ts` | Testa funções que saem |

### Criar

| Arquivo | Descrição |
|---------|-----------|
| `features/gravacoes/lib/rascunho.ts` | Funções puras: `tituloProvisorio(tipo, dataISO)`, `tituloDoArquivo(nomeArquivo, tipo, dataISO)`, `dataISOValida(s)`, `hojeLocalISO()`. As de título recebem a data já escolhida |
| `features/gravacoes/lib/__tests__/rascunho.test.ts` | Testes das quatro |

### Alterar — backend

| Arquivo | O que muda |
|---------|------------|
| `convex/gravacoes/mutations.ts` | `create` (`:9-41`): exige `gravacoes:create` e `gravacoes:update`; sai o argumento `status` e grava sempre PUBLICADO; valida o prefixo do `audioUrl` (decisão 6). Apaga `corrigirAvisosCulto` (`:139-166`) |
| `convex/gravacoes/queries.ts` | `getById` (`:182-243`): a checagem vira `checkPermission(ctx, "gravacoes:update")`; some a leitura de `gravacoesIA` (`:230-233`); ninguém recebe `iaTranscricao`, `iaResultado`, `iaFrases`, `iaAvisos`, `inicioAvisos`, `fimAvisos`, `iaStatus`, `iaErro`, `iaProcessadoEm`, `iaProcessadoPor`; `resumo` e `descricao` só para quem tem `gravacoes:update` (a aba Dados edita os dois). `semCamposPesados` (`:14-30`) tira também `iaAvisos`, `iaStatus` e `iaErro` das listas. Apaga `getLatestAvisos` (`:245-276`). `checkAnyPermission` (`convex/_shared/requirePermission.ts:118`) fica sem chamador; não remover neste PR |
| `convex/site/queries.ts` | Apaga `getGravacaoDoSite` (`:6-45`) e o import que sobrar (`Doc`, `:4`, se ninguém mais usar) |
| `convex/gravacoes/iaHelpers.ts` | Remove `semTextosSuspensos`, `preservarTextosSuspensos`, `normalizarTitulo`, `titulosSimilares`. Mantém `extrairFrases` (`convex/gravacoes/migrations.ts:113`) |
| `convex/preferencias/rbac.ts` | Remove `gravacoes:process_ai` de `ALL_PERMISSIONS` (`:26`), rótulo (`:94`) e descrição (`:214`) |
| `convex/preferencias/rbacHelpers.ts` | Remove `gravacoes:process_ai` de `pastor` (`:26`), `secretaria` (`:111`) e `voluntario_multimidia` (`:221`) |
| `types/auth.ts` | Remove `"gravacoes:process_ai"` (`:20`) |
| `convex/_generated/api.d.ts` | Regenerar; somem `gravacoes/ai`, `aiAction`, `youtubeAction`, `avisosLeituras`, `_shared/llm/*`, `biblioteca/ocrAction` |
| `package.json`, `package-lock.json` | `npm uninstall @deepgram/sdk @google/generative-ai groq-sdk @anthropic-ai/sdk youtubei.js` |
| `.env.example`, `README.md` | `.env.example:2` e `README.md:26`: tira "Deepgram, chaves de LLM" |

### Alterar — telas

| Arquivo | O que muda |
|---------|------------|
| `app/(ready)/gravacoes/nova/page.tsx` | "Sem permissão" sem `can("gravacoes:create")` e `can("gravacoes:update")`. Passo 2 (`:148-179`) ganha título (pré-preenchido, decisão 8), pregador e passagem, com os mesmos rótulos e exemplos da aba Dados da edição. `:46` usa `api.gravacoes.mutations.create` com `{ titulo, tipo, data, pregadorNome?, textoBase?, audioUrl }`; `tipo` sem `as any` (`:62`). Se `create` falhar depois do envio (`:68-71`), guarda o endereço e oferece "Tentar de novo" sem reenviar. Após criar: `router.replace("/gravacoes/<id>/admin")` e toast "Gravação publicada". Sai o passo "done" (`:218-262`) e o estado `gravacaoId`. `getLastSunday` (`:34-41`) com data local. Textos sem IA: `TIPO_DESCRIPTIONS` (`:27-32`), `:107`, `:204` ("Publicando gravação...", sem `Sparkles`); o passo de envio avisa "Ao terminar o envio, a gravação é publicada" |
| `app/(ready)/gravacoes/lote/page.tsx` | "Sem permissão" como em `nova`. `extractDateFromName` (`:38-52`) só aceita data que passe em `dataISOValida`; senão `hojeLocalISO()` (hoje "12345678 x.mp3" vira "1234-56-78", "2025 13 45" passa, e o detalhe quebra em `parseISO`, `[id]/page.tsx:105`). `:55` e `:113-117` usam `mutations.create` com `titulo: tituloDoArquivo(...)`; sem `as any`. Textos: `:161` acrescenta "cada arquivo é publicado ao terminar"; `:227` vira "Publicada — confira título e trecho"; `:279` vira "Enviar e publicar N arquivo(s)". Celular: textos de 10px da linha (`:218`, `:224`, `:227`, `:267`) viram `text-xs` e o "Ver" (`:267`) fica com `h-11` no mobile |
| `app/(ready)/gravacoes/[id]/admin/page.tsx` | Saem imports e usos de `IaProcessarButton`, `IaStatusBadge`, `IaProgressPanel`, `IaResultadoDisplay` (`:33-36`, `:425-433`, `:476`, `:482-488`, `:512-519`). `isManager` (`:385`) vira `can("gravacoes:update")`. Saem as abas "Avisos" e "Resultado IA" (`:524-525`, `:536-562`) e o componente `AvisosEditor` com a interface `Aviso` (`:186-291`); imports que sobrarem (`Megaphone`, `Sparkles`, `Plus`, `Textarea` se sem uso). `SegmentEditor` deixa de receber `inicioAvisos`/`fimAvisos` (`:571-572`). Ficam Dados, Trechos e Áudio |
| `features/gravacoes/components/SegmentEditor.tsx` | Saem props, estado, faixa colorida, legenda e campos de avisos (`:94-95`, `:147-148`, `:160-161`, `:170-176`, `:342`, `:448-530`) e as chaves `inicioAvisos`/`fimAvisos` do salvar (`:249-250`). O trecho do sermão não muda |
| `app/(ready)/gravacoes/[id]/page.tsx` | Decisão 1 (`:107`, `:172-176`) |
| `app/(ready)/admin/gravacoes/page.tsx` | Saem `IaStatusBadge` (`:17`, `:95-97`, `:147`), coluna "IA" (`:367`), `iaFilter` (`:194`, `:201`, `:225-233`), chips de IA (`:326-337`), bloco "Status da IA" do Drawer (`:401-415`); comentário `:278` |
| `app/(ready)/dashboard/page.tsx` | Sai `TodaySection` (`:19`, `:159`) |
| `app/(ready)/admin/site-publico/page.tsx` | Sai a seção `avisos` de `SECOES` (`:21`) e os imports `AvisosPanel` (`:13`) e `Megaphone` (`:10`). `?secao=avisos` antigo cai na seção padrão |
| `app/(ready)/biblioteca/novo/page.tsx` | Saem `useAction`/`extractBookData` (`:34`), `ocrLoading` e `handleOcr` (`:36-60`), o bloco "Ou tire foto da capa" (`:144-161`) e imports que sobrarem (`FileUpload`, `Camera`, `Loader2`). Busca e "Cadastrar manualmente" ficam |
| `shared/constants/navigation.ts` | `:297` descrição vira "Upload e publicação" |
| `shared/components/layout/DevContext.tsx` | Dashboard (`:41-52`): saem `AvisosWidget`, `getLatestAvisos`, `TodaySection`. Nova gravação (`:255-268`): mutation `gravacoes.mutations.create`, nota "publica direto; exige create e update"; sai a nota do pipeline. Detalhe e edição (`:279-316`, `:343-368`): saem os componentes `Ia*`, `AvisosEditor`, `process_ai`, "Áudio em preparação", as abas Avisos e Resultado IA, os campos de avisos do `SegmentEditor`; a nota `:368` vira "resumo e descrição guardados continuam visíveis e editáveis aqui". Lista admin (`:859-867`): sai `IaStatusBadge` e "status IA". Hub do site (`:1595-1612`): saem `AvisosPanel`, `AvisosCuradoria` e a aba Avisos. Apaga a entrada `/admin/site-publico/avisos` (`:1664-1678`) e o padrão correspondente em `resolveRoute()`, se houver. Acrescenta entrada de `/gravacoes/lote` (não existe). `/biblioteca/novo` não tem entrada e só perde chamadas: não criar |

### Alterar — documentação

| Arquivo | O que muda |
|---------|------------|
| `CLAUDE.md` | Seção "Pipeline de Audio": fluxo `:53` termina em "Upload (B2) → Publicação"; item 7 (`:66-70`) vira o cadastro manual (publica direto por `mutations.create`; trecho opcional na edição); item 8 fala só do trecho do sermão; "Arquivos-chave": saem `aiAction.ts`, `ai.ts` e `AvisosSection.tsx`, entra `convex/gravacoes/mutations.ts` |
| `docs/modules/gravacoes.md` | Visão geral (`:3`, `:31-33`), permissão da edição (`:178`), header/painel/abas (`:180-190`), "Pipeline de IA" (`:202+`), permissões (`:691-696`), lista de arquivos (`:720-760`) e o que citar avisos do culto: reescritos. Campos `ia*`, `youtubeUrl`, `inicioAvisos`/`fimAvisos` marcados como legado sem leitura. Registrar as lacunas de auditoria (Riscos) |
| `docs/modules/admin-gravacoes.md` | Saem filtro e badge de IA, `IaStatusBadge`, `process_ai` (`:5`, `:14`, `:27-47`, `:49`, `:72`, `:78`, `:88`, `:100-104`) |
| `docs/modules/dashboard.md` | Sai o card de avisos (`TodaySection`, `AvisosWidget`, `getLatestAvisos`, `countNaoLidos`) |
| `docs/modules/admin-permissoes.md` | `:61`: sai `process_ai` |
| `docs/architecture/modular-monolith.md` | Saem `_shared/llm/` (`:39`, `:125`, coluna `llm/` em `:335`), "pipeline IA" (`:41`, `:132`), `aiAction.ts` e `ai.ts` (`:112-113`) |
| `docs/plano-deploy-producao.md` | `:26-27`: saem as chaves de IA |

Não mexer: PRDs antigos em `docs/implementations/ready/`. `not-started/confirmar-eventos-avisos-ia.md` e `not-started/gravacao-video.md` dependiam da IA e saíram junto com este PR (decisão do André em 02/12/2026); #96, #253 e #257 foram fechadas.

## Testes

### Apagar

- `convex/gravacoes/__tests__/avisosDedup.test.ts` (inteiro).
- `convex/__tests__/gravacoesLouvorPermissao.integration.test.ts:113-172`: bloco "gravacoes.ai — createFrom*".
- `convex/__tests__/obreiroHerdaMembro.integration.test.ts:199-217`: caso de teste chamado "P4" (`startProcessing`).
- `convex/gravacoes/__tests__/gravacoesIA.integration.test.ts`: caso `updateIaStatus` (`:60-95`); casos de merge e fallback do `getById` (`:97-123`); bloco "semTextosSuspensos / preservarTextosSuspensos" (`:201-252`); bloco "pipeline de IA sem resumo e descricao" (`:254-436`, salvo o caso `:407-435`, reescrito); caso "quem só tem gravacoes:process_ai recebe os textos" (`:486-496`).
- `convex/public/__tests__/agendaAvisoIa.integration.test.ts`: bloco "createEventosFromAvisos" (`:117-168`); `describe` "painel Agenda do site" (`:485-496`); `describe` "curadoria de avisos e painel do membro..." (`:498-545`).

### Ajustar

- `gravacoesLouvorPermissao.integration.test.ts:37-57`: "create: com gravacoes:create funciona" passa a usar `create` + `update`; entra o caso só com `create` recusado.
- `gravacoesIA.integration.test.ts`: tira `semTextosSuspensos` e `preservarTextosSuspensos` do import (`:9-10`). Mantém `extrairFrases`, listas sem campos pesados, `migrarIaParaTabela`. Bloco `getById` (`:438+`) reescrito conforme "Criar", item 6. O caso do `/subir-audio` (`:407-435`), único teste de `publicUpload.createRascunho`, fica enxugado: token válido → RASCUNHO, sem `iaStatus`, `descricao` "Enviado por Fulano. Culto de domingo" (o `vi` do import `:2` continua em uso).
- `agendaAvisoIa.integration.test.ts`: ficam "agenda publica", "despublicarEventosAvisoIa" e "edicao depois da correcao" (já usam `seedEvento`); tirar imports e constantes que sobrarem.
- `convex/preferencias/__tests__/rbacHelpers.test.ts:22`: vira `not.toContain("gravacoes:process_ai")`.

### Criar

1. `features/gravacoes/lib/__tests__/rascunho.test.ts`: `tituloProvisorio("SERMAO", "2026-11-29")` = "Sermão — 29/11/2026"; `tituloDoArquivo` tira extensão e prefixo de data nos três formatos de `extractDateFromName`; nome só com data, só com extensão e nome longo; `dataISOValida` recusa "2025-13-45" e "1234-56-78" e aceita data real; `hojeLocalISO` devolve a data local com o relógio fixado às 22h de São Paulo.
2. Cadastro manual: `mutations.create` com o corpo exato de `nova` (`titulo`, `tipo`, `data`, `pregadorNome`, `textoBase`, `audioUrl`) e de `lote` (`titulo`, `tipo`, `data`, `audioUrl`) devolve gravação PUBLICADO, com `audioUrl`, sem `iaStatus`, com log CREATE e sem função agendada.
3. `create` exige as duas permissões: só `gravacoes:create` é recusado; só `gravacoes:update` é recusado; as duas, aceito.
4. `create` recusa `audioUrl` fora da pasta `gravacoes-audio/` e aceita o da pasta.
5. Permissão removida: `ALL_PERMISSIONS` e todos os valores de `INITIAL_ROLE_PERMISSIONS` e `VOLUNTEER_PERMISSION_SETS` não contêm `gravacoes:process_ai`. Membro com snapshot `["gravacoes:process_ai"]` é recusado em `create`.
6. `getById`: gravação com `gravacoesIA` e campos legados preenchidos. Quem tem `gravacoes:update` recebe `resumo` e `descricao` e não recebe `iaTranscricao`, `iaResultado`, `iaFrases`, `iaAvisos`, `inicioAvisos`, `fimAvisos`, `iaStatus`, `iaErro`, `iaProcessadoEm`, `iaProcessadoPor`. Membro (só `gravacoes:read`, inclusive quem tem só o resíduo `process_ai`) não recebe nenhum desses nem `resumo`/`descricao`. Para o caso recusado, o teste grava uma linha `rolePermissions` de `membro` sem `gravacoes:read` (todo não-admin herda essa linha, `convex/_shared/requirePermission.ts:21-33`). Sem login continua negando.
7. `list`: não devolve `iaAvisos`, `iaStatus`, `iaErro`.

## Riscos

- **Publicação imediata do áudio inteiro (aceito pelo André)**: a gravação nasce publicada com o arquivo do culto completo e, sem trecho, o player toca do início ao fim (`shared/audio/AudioPlayerProvider.tsx:80-82`). Vai na hora para a lista dos membros, o painel, o quiosque, o link `/g` e o link de convidado. Erro de arquivo, data ou título fica público até alguém despublicar ou corrigir; o lote publica vários de uma vez com o nome do arquivo como título.
- **Gravações antigas com erro passam a tocar** (decisão 1): a lista sai no pré-deploy para o André despublicar as que não devem tocar.
- **Rascunho de `/subir-audio` toca para quem tiver o endereço**: `getById` entrega rascunho a quem tem `gravacoes:read` e, com a decisão 1, o detalhe mostra "Ouvir". A visibilidade de rascunho não muda neste PR (decisão 7).
- **Permissão guardada no banco**: linha de papel ou snapshot com `process_ai` e sem `create`+`update` perde `nova` e `lote`. Conferir e corrigir antes do deploy.
- **Troca de permissão sem rastro**: `updateRolePermissions`, `setMembroPermission` e `applyVolunteerSet` (`convex/preferencias/rbac.ts:504-523`, `:537-585`, `:974-1025`) não auditam; as correções do deploy são anotadas à mão. Desfazer o conjunto "Voluntario Multimidia" não tira o resíduo `process_ai` do snapshot (`rbac.ts:1014-1021`); inofensivo.
- **Auditoria, lacunas que ficam**: o CREATE não guarda conteúdo (de uma gravação excluída sobra só "criou" e "excluiu"); `/subir-audio` continua sem log; não há campo de motivo.
- **Arquivo órfão**: fechar a aba entre o envio e a criação, ou item do lote que falha (sem nova tentativa, `lote/page.tsx:120-123`), deixa áudio no B2 sem gravação. Sem limpeza automática; depende da varredura manual (`convex/files/varredura.ts:54`).
- **Avisos somem do painel dos membros**: quem usava o card "Avisos" do dashboard deixa de ver. O módulo `/avisos` (pauta interna) não substitui para o membro comum. Aviso com data deixa de virar evento; evento se cria no calendário.
- **Edição em duas abas**: `DadosEditor` copia a gravação uma vez (`[id]/admin/page.tsx:54-66`) e salva os 8 campos; a segunda aba grava valores velhos por cima. Já existe; mais provável com o "Ver" do lote. Sem mudança de código.
- **Trecho digitado à mão**: `SegmentEditor` aceita fim antes do início e tempo além da duração, e apagar o campo não limpa o trecho (`SegmentEditor.tsx:243-252`). Agora é a única fonte do trecho. Sem mudança neste PR; está no roteiro manual.
- **Passagem em texto livre**: o filtro por livro lê `textoBase` (`features/gravacoes/components/BibleBookFilter.tsx:64`); abreviação pode ficar fora do filtro.
- **Rascunhos "Processando..."**: as chaves saíram de prod em 01/12/2026. Até o frontend novo subir, `nova` e `lote` ainda chamam `createFromAudio`, que grava o título "Processando..." e termina em ERRO. O deploy lista e corrige.
- **Processamento em andamento no deploy**: `processSermon` em execução grava por `updateIaStatus`; apagada a função, a gravação fica no estado em que estava. Conferência no pré-deploy.
- **Janela de deploy**: frontend novo com backend antigo funciona para ouvir e editar, mas `nova`/`lote` criam **rascunho** (o `create` antigo ignora a regra nova e não recebe `status`) e as telas dizem "publicada". Por isso o `npx convex deploy` vem logo depois do push, e ninguém cadastra gravação entre os dois passos. Backend novo quebra abas antigas abertas que chamem funções apagadas (`gravacoes.ai.*`, avisos); some ao recarregar.
- **Arquivos sensíveis de RBAC**: nenhuma outra branch toca `rbac.ts`, `rbacHelpers.ts`, `types/auth.ts` em paralelo.

## Ordem de Implementação

1. `features/gravacoes/lib/rascunho.ts` + teste.
2. Backend de criação: `create` (permissões, PUBLICADO, prefixo) + testes 2 a 4.
3. Telas `nova` e `lote`.
4. Edição, detalhe e lista admin: saem IA, abas Avisos e Resultado IA, avisos do `SegmentEditor`; apagar os componentes.
5. Avisos do culto: dashboard (`TodaySection`), hub do site, rota `/admin/site-publico/avisos`; apagar componentes e as queries/mutations sem chamador.
6. Biblioteca › novo; apagar `ocrAction.ts`.
7. Backend: `getById`, `semCamposPesados`; apagar `ai.ts`, `aiAction.ts`, `youtubeAction.ts`, `_shared/llm/`; enxugar `iaHelpers.ts`.
8. RBAC: `rbac.ts`, `rbacHelpers.ts`, `types/auth.ts`.
9. `npm uninstall` dos 5 pacotes; `npx convex codegen`.
10. Testes: apagar, ajustar, criar os restantes.
11. `navigation.ts`, DevContext, `CLAUDE.md`, docs, `.env.example`, `README.md`.
12. Verificação, screenshots mobile e desktop, PR.

## Critérios de Verificação

Comandos (todos passando / sem resultado):

```bash
# pacotes e chamadas: sem resultado
git grep -nE "@deepgram/sdk|@google/generative-ai|groq-sdk|@anthropic-ai/sdk|youtubei" -- . ':!docs/implementations'
git grep -nE "gravacoes\.ai\.|aiAction|youtubeAction|ocrAction|_shared/llm|createFromAudio|createFromYouTube|startProcessing|updateIaStatus|extractBookData" -- . ':!docs/implementations'
git grep -nE "DEEPGRAM_API_KEY|GOOGLE_API_KEY|GROQ_API_KEY|ANTHROPIC_API_KEY" -- . ':!docs/implementations'
# permissão: só em testes
git grep -n "process_ai" -- . ':!docs/implementations' ':!*__tests__*'
# componentes e funções removidos: sem resultado
git grep -nE "IaProcessarButton|IaProgressPanel|IaStatusBadge|IaResultadoDisplay|iaFilter" -- . ':!docs/implementations'
git grep -nE "getLatestAvisos|countNaoLidos|marcarComoLido|getGravacaoDoSite|corrigirAvisosCulto|AvisosWidget|AvisosCuradoria|AvisosPanel|AvisosEditor|TodaySection" -- . ':!docs/implementations'
git grep -n "avisosLeituras" -- . ':!docs/implementations' ':!convex/schema.ts' ':!convex/_generated'
# textos de tela: sem resultado
git grep -nE "Processar com IA|Reprocessar com IA|Áudio em preparação|Analisando imagem|IA processando|Status da IA|tire foto da capa|Resultado IA|Resultado da IA" -- app features shared ':!shared/components/layout/DevContext.tsx'

npm run lint
npx tsc --noEmit
npx tsc -p convex --noEmit
npm test
npm run build
```

Manual (dev, 390px e 1280px), com duas contas:

- **Conta A, não-admin**: papel `secretaria` (um dos que tinham `process_ai`), com a linha de `rolePermissions` do banco contendo `gravacoes:create` e `gravacoes:update` e sem `process_ai`. Admin (`*`) não prova a troca de permissão.
- **Conta B, admin**: para o que fica atrás de `AdminGate` (`/admin/gravacoes`, `app/(ready)/admin/gravacoes/page.tsx:249`), `/admin/permissoes` e `/admin/site-publico`.

Com a conta A:

- `/gravacoes/nova`: tipo → data, título (pré-preenchido, acompanha a data até ser editado), pregador, passagem → áudio; cai na edição com a gravação **publicada**; aparece na lista dos membros; nenhuma função agendada no painel do Convex.
- Edição: só abas Dados, Trechos e Áudio; marcar trecho; ouvir no detalhe (toca só o trecho). Sem trecho, toca o áudio inteiro.
- `/gravacoes/lote` com 2 arquivos (um com data no nome), a 390px e 1280px: 2 gravações publicadas com título do arquivo e data certa; screenshot a 390px com nome legível e "Ver" de 44px.
- Lote com "2025 13 45 x.mp3" e "12345678 x.mp3": data cai em hoje e o detalhe abre.
- Falha de `create` depois do envio em `nova` (tirar a permissão no meio): aparece "Tentar de novo" e a gravação é criada sem reenviar.
- Tirar `gravacoes:create` da linha do papel (fica só `update`), e depois o inverso: `nova` e `lote` mostram "Sem permissão" sem abrir o envio.
- Gravação antiga processada: título, pregador e trecho iguais a antes; nenhuma menção a IA nem a avisos em edição e detalhe; `inicioAvisos`/`fimAvisos` do documento continuam no banco depois de salvar o trecho do sermão.
- Trechos: fim antes do início e apagar o trecho; anotar o comportamento.
- Duas abas na edição da mesma gravação: salvar numa e depois na outra; anotar o que se perde.
- Passagem "Jo 3.16" e "João 3:16": conferir o filtro por livro de `/gravacoes`.
- Dashboard: sem o card "Avisos"; nenhuma seção vazia no lugar.
- `/biblioteca/novo` (com `biblioteca:create`): só busca e "Cadastrar manualmente"; cadastro por ISBN funciona.

Com a conta B:

- `/admin/gravacoes`: as gravações da conta A aparecem como publicadas; sem coluna, badge ou filtro de IA. Auditoria mostra o CREATE de cada uma.
- `/admin/permissoes`: não existe "Processar com IA"; conjunto "Voluntario Multimidia" com 5 permissões.
- `/admin/site-publico`: abas Informações, Agenda e Textos; `?secao=avisos` cai na padrão; `/admin/site-publico/avisos` dá 404.

Sem login: `/subir-audio?k=<token>` envia e cria **rascunho** como antes.

Não dá para verificar em dev: o efeito sobre as linhas de papel e snapshots reais de produção (coberto pelo pré-deploy) e as telas com dados reais (o bypass local cria usuário sem papel; o preview da Vercel responde 401 a acesso automático). A conferência com dados reais é o passo 5 do Deploy.

## Deploy

Só com OK do André em cada passo.

1. `git fetch` e comparar com `origin/main`; rebase se preciso.
2. Conferir em prod (leitura):
   - gravações `PUBLICADO` com `iaStatus` `ERRO` e com `audioUrl`: lista para o André despublicar as que não devem tocar;
   - linhas de `rolePermissions` com `gravacoes:process_ai` e sem `gravacoes:create` ou sem `gravacoes:update`;
   - membros com `gravacoes:process_ai` em `membros.permissions` e sem `gravacoes:create` ou sem `gravacoes:update`;
   - também quem tem `gravacoes:create` sem `gravacoes:update` (deixa de criar pela regra nova);
   - painel do Convex (prod e dev) › Schedules › Scheduled Functions: nada pendente nem em execução de `gravacoes/aiAction` ou `gravacoes/youtubeAction`; se houver em execução, esperar terminar;
   - painel do Convex (prod e dev) › Data › `gravacoes`, filtro por `iaStatus`: listar as que estão em PENDENTE, BAIXANDO, TRANSCREVENDO ou ANALISANDO; entram na correção do passo 6.
   Se as conferências de permissão acharem alguém, o André concede o que falta em `/admin/permissoes` antes do passo 3. Essas trocas não geram auditoria: guardar a lista antes/depois fora do repositório (nomes de pessoas não vão para PR nem issue).
3. PR aprovado → `git merge --ff-only` no main → push (Vercel publica o frontend).
4. `npx convex deploy` em prod (earnest-husky-324), manual, assim que o frontend estiver no ar. Entre os passos 3 e 4 ninguém cadastra gravação (ver "Janela de deploy").
5. Conferir em prod: nova gravação de teste (criar, conferir publicada, editar, excluir), detalhe de uma gravação antiga, dashboard sem o card de avisos, `/admin/site-publico`, `/biblioteca/novo`, `/subir-audio`.
6. Rascunhos "Processando...": em `/admin/gravacoes` (conta admin), buscar por "Processando"; são os criados por `nova`/`lote` entre 01/12/2026 e o passo 3, mais as gravações do passo 2 com processamento pela metade. Para cada um, abrir a edição, preencher título, pregador e passagem, marcar o trecho se quiser e publicar (o áudio já está guardado). Duplicado ou teste: o André decide se exclui. Nada é corrigido por script.
7. Chaves de IA: as quatro já foram apagadas de prod em 01/12/2026; aqui só se confere que não voltaram. Listar apenas os nomes, nunca os valores:
   `npx convex env list --prod | awk -F= '/^[A-Z][A-Z0-9_]*=/{print $1}'`
   Não devem aparecer `DEEPGRAM_API_KEY`, `GOOGLE_API_KEY`, `GROQ_API_KEY`, `ANTHROPIC_API_KEY`.
8. Mover o PRD para `docs/implementations/ready/`; fechar #388 e avaliar fechar #96, #253, #257.
