# Textos de IA fora do site (#381, #382, #383)

## Escopo

Três mudanças, em três PRs pequenos:

1. **PR 1 (#383)**: esconder os resumos e descrições de sermões, estudos e palestras e parar de gerá-los.
2. **PR 2 (#382)**: tirar do site os avisos e os eventos criados pela IA.
3. **PR 3 (#381)**: tirar do site público a prosa escrita por IA (títulos de efeito, taglines, parágrafos, descrições, metadata). Ficam dados factuais e rótulos de navegação.

Nada é apagado do banco nos PRs 1 e 2: os textos já gerados ficam guardados. Nenhuma feature nova.

Conferido na worktree `ipc-textos-ia` (HEAD `50613a8`, igual à produção) em 28/11/2026. As linhas citadas são desse commit.

## O que já foi decidido (brief de 28/11/2026)

- Texto de IA sai **só do site público**; sistema interno e admin ficam como estão.
- Avisos da IA saem da home; eventos de origem `aviso-ia` saem da agenda pública.
- O título da home sai, com as repetições (rodapé, JSON-LD, imagem de compartilhamento, `igreja.descricao`).
- Resumos de gravações: esconder os publicados e não gerar novos até existir um processo de revisão.

Decidido depois da revisão do plano (28/11/2026):

- O resumo some também da tela do membro (`/gravacoes/[id]`). A área do membro é onde as gravações são publicadas; a decisão "sistema interno fica como está" trata de texto fixo do site, não dos resumos.
- Esconder vale também para as queries: membros logados deixam de receber `resumo`, `descricao` e os outros textos de IA que a tela deles não usa (transcrição, resultado bruto, frases). Só recebe quem tem `gravacoes:update` ou `gravacoes:process_ai`, as duas permissões que abrem a tela de edição.
- Evento da IA que uma pessoa republica leva o título e a descrição dele para a agenda pública. É comportamento esperado: a pessoa vê o texto no formulário e escolhe publicar.
- A aba Avisos continua no hub `/admin/site-publico` neste trabalho (ver Pendências fora de escopo).
- Reprocessar uma gravação não pode apagar resumo nem descrição já guardados, nem em `gravacoes` nem na cópia bruta em `gravacoesIA.resultado`.
- A linha "ao vivo" da contagem regressiva vira um texto de estado neutro ("Culto em andamento"), sem frase de efeito.

## Ordem de entrega e dependências

| Ordem | PR | Issue | Toca Convex | Depende de |
|---|---|---|---|---|
| 1 | Resumos das gravações | #383 | sim | nada |
| 2 | Avisos e eventos da IA | #382 | sim | nada (pode abrir junto com o PR 1) |
| 3 | Textos do site público | #381 | só um campo a menos numa correção de dados, sem deploy próprio | PR 2 no main (os dois mexem em `app/(public)/(site)/page.tsx`) |

A ordem sugerida no pedido se confirma no código. Os PRs 1 e 2 não compartilham arquivo de produto. O único arquivo comum aos três é `shared/components/layout/DevContext.tsx` (entradas diferentes): integrar um de cada vez, com rebase, como manda `worktree-rebase.md`.

Nenhum PR altera `convex/schema.ts`, RBAC ou auth.

## Modelos Afetados

| Tabela | Tipo de mudança |
|--------|-----------------|
| `gravacoes` | Nenhuma no schema. `resumo` e `descricao` deixam de ser preenchidos pelo pipeline e de ser devolvidos pelas queries (pública e de membros), junto com `iaFrases` nas listas; valores existentes ficam |
| `gravacoesIA` | Nenhuma no schema. Resultado novo é gravado sem `resumo` e `descricao`; ao reprocessar, os dois valores que já estavam em `resultado` são mantidos |
| `calendarioEventos` | Nenhuma no schema. Evento criado pela IA passa a nascer com `publicadoNoSite: false`; os já existentes recebem `false` por correção única em produção (PR 2), com auditoria |
| `preferencias` | Nenhuma no schema. `site.heroTitulo` e `igreja.descricao` são limpos em produção (PR 3, passo manual) |
| `auditLogs` | Só inserções: registros da correção do PR 2 (campo alterado e motivo, por evento) e um `CREATE` por evento que a IA criar daqui em diante |

## Permissões

Nenhuma permissão nova ou alterada.

- Publicar evento no site exige `calendario:update` nas duas telas. O painel Agenda chama `calendario.mutations.update` (`features/site-publico/components/paineis/AgendaPanel.tsx:72`; checagem em `convex/calendario/mutations.ts:45`); `site_publico:manage` só abre o painel.
- `resumo`, `descricao`, transcrição e resultado bruto das gravações passam a ser entregues só a quem tem `gravacoes:update` ou `gravacoes:process_ai`, as duas permissões que abrem a tela de edição (`app/(ready)/gravacoes/[id]/admin/page.tsx:385`). Salvar a edição continua exigindo `gravacoes:update` (`convex/gravacoes/mutations.ts:49`).

## Impacto em Shared

- [x] `shared/components/layout/DevContext.tsx`: os três PRs atualizam entradas do `CONTEXT_MAP`. Risco baixo (texto de documentação interna).
- [ ] `convex/schema.ts`, `convex/auth/*`, `FileUpload.tsx`, `convex/files/helpers.ts`, `auditHelpers.ts`: não são tocados.
- `convex/_generated/api.d.ts` é versionado e importa `../public/avisos.js` (`:156`, `:335`). O PR 2 remove esse arquivo do Convex, então regenera (`npx convex codegen`) e commita o `api.d.ts`.
- Regressão possível: pipeline de IA e listas de gravações (PR 1), calendário interno e painel Agenda do site (PR 2), layout da home e do rodapé (PR 3).

---

## PR 1 — Resumos das gravações (#383)

### Escopo

Parar de mostrar e de entregar `resumo`/`descricao` das gravações fora da tela de edição do admin, e parar de gerar esses dois textos no pipeline, sem apagar o que já está guardado.

### Fatos conferidos

- A query pública `getCompartilhada` devolve `descricao` e `resumo` sem login (`convex/gravacoes/share.ts:91-92`) e a página `/g/[token]` mostra `g.resumo || g.descricao` (`app/(public)/g/[token]/page.tsx:81-89`).
- `/convidado/[codigo]` não mostra nem recebe resumo: `listConvidado` não devolve os campos (`convex/gravacoes/publico.ts:46-58`).
- A tela do membro mostra `gravacao.resumo` (`app/(ready)/gravacoes/[id]/page.tsx:131-154`, estado em `:43`).
- A tela de edição do admin tem os campos `descricao` e `resumo` (`app/(ready)/gravacoes/[id]/admin/page.tsx:60-61, 87-88, 160-171`).
- Nenhuma lista, painel, boletim ou card mostra resumo ou descrição de gravação (grep sem ocorrência fora dos arquivos acima).
- Mesmo sem mostrar, as queries de membros entregam os dois campos a qualquer pessoa com `gravacoes:read`: `list` (`convex/gravacoes/queries.ts:115`) e `listRecentesByTipo` (`:159`) devolvem o documento inteiro de cada gravação (o helper `semCamposPesados`, `:8-13`, só tira transcrição e resultado bruto), e `getById` (`:165-204`) devolve o documento e o `iaResultado`. As demais queries de gravações (quiosque, continuar ouvindo, convidado) montam o retorno campo a campo e não incluem resumo.
- Nenhuma tela de membro usa `iaResultado`, `iaTranscricao` ou `iaFrases`. `iaResultado` e `iaTranscricao` só aparecem na tela de edição (`app/(ready)/gravacoes/[id]/admin/page.tsx:516, 544-547`) e nos dois componentes que ela monta (`IaProgressPanel.tsx`, `IaResultadoDisplay.tsx`); `iaFrases` não tem nenhuma ocorrência em `app/`, `features/` ou `shared/`. A tela do membro (`app/(ready)/gravacoes/[id]/page.tsx`) lê título, pregador, data, passagem e `resumo`.
- Mesmo assim, `getById` lê o documento pesado de `gravacoesIA` e devolve transcrição e resultado a qualquer membro (`convex/gravacoes/queries.ts:191-199`), e as listas devolvem `iaFrases` (frase-chave e 14 frases, `convex/schema.ts:274`) em cada item.
- A tela de edição usa `getById` (`admin/page.tsx:372`) e abre com `gravacoes:update` ou `gravacoes:process_ai` (`:385`).
- `requirePermission` e `checkPermission` chamam `loadAuthAndPerms` cada um (`convex/_shared/requirePermission.ts:35-58`): duas checagens seguidas leem membro e papel duas vezes.
- `descricao` não é só texto de IA: o envio público `/subir-audio` grava ali "Enviado por <nome>. <observação>" (`convex/gravacoes/publicUpload.ts:66-77`). Hoje, uma gravação dessas publicada sem resumo mostra esse texto em `/g/<token>`, sem login; o PR 1 corrige isso de passagem (dizer na descrição do PR).
- `updateIaStatus` grava todo argumento definido, inclusive `resumo` e `descricao` (`convex/gravacoes/ai.ts:89-90, 111-117`). Uma action antiga ainda em execução na hora do deploy chamaria a mutation nova com os dois textos (`aiAction.ts:330-337`).
- Gravação antiga não migrada guarda o resultado bruto no próprio documento (`gravacoes.iaResultado`), sem registro em `gravacoesIA`. A migração `migrarIaParaTabela`, se rodada depois de um reprocessamento, grava o resultado legado por cima do novo (`convex/gravacoes/migrations.ts:98-104`).
- O pipeline pede os dois textos nos prompts (`convex/gravacoes/aiAction.ts:17-18` e `:43-44`) e copia para a gravação (`:277-282`). O resultado bruto vai inteiro para `gravacoesIA.resultado` e substitui o anterior (`convex/gravacoes/ai.ts:119-135`).
- O pipeline roda em três entradas, todas por ação de quem tem `gravacoes:process_ai` e todas passando por `processSermon`: no envio do áudio em `/gravacoes/nova` e `/gravacoes/lote`, que chamam `createFromAudio` (`convex/gravacoes/ai.ts:143-177`; `nova/page.tsx:60`, `lote/page.tsx:113`); no envio por link do YouTube (`createFromYouTube`, `ai.ts:181-213`); e no botão "Processar com IA" / "Reprocessar" (`startProcessing`). Não há cron, e o envio público `/subir-audio` não dispara o pipeline.
- `updateIaStatus` só grava campo definido (`convex/gravacoes/ai.ts:112-117`): parar de enviar `resumo` não apaga `gravacoes.resumo`.

### Comportamento esperado

- `/g/<token>`: tipo, título, pregador, data e player. Sem o cartão de texto abaixo do player.
- `getCompartilhada` não devolve `resumo` nem `descricao`.
- `/gravacoes/[id]` (membro): cabeçalho, player e o restante; sem o bloco de resumo e sem "Ver mais".
- `list` e `listRecentesByTipo` não devolvem `resumo`, `descricao` nem `iaFrases` para ninguém (nenhuma tela usa).
- `getById`: quem tem `gravacoes:update` ou `gravacoes:process_ai` recebe tudo, como hoje. Os demais recebem a gravação sem `resumo`, `descricao`, `iaTranscricao` e `iaResultado` (inclusive os campos legados do próprio documento), e a query nem lê `gravacoesIA` para eles.
- Admin (`/gravacoes/[id]/admin`): sem mudança; os campos continuam visíveis e editáveis (decisão 6).
- O pipeline não escreve mais em `gravacoes.resumo` nem em `gravacoes.descricao`. A regra fica na mutation `updateIaStatus` (ponto único), então vale também para uma action antiga em execução durante o deploy.
- Gravação criada pelo pipeline depois do deploy: fica sem `resumo` e `descricao`; `gravacoesIA.resultado` é gravado sem essas duas chaves, mesmo que o modelo as devolva por conta própria.
- Rascunho vindo do `/subir-audio` e processado depois: a `descricao` "Enviado por…" permanece (antes a IA a sobrescrevia). Ela não aparece em nenhuma tela fora da edição.
- Gravação reprocessada depois do deploy: `gravacoes.resumo` e `gravacoes.descricao` não mudam, e os valores de `resumo` e `descricao` do resultado anterior são copiados para o resultado novo. O "anterior" é o `gravacoesIA.resultado`; se não houver registro em `gravacoesIA`, é o campo legado `gravacoes.iaResultado`. Nada é excluído.
- Continuam sendo gerados: título, pregador, passagem, tags, tema central, pontos-chave, aplicações, frase-chave, frases e descrições para redes sociais, trechos e avisos (decisão 5).

### Arquivos a criar/modificar

| Arquivo | Ação | Descrição |
|---|---|---|
| `convex/gravacoes/share.ts:91-92` | Modificar | Tirar `descricao` e `resumo` do retorno de `getCompartilhada` |
| `app/(public)/g/[token]/page.tsx:81-89` | Modificar | Remover o cartão `g.resumo \|\| g.descricao` |
| `app/(ready)/gravacoes/[id]/page.tsx:43, 131-154` | Modificar | Remover o bloco do resumo e o estado `resumoExpanded` |
| `convex/gravacoes/aiAction.ts:17-18, 43-44` | Modificar | Tirar os itens `resumo` e `descricao` dos dois prompts e renumerar os itens seguintes |
| `convex/gravacoes/aiAction.ts:277-282` | Modificar | Remover `autoFill.resumo` e `autoFill.descricao` |
| `convex/gravacoes/iaHelpers.ts` | Modificar | Duas funções puras: `semTextosSuspensos(resultado)` devolve o resultado sem as chaves `resumo` e `descricao`; `preservarTextosSuspensos(novo, anterior)` copia para o novo o `resumo` e a `descricao` do anterior, quando existirem |
| `convex/gravacoes/ai.ts:110-135` | Modificar | Em `updateIaStatus` (ponto único da regra): descartar os args `resumo` e `descricao` antes de montar o `patch`; aplicar `semTextosSuspensos` ao `iaResultado` recebido; depois aplicar `preservarTextosSuspensos` com o resultado anterior (o de `gravacoesIA`, já lido ali; sem registro, o `iaResultado` legado da gravação, uma leitura a mais só nesse caso) |
| `convex/gravacoes/queries.ts:8-13` | Modificar | `semCamposPesados` passa a tirar também `resumo`, `descricao` e `iaFrases` (vale para `list` e `listRecentesByTipo`) |
| `convex/gravacoes/queries.ts:165-204` | Modificar | `getById`: checar primeiro se a pessoa gerencia (`gravacoes:update` ou `gravacoes:process_ai`; ver se o helper de várias permissões de `convex/_shared/requirePermission.ts:114` serve); só se não gerenciar, `requirePermission(ctx, "gravacoes:read")`. Quem não gerencia recebe o documento sem `resumo`, `descricao`, `iaTranscricao` e `iaResultado`, e a leitura de `gravacoesIA` (`:191-194`) é pulada. Quem gerencia paga uma checagem; o membro, duas |
| `features/gravacoes/components/IaProcessarButton.tsx:78-79` | Modificar | `:79`: tirar "e descrição para YouTube". `:78`: a frase "Os resultados anteriores serão substituídos" ganha a ressalva de que resumo e descrição guardados são mantidos |
| `app/(ready)/gravacoes/nova/page.tsx:29-31` | Modificar | Tirar "resumo" das três frases de `TIPO_DESCRIPTIONS` ("A IA vai gerar resumo…"), que deixam de ser verdade |
| `shared/components/layout/DevContext.tsx` (`/gravacoes/[id]` `:271`, `/g/[token]` `:318`, `/gravacoes/[id]/admin` `:334`) | Modificar | Nota: resumo e descrição suspensos (#383) |
| `convex/gravacoes/__tests__/share.integration.test.ts` | Modificar | Ver testes |
| `convex/gravacoes/__tests__/convidado.integration.test.ts` | Modificar | Ver testes |
| `convex/gravacoes/__tests__/gravacoesIA.integration.test.ts` | Modificar | Ver testes |

Não mexer: a assinatura de `updateIaStatus` (os args `resumo`/`descricao` continuam aceitos, para a action antiga não falhar na validação, mas são descartados no handler), `GravacaoForm.tsx`, `IaResultadoDisplay.tsx`, `convex/gravacoes/mutations.ts`, `convex/gravacoes/migrations.ts`.

### Testes (Vitest)

- `share.integration.test.ts`: gravação PUBLICADA com `resumo` e `descricao` preenchidos; `getCompartilhada` devolve `valido: true` e o objeto `gravacao` **não tem** as propriedades `resumo` nem `descricao`. Mesmo teste para gravação só com `descricao` (rascunho do `/subir-audio` publicado): sem a chave.
- `convidado.integration.test.ts`: no teste que lista publicadas, gravação com `resumo`/`descricao`; nenhum item de `listConvidado` tem essas propriedades (trava a regressão).
- `gravacoesIA.integration.test.ts`:
  - `semTextosSuspensos` remove `resumo` e `descricao` e mantém as outras chaves (`temaCentral`, `frasesRedesSociais`, `avisos`).
  - `preservarTextosSuspensos`: copia `resumo` e `descricao` do anterior; sem anterior, ou anterior sem os campos, devolve o novo sem acrescentar chave; quando o novo e o anterior trazem `resumo`, vence o anterior.
  - Reprocessamento: gravação com `resumo: "texto antigo"` e `gravacoesIA.resultado` com `resumo` e `descricao`; `updateIaStatus` com `iaResultado` sem os dois. Depois: `gravacao.resumo` continua `"texto antigo"` e `gravacoesIA.resultado` mantém o `resumo` e a `descricao` anteriores, com o restante do resultado novo.
  - Action antiga: `updateIaStatus` chamado com os args `resumo` e `descricao` e com `iaResultado` contendo as duas chaves. `gravacoes.resumo` e `gravacoes.descricao` não mudam, e `gravacoesIA.resultado` não ganha os textos novos.
  - Gravação legada (resultado só em `gravacoes.iaResultado`, sem registro em `gravacoesIA`) reprocessada: o registro criado em `gravacoesIA` leva o `resumo` e a `descricao` do legado.
  - `getById` como membro (só `gravacoes:read`): sem `resumo`, `descricao`, `iaTranscricao` e `iaResultado`, também quando a gravação tem os campos legados no próprio documento.
  - `getById` só com `gravacoes:process_ai` e só com `gravacoes:update`: com os quatro. Os testes existentes de `getById` (`:92`, `:110`) passam a rodar como quem gerencia.
  - Ajustar o teste existente "list e listRecentesByTipo nao retornam campos pesados legados" (`:120`): os itens também não têm `resumo`, `descricao` nem `iaFrases`.
- Teste novo no mesmo arquivo ou em `publicUpload`: `createRascunho` seguido de `updateIaStatus` de conclusão; a `descricao` "Enviado por…" permanece.
- Conferir que `convex/__tests__/obreiroHerdaMembro.integration.test.ts` (usa `getById` como membro, `:36-59`) continua passando.

### Critérios de verificação

1. `npm test` passa; `npm run lint` passa.
2. `grep -n "autoFill.resumo\|autoFill.descricao\|\*\*resumo\*\*\|\*\*descricao\*\*" convex/gravacoes/aiAction.ts` não devolve nada.
3. `grep -n "resumo\|descricao" convex/gravacoes/share.ts "app/(public)/g/[token]/page.tsx"` não devolve nada.
4. Depois do deploy do Convex: `npx convex run gravacoes/share:getCompartilhada '{"codigo":"<token real>"}' --prod` devolve `gravacao` sem as chaves `resumo` e `descricao`.
5. Tela: `/g/<token>` e `/gravacoes/<id>` (como membro), a 390px e 1280px, sem bloco de texto de resumo; `/gravacoes/<id>/admin` (como admin) ainda mostra os campos preenchidos.
6. Logado como membro comum, na aba de rede do navegador: as respostas de `gravacoes/queries:list` e `gravacoes/queries:getById` não contêm `resumo`, `descricao`, `iaFrases`, `iaResultado` nem `iaTranscricao`. Logado como admin, a tela de edição mostra transcrição, análise e os dois campos.
7. No dev, depois do deploy: enviar um áudio novo em `/gravacoes/nova` (fica sem `resumo` e sem `descricao`); processar um rascunho vindo do `/subir-audio` (a `descricao` "Enviado por…" permanece); reprocessar uma gravação antiga (`gravacoes.resumo` não muda e `gravacoesIA.resultado` mantém `resumo` e `descricao` anteriores).
8. Nada apagado em produção: antes do deploy, anotar o `resumo` de três gravações publicadas conhecidas (`npx convex data gravacoes --prod`, ou a tela de edição); depois do deploy, os três valores são idênticos na tela de edição do admin.

### Deploy e dado em produção

- **Frontend (Vercel, no merge)**: basta para sumir da tela.
- **Convex (`npx convex deploy`, só com OK do André)**: necessário para as queries pararem de devolver os textos e para o pipeline parar de gerar. Ordem livre: o frontend novo funciona com o backend antigo e vice-versa. Fazer o deploy fora de horário de processamento (evitar domingo à tarde); mesmo se houver uma gravação em processamento, a regra na mutation impede a gravação do resumo.
- **Antes do deploy (só leitura)**: contar em produção quantas gravações ainda têm o campo legado `iaResultado` no próprio documento (`npx convex data gravacoes --prod`). Se for zero, o caso legado não existe em produção.
- **Dado em produção**: nenhuma mudança.

### Riscos

- `getById`: o membro comum passa a pagar duas checagens de permissão, mas deixa de ler o documento pesado de `gravacoesIA` a cada abertura de gravação, o que reduz o bandwidth da query de detalhe.
- `list` é a query mais assinada do módulo. Tirar `resumo`, `descricao` e `iaFrases` de cada item reduz o tamanho da resposta enviada a cada membro; o volume de documentos lidos no banco não muda.
- Gravação legada: se `migrarIaParaTabela` for rodada depois de um reprocessamento, ela grava o resultado legado por cima do novo (`convex/gravacoes/migrations.ts:98-104`). Os textos guardados não se perdem (o legado os contém), mas a análise nova, sim. Se a contagem de antes do deploy der zero, o risco não existe.
- A decisão 9 fala em "não há marca de quem escreveu": vale para `resumo`. Para `descricao` de rascunho do envio público há marca (o texto começa com "Enviado por"), mas ela some das telas do mesmo jeito.
- Para religar a geração no futuro: reverter os trechos do prompt e do `autoFill` deste PR. A restrição das queries fica até existir o processo de revisão.

---

## PR 2 — Avisos e eventos da IA fora do site (#382)

### Escopo

Remover o bloco "Avisos do último culto" da home e a query pública que o alimenta. Fazer o evento criado pela IA nascer despublicado e despublicar os que já existem (futuros e passados). O calendário interno e os avisos do painel do membro não mudam.

### Fatos conferidos

- Home: `getAvisosUltimoCulto()` em `app/(public)/(site)/page.tsx:38`, bloco em `:159-174`. Wrapper em `features/site-publico/lib/data.ts:133-147`. Query pública sem login em `convex/public/avisos.ts:29-61`, que devolve título, descrição, quando e onde de `gravacoes.iaAvisos`.
- `features/site-publico/components/AvisoCard.tsx` só é usado na home. Existe outro `AvisoCard`, função local de `features/avisos/components/AvisosSection.tsx:134` (módulo interno), que fica.
- `convex/_generated/` é versionado, e `convex/_generated/api.d.ts:156, 335` importa `../public/avisos.js`.
- Agenda pública: `convex/public/agenda.ts:101` só esconde evento com `publicadoNoSite === false`. O evento da IA é inserido sem esse campo (`convex/gravacoes/ai.ts:60-66`), então aparece.
- Evento criado por pessoa já nasce despublicado e com valor explícito: `EventoForm.tsx:72` (padrão `false`); a criação grava `publicadoNoSite ?? false` em `app/(ready)/calendario/page.tsx:217` e em `AgendaPanel.tsx:113`.
- Na edição, um evento sem o campo abre com o botão de publicar **ligado**: no calendário interno (`app/(ready)/calendario/page.tsx:477`, `?? true`, salvo em `:239`) e no painel Agenda (`convex/site/queries.ts:100`, `!== false`, levado ao formulário em `AgendaPanel.tsx:233` e salvo em `:99`). Quem só corrigiu título ou data de um evento da IA gravou `publicadoNoSite: true` sem escolher. Por isso, **`true` num evento da IA não prova que uma pessoa decidiu publicar**.
- Com valor explícito `false` nos eventos da IA, as duas telas passam a abrir com o botão desligado, sem alteração de código.
- `calendarioEventos` não tem índice por `origem` (`convex/schema.ts:940-941`); só `by_data` e `by_ministerio`.
- Auditoria funciona sem usuário logado: `getAuditActor` devolve ator vazio (`convex/_shared/auditHelpers.ts:88-90`) e `auditLogs.userId` é opcional (`convex/schema.ts:408`). `createFieldAuditLogs` grava só campo, antes e depois; para registrar o motivo existe `createActionAuditLog(ctx, acao, tabela, id, { field, to })` (`auditHelpers.ts:137-157`).
- O evento criado pela IA nasce sem registro de criação (`convex/gravacoes/ai.ts:60-66`); o criado por pessoa registra `CREATE` (`convex/calendario/mutations.ts:26`).
- A curadoria e o painel do membro escolhem gravações diferentes. `getGravacaoDoSite` pega o último sermão **PUBLICADO** com avisos (`convex/site/queries.ts:16-30`); `getLatestAvisos`, que alimenta o painel do membro, pega o último sermão com `iaStatus === "CONCLUIDO"`, em qualquer status (`convex/gravacoes/queries.ts:216-222`; mesma regra em `convex/gravacoes/avisosLeituras.ts:25-41`). Com o sermão do domingo em rascunho, o membro vê os avisos dele e a curadoria corrige os da semana anterior. Depois deste PR a curadoria serve só ao painel do membro, então precisa apontar para a mesma gravação.
- `AvisosCuradoria.tsx:64` chama `revalidarSite("avisos")` a cada salvar; depois deste PR isso revalida a home à toa. O comentário de `corrigirAvisosCulto` cita o site e `public/avisos.ts` (`convex/gravacoes/mutations.ts:139-143`).
- A agenda pública mostra título e descrição do evento (`convex/public/agenda.ts:111-112`; `features/site-publico/components/EventoLinha.tsx`).
- Produção (levantamento de 28/11): dois eventos `aviso-ia` no ar, um deles duplicando um evento digitado e com texto desatualizado.

### Abordagem

Gravar o valor em vez de criar regra de leitura. Com `publicadoNoSite: false` explícito no evento da IA, a agenda pública, o painel Agenda e o calendário interno já se comportam certo, sem caso especial por `origem` em três lugares. O custo é uma correção única nos eventos antigos, rodada em produção com OK do André.

Alternativa descartada: esconder por `origem === "aviso-ia"` em `convex/public/agenda.ts`. Dispensa a correção de dado, mas o painel Agenda continuaria mostrando esses eventos como "visível" e a edição no calendário interno os publicaria sem a pessoa perceber (`?? true`), a menos que as outras duas telas também ganhassem a mesma regra.

### Comportamento esperado

- Home: sem a seção "Avisos do último culto". As outras seções não mudam.
- `api.public.avisos.listUltimoCulto` deixa de existir.
- Evento criado pela IA a partir do deploy: nasce com `publicadoNoSite: false`. Aparece no calendário interno; não aparece em `/agenda` nem na agenda resumida da home.
- Eventos da IA já existentes, futuros e passados: a correção despublica todos os que não estão com `false`, inclusive os que estão com `true` (ver o fato acima; é a decisão 10, recomendação A). Os passados entram porque, sem o campo, abrem no calendário interno com o botão de publicar ligado e seriam republicados ao ganhar data futura. Cada alteração gera registro de auditoria.
- Evento criado por pessoa não é tocado e continua aparecendo quando publicado.
- Depois da correção, uma pessoa pode republicar um evento da IA pelo painel Agenda ou pelo calendário; a partir daí `true` é escolha dela e o evento aparece na agenda pública com o título e a descrição que tem (texto da IA, se ela não editar). Decidido: aceito, porque a pessoa vê o texto no formulário ao ligar o botão.
- A aba Avisos de `/admin/site-publico` passa a mostrar a mesma gravação que o painel do membro mostra (último sermão com IA concluída e avisos, publicado ou não).
- Evento criado pela IA passa a ter registro de criação na auditoria.
- Avisos no painel do membro e na tela da gravação: sem mudança. A aba Avisos de `/admin/site-publico` continua editando os mesmos avisos; só os textos que falam em "site" mudam.

### Arquivos a criar/modificar

| Arquivo | Ação | Descrição |
|---|---|---|
| `app/(public)/(site)/page.tsx:4, 11, 37-38, 49, 159-174` | Modificar | Remover import, chamada, `temAvisos` e a seção de avisos |
| `features/site-publico/lib/data.ts:133-147` | Modificar | Remover `getAvisosUltimoCulto` e o import do tipo |
| `convex/public/avisos.ts` | Remover | Query pública `listUltimoCulto` e tipos |
| `convex/_generated/api.d.ts` | Regenerar | Rodar `npx convex codegen` depois de remover `convex/public/avisos.ts` e commitar o arquivo; sem isso a checagem de tipos do `next build` falha (`:156`, `:335`) |
| `features/site-publico/components/AvisoCard.tsx` | Remover | Fica sem uso |
| `convex/gravacoes/ai.ts:60-66` | Modificar | Incluir `publicadoNoSite: false` no insert de `createEventosFromAvisos` e registrar `createActionAuditLog(ctx, "CREATE", "calendarioEventos", id)` |
| `convex/gravacoes/migrations.ts` | Modificar | `internalMutation` nova `despublicarEventosAvisoIa({ aplicar?: boolean, ids?: Id<"calendarioEventos">[] })`. Usa `hoje = getSaoPauloDateString()` (o mesmo valor de `convex/public/agenda.ts:56`) só para marcar quais eventos já passaram. Lê `calendarioEventos` inteira pelo índice `by_data` e seleciona em memória **todos** os de `origem === "aviso-ia"`, de qualquer data, e devolve a lista com id, título, data, `passado` e o valor atual de `publicadoNoSite`. Com `aplicar: true`, grava `publicadoNoSite: false` nos que não estão com `false` (em todos, ou só nos `ids` informados) e, para cada um, chama `createFieldAuditLogs(ctx, antes, depois, "calendarioEventos")` e `createActionAuditLog` com motivo fixo ("correção em lote #382, linha de comando"). Ids de evento de pessoa ou inexistente são ignorados (um evento da IA passado informado em `ids` é alterado) |
| `features/site-publico/components/paineis/AvisosPanel.tsx:18-19, 25-32` | Modificar | Trocar o comentário e o parágrafo: os avisos do culto não aparecem mais no site; a correção vale para o painel dos membros |
| `features/site-publico/components/AvisosCuradoria.tsx:64, 89, 157` | Modificar | `:64`: remover a chamada `revalidarSite("avisos")` (e o import, se ficar sem uso). `:89`: "(não aparece no site)" vira texto que não cita o site (ex.: "(contato não é exibido)"). `:157`: "só deixa de aparecer no site depois de salvar" vira "só sai depois de salvar" |
| `convex/site/queries.ts:6-30` | Modificar | `getGravacaoDoSite` passa a usar o critério de `getLatestAvisos` (`tipo === "SERMAO"`, `iaStatus === "CONCLUIDO"`, avisos não vazios, sem exigir `PUBLICADO`), mantendo o teto de 40 documentos; atualizar o comentário, que deixa de citar `public/avisos.ts:listUltimoCulto` e o bloco "Esta semana" |
| `convex/gravacoes/mutations.ts:139-143` | Modificar | Só o comentário de `corrigirAvisosCulto`: deixa de citar o site e `public/avisos.ts` |
| `shared/components/layout/DevContext.tsx` (`:268`, entrada `/` `:1344-1366`, entrada `/admin/site-publico/avisos` `:1669-1686`) | Modificar | Tirar `AvisoCard` e `listUltimoCulto` da entrada `/`; nota de que evento `aviso-ia` nasce despublicado; na entrada da curadoria, trocar "gravacao que alimenta 'Esta semana'" e "Avisos do site = iaAvisos…" por texto que diga que os avisos não vão mais ao site |
| `convex/public/__tests__/agendaAvisoIa.integration.test.ts` | Criar | Ver testes |

Não mexer: `convex/public/agenda.ts`, `getAgendaAdmin` em `convex/site/queries.ts`, `app/(ready)/calendario/page.tsx`, `getLatestAvisos`, as rotas de revalidação (a entrada `avisos` de `app/api/site-publico/revalidate/route.ts:14` e a tag em `revalidate-diario/route.ts:17` ficam sem efeito), `landing.css`.

Sobre a correção: sem índice por `origem`, a leitura é a tabela inteira pelo índice `by_data` e a seleção é em memória, sem `.filter()` de banco. Volume (estimado, não medido em produção): ordem de centenas de eventos no total; a função roda só por linha de comando, uma ou duas vezes, e cabe folgado no limite de uma transação. Eventos passados entram na correção porque a agenda pública não os mostra, mas o formulário de edição os abre ligados (`?? true`) e mudar a data para o futuro os publicaria sem escolha.

### Testes (Vitest, convex-test)

`convex/public/__tests__/agendaAvisoIa.integration.test.ts`:

- `createEventosFromAvisos` com um aviso datado no futuro: o evento criado tem `origem: "aviso-ia"` e `publicadoNoSite: false`, e não aparece em `api.public.agenda.list`.
- Evento de pessoa com `publicadoNoSite: true` aparece em `api.public.agenda.list`.
- `despublicarEventosAvisoIa` sem `aplicar`: devolve os eventos `aviso-ia`, futuros e passados, com o valor atual (sem o campo, com `true`, com `false`) e a marca `passado`, e não grava nada; evento de pessoa não entra na lista.
- `despublicarEventosAvisoIa` com `aplicar: true`: os eventos `aviso-ia` sem o campo e com `true`, futuros e passados, passam a `false` e somem da agenda pública; evento de pessoa publicado continua aparecendo; há um registro em `auditLogs` para cada evento alterado e nenhum para o que já estava `false`.
- Com `aplicar: true` e `ids`: só os eventos informados mudam.
- Com `ids` contendo evento de pessoa ou id inexistente: ignorados; evento da IA passado informado em `ids` é alterado.
- Segunda aplicação seguida: nada gravado e nenhum registro de auditoria novo.
- Antes da correção, `api.public.agenda.list` traz o evento da IA de hoje e não traz o de vários dias iniciado ontem; a correção cobre os dois (o passado aparece na simulação com `passado: true`).
- Evento `aviso-ia` passado sem o campo vira `false`, com registro de campo e de motivo; passado já com `true` também vira `false` (decisão 10); passado já `false` não gera registro.
- Evento passado corrigido, com a data mudada para o futuro por `calendario.mutations.update`, continua `false` e fora da agenda pública (controle: sem a correção, o mesmo evento passa a aparecer).
- Auditoria da correção: por evento alterado, um registro de campo `publicadoNoSite` com `to: false` e um registro com o motivo.
- `createEventosFromAvisos` gera registro `CREATE` em `auditLogs`.
- Dedup depois da correção: `createEventosFromAvisos` com aviso de mesmo título e data não cria segundo evento e o existente continua `false`.
- `calendario.mutations.update` sem `publicadoNoSite` num evento corrigido: continua `false`.
- Republicação: `calendario.mutations.update` com `publicadoNoSite: true` num evento `aviso-ia` faz o evento voltar a aparecer em `api.public.agenda.list`.
- `site.queries.getAgendaAdmin`: evento novo da IA vem com `statusSite: "oculto"`.
- `getGravacaoDoSite` e `getLatestAvisos` devolvem a mesma gravação quando o último sermão processado está em rascunho.

`convex/gravacoes/__tests__/avisosDedup.test.ts` não muda.

### Critérios de verificação

1. `npm test` e `npm run lint` passam.
2. `grep -rn "listUltimoCulto\|getAvisosUltimoCulto\|AvisoCard\|public/avisos" features/site-publico "app/(public)" convex/public convex/site convex/_generated` não devolve nada. (O `AvisoCard` local de `features/avisos/` fica e está fora do grep.) `npm run build` passa.
3. `curl -s <prod>/ | grep -c "Avisos do último culto"` devolve `0`.
4. Depois do deploy e da correção: `npx convex run public/agenda:list '{}' --prod` não traz nenhum dos ids listados pela simulação da correção; os eventos digitados pela secretaria continuam na lista. Uma segunda simulação mostra todos os eventos `aviso-ia` com `publicadoNoSite: false`. Repetir a simulação alguns dias depois: um formulário de edição que estava aberto antes da correção guarda o valor antigo e, se for salvo depois, regrava `true` (`calendario/page.tsx:477, 239`; `AgendaPanel.tsx:233, 99`). Se aparecer algum, corrigir só aquele com `"ids"`; não reaplicar em todos.
5. `/agenda` e a agenda resumida da home sem os dois eventos da IA apontados no levantamento; evento publicado por pessoa presente.
6. Painel `/admin/site-publico/agenda`: os eventos da IA aparecem como "oculto". Calendário interno: os eventos continuam lá.
7. Home a 390px e 1280px sem a seção e sem espaço sobrando.

### Deploy e dado em produção (cada passo com OK do André)

1. Merge: a Vercel publica o frontend; a seção de avisos some da home. (Se o Convex for publicado antes, a home antiga trata o erro da query e esconde a seção sozinha.)
2. `npx convex deploy`: eventos novos da IA nascem despublicados; a query pública de avisos sai do ar.
3. Simulação: `npx convex run gravacoes/migrations:despublicarEventosAvisoIa --prod`. Devolve todos os eventos da IA, futuros e passados (campo `passado`), com o valor atual de `publicadoNoSite`. Conferir a lista.
4. Aplicar: `npx convex run gravacoes/migrations:despublicarEventosAvisoIa '{"aplicar":true}' --prod`. Grava `publicadoNoSite: false` em todos os listados que não estão com `false` (decisão 10, recomendação A) e registra auditoria; nada é apagado. **Rodar `aplicar` uma vez só.** Depois disso, só a simulação (para conferir) e `"ids"` para casos pontuais: uma segunda aplicação sem `ids` despublicaria eventos que uma pessoa republicou de propósito no painel Agenda. Se a decisão 10 for B, o mesmo comando recebe `"ids"` com os eventos escolhidos.
5. A agenda pública tem cache de 15 min (`features/site-publico/lib/data.ts:50`). Para valer na hora, salvar qualquer evento no painel Agenda (dispara a revalidação) ou esperar.

Entre os passos 2 e 4 os eventos antigos da IA continuam no ar.

### Riscos

- A correção roda pela linha de comando, sem usuário logado: os registros de auditoria saem sem autor (ator vazio). O registro de motivo liga cada mudança à #382.
- A correção toca também os eventos `aviso-ia` passados (sem o campo ou com `true`): a lista da simulação fica maior que a agenda atual, e vários itens serão eventos antigos que ninguém mais vê. É o preço de não deixar um evento antigo ser republicado ao ganhar data futura (`calendario/page.tsx:477`).
- Mudar o critério de `getGravacaoDoSite` faz a curadoria editar avisos de um sermão ainda em rascunho. É o que o membro já vê hoje no painel.
- Um evento da IA que uma pessoa de fato quis publicar também é despublicado pela correção (não há como distinguir pelo dado). A pessoa republica no painel Agenda; a lista da simulação mostra quais estavam com `true`.
- O PRD `confirmar-eventos-avisos-ia.md` (#257) propõe que o pipeline pare de criar eventos. Este PR não conflita: enquanto a criação automática existir, o evento nasce despublicado.
- O mapa fixo de contatos com WhatsApp fictício em `convex/gravacoes/aiAction.ts:304-307` continua lá. Fora de escopo; registrar em issue própria.

---

## PR 3 — Textos do site público (#381)

### Escopo

Tirar das páginas do site (`app/(public)/(site)/`), do rodapé, do JSON-LD e da imagem de compartilhamento a prosa escrita por IA. Frontend e conteúdo; no Convex, só a frase fixa de uma correção de dados antiga.

Critério aplicado a cada texto:

| Tipo | O que acontece |
|---|---|
| Título de efeito, tagline, subtítulo, parágrafo, descrição | Sai |
| Dado factual (nome, endereço, horário, contatos, dados bancários, denominação) | Fica |
| Rótulo de navegação e título de página ("Agenda", "Visite", "Ver tudo →") | Fica |
| Mensagem funcional (estado vazio, erro, confirmação de envio, estado do culto, rótulo de campo e botão) | Fica (decisão 1) |
| Texto com função legal (política de privacidade, consentimento) | Fica até haver texto revisado (decisão 2) |

Fora deste PR: as telas públicas de entrada do sistema e as ferramentas (`/signin`, `/esqueci-senha`, `/convite`, `/ativar`, `/comprovante`, `/inscricao`, `/subir-audio`, `/retiro`, `/acervo`, `/livro`, `/treinamento/mesa-de-som`, `/culto`, `/g`, `/convidado`) e a página 404 (decisão 3).

### Fatos conferidos

- Título da home: `app/(public)/(site)/page.tsx:45` usa `textos.heroTitulo || SITE_TEXTOS_DEFAULTS.heroTitulo`. O padrão do código é a frase a remover (`features/site-publico/lib/igreja.ts:25`). **Em produção a mesma frase está gravada no banco** (`site.heroTitulo`, salva pelo painel em 01/07/2026). Trocar só o padrão do código não muda a home: é preciso limpar o valor no banco.
- Subtítulo: em produção `site.heroSub` é `" "` (um espaço). Como espaço é verdadeiro no `||`, a tagline padrão (`igreja.ts:26`) não aparece hoje, e a home renderiza um parágrafo vazio. Não há `trim` no formulário, no schema (`features/site-publico/lib/validations.ts:29-32`) nem na mutation.
- Salvar o campo vazio pelo painel funciona: `updateTextosSite` grava `""` (`convex/preferencias/mutations.ts:168-190`) e a home cai no padrão.
- A frase se repete, fixa no código, em: rodapé (`SiteFooter.tsx:26-28`), JSON-LD (`seo.ts:9-10`, usado em `:29`), imagem de compartilhamento (`opengraph-image.tsx:43-44`) e `IGREJA_DEFAULTS.descricao` (`igreja.ts:8`, sem nenhum uso).
- `igreja.descricao` (banco) não é exibido em rota pública; só no formulário do admin (`InformacoesSiteForm.tsx:53, 94-95`). A query pública `getIgrejaInfo` o devolve (`convex/preferencias/queries.ts:4-36`).
- A mesma frase está fixa na correção de dados `corrigirIgrejaInfo` (`convex/preferencias/migrations.ts:64-65`): se alguém rodar essa correção de novo, a frase volta para `igreja.descricao`. Essa correção grava por cima do que houver, sem auditoria (`:78-87`).
- O layout foi desenhado para os textos que saem: o `h1` do hero tem `max-width: 16ch` (`app/(public)/landing.css:809`), então "Igreja Presbiteriana do Caminho" quebra em três linhas; cada atalho tem padding pensado para duas linhas (`:949-952`); a coluna da marca no rodapé fica só com o logo.
- Rodapé e `/visite` leem endereço e horário do banco (`visite/page.tsx:19-22`); metadata, imagem de compartilhamento e JSON-LD usam valores fixos do código.
- `getTextosSite` sempre devolve string (`convex/preferencias/queries.ts:46`) e o erro vira `{}` (`features/site-publico/lib/data.ts`), mas a home não tem tratamento de erro: um `trim` em valor não-string derrubaria a página.
- `/trajetoria` é uma página "em construção", fora do menu e do rodapé, presente só no sitemap (`app/sitemap.ts:9`).
- `CeiaQuote.tsx` e `content/visite.mdx` só são usados por `/visite`.
- Não existe pasta de testes em `features/site-publico/`.

### Título da home: código e banco

- **Código**: nova função pura `resolverTextosHero(textos)` em `features/site-publico/lib/igreja.ts`, que normaliza cada valor com `String(valor ?? "").trim()` (aguenta `null` e não-string) e devolve `{ titulo, sub, tituloPadrao }`. Sem título no banco, `titulo` é o nome da igreja (`IGREJA_SEO.nome`) e `tituloPadrao` é `true`. Sem subtítulo no banco, `sub` é vazio e o parágrafo não é renderizado. `SITE_TEXTOS_DEFAULTS` deixa de existir.
- **Banco (produção, com OK do André, depois do deploy do frontend)**: limpar "Título do hero" em `/admin/site-publico/textos` e salvar. A partir daí a home mostra o nome da igreja. O painel continua servindo para uma pessoa escrever um título próprio quando quiser.
- Se o campo for limpo antes do deploy, a home continua com a frase (padrão antigo do código). Por isso a ordem: deploy, depois limpar.

### Bloco a bloco: o que sai e o que fica no lugar

**Global**

| Bloco | Hoje | Depois |
|---|---|---|
| Rodapé, coluna da marca (`SiteFooter.tsx:26-28`) | Logo + frase "Uma comunidade bíblica…" | Só o logo |
| Rodapé, Tradição (`SiteFooter.tsx:52`) | "Presbiteriana reformada. Alinhados à Confissão de Fé de Westminster (1647)." | Sai. Fica "Denominação: Igreja Presbiteriana do Brasil." (`:54`), dado factual (decisão 8) |
| Rodapé, Contato, Dízimos e ofertas, links | Dados e rótulos | Ficam |
| JSON-LD (`seo.ts:9-10, 29`) | `description` com a frase | Sem `description`. Nome, endereço, e-mail, redes e horário ficam |
| Imagem de compartilhamento (`opengraph-image.tsx:31, 43-44, 57`) | Linha "Igreja Presbiteriana do Caminho · São Paulo", frase em destaque, "Presbiteriana reformada · Westminster, 1647" | "São Paulo" no topo, nome da igreja em destaque, "Domingos · 10h · Rua Pedra Azul, 674A — Vila Mariana" embaixo (decisão 7) |
| `app/layout.tsx:32-33`, `public/manifest.json` | "IPC", nome da igreja | Ficam (nome) |
| Cabeçalho e menu | Rótulos | Ficam |

**Home (`/`), como fica**

1. Linha de apoio: "São Paulo" quando o título é o nome da igreja; "Igreja Presbiteriana do Caminho · São Paulo" quando uma pessoa escreveu um título no painel.
2. Título: nome da igreja (ou o título escrito por uma pessoa no painel).
3. Subtítulo: nada (aparece só se uma pessoa preencher no painel).
4. Próximo culto com contagem regressiva. No domingo, durante o culto, a linha "Estamos reunidos agora — venha como está" vira "Culto em andamento" (`CultoCountdown.tsx:92`): texto de estado, tratado como mensagem funcional, sem frase de efeito.
5. Botões "Quero conhecer →" e "Sou membro" (navegação).
6. Agenda resumida, com "Ver tudo →".
7. Atalhos "Agenda →", "Visite →", "Inscrições →" com o contador de abertas. As três frases de descrição (`page.tsx:115, 119, 126`) saem; nada no lugar.
8. Inscrições abertas (quando houver).
9. Avisos do último culto: já removido no PR 2.

Metadata da home: título fica; a descrição passa de frase livre a dados ("Igreja Presbiteriana do Caminho. Culto aos domingos, 10h. Rua Pedra Azul, 674A — Vila Mariana, São Paulo, SP."), montada a partir de `IGREJA_DEFAULTS` (decisão 7).

**Visite (`/visite`), como fica**

1. Linha de apoio "Igreja Presbiteriana do Caminho · São Paulo".
2. Título "Visite".
3. Quando: horário do culto.
4. Onde: endereço e "Ver no mapa →".

Saem, sem nada no lugar: o subtítulo "Estamos esperando você." (`:30-32`), a seção "O que esperar" com três parágrafos (`content/visite.mdx`, `:57`) e a citação sobre a Ceia (`:59-62`). A descrição de metadata sai.

**Demais páginas do site**

| Página | Sai | Fica |
|---|---|---|
| `/agenda` | Subtítulo "Cultos, encontros e eventos da nossa comunidade." (`:24`); descrição de metadata (`:8`) | Linha de apoio, título, filtros, lista, "Nenhum evento programado." |
| `/inscricoes` | Subtítulo "Retiros, cursos e atividades com inscrição aberta." (`:34`); descrição de metadata (`:13-14`) | Linha de apoio, título, cards, mensagem de lista vazia |
| `/inscricoes/[slug]` | Nada | Formulário, confirmação, consentimento (decisões 1 e 2) |
| `/privacidade` | Nada neste PR (decisão 2) | Tudo |
| `/trajetoria` | A rota inteira (decisão 4) | Passa a dar 404, como `/quem-somos` |

Páginas sem descrição própria herdam a descrição da raiz, que é só o nome da igreja (`app/layout.tsx:33`).

### Arquivos a criar/modificar

| Arquivo | Ação | Descrição |
|---|---|---|
| `features/site-publico/lib/igreja.ts:8, 22-27` | Modificar | Remover `descricao` de `IGREJA_DEFAULTS`; trocar `SITE_TEXTOS_DEFAULTS` por `resolverTextosHero` |
| `features/site-publico/lib/seo.ts:9-10, 29` | Modificar | Remover `IGREJA_SEO.descricao` e o `description` do JSON-LD |
| `app/(public)/(site)/page.tsx:16, 18-22, 45-46, 65-67, 115, 119, 126` | Modificar | Descrição factual; usar `resolverTextosHero`; linha de apoio condicional; subtítulo só se houver; tirar as três descrições dos atalhos |
| `features/site-publico/components/SiteFooter.tsx:26-28, 52-53` | Modificar | Tirar a tagline e a frase de Westminster; ajustar a margem do parágrafo que fica |
| `app/(public)/opengraph-image.tsx:31, 43-44, 57` | Modificar | Textos conforme a tabela Global |
| `features/site-publico/components/CultoCountdown.tsx:92` | Modificar | "Culto em andamento" |
| `convex/preferencias/migrations.ts:49-51, 64-65` | Modificar | Em `corrigirIgrejaInfo`, remover a chave `"igreja.descricao"` do mapa `correto` (a correção deixa de tocar nesse campo: não devolve a frase nem apaga texto que uma pessoa escreva depois); ajustar o comentário que diz que os valores são os do rodapé |
| `app/(public)/landing.css` (`:809`, `:949-952`, coluna da marca do rodapé) | Modificar se os screenshots pedirem | Ajuste mínimo de largura do título, padding dos atalhos e coluna da marca; nada além do que os textos removidos deixaram torto |
| `app/(public)/(site)/agenda/page.tsx:8, 24` | Modificar | Tirar descrição e subtítulo |
| `app/(public)/(site)/inscricoes/page.tsx:13-14, 34` | Modificar | Tirar descrição e subtítulo |
| `app/(public)/(site)/visite/page.tsx:2, 4, 10-11, 30-32, 57-62` | Modificar | Tirar imports, descrição, subtítulo, `<Conteudo />` e `<CeiaQuote>` |
| `content/visite.mdx` | Remover | Fica sem uso |
| `features/site-publico/components/CeiaQuote.tsx` | Remover | Fica sem uso |
| `app/(public)/(site)/trajetoria/page.tsx`, `content/trajetoria.mdx` | Remover | Se a decisão 4 for sim |
| `app/sitemap.ts:9` | Modificar | Tirar `/trajetoria` (decisão 4) |
| `shared/components/layout/DevContext.tsx` (`/` `:1344-1366`, `/trajetoria` `:1369-1373`, `/visite` `:1391-1398`, `/admin/site-publico/textos` `:1701`) | Modificar | Atualizar arquivos e notas; remover a entrada `/trajetoria`; na entrada de textos, trocar "fallback SITE_TEXTOS_DEFAULTS" por "fallback = nome da igreja (`resolverTextosHero`)" |
| `features/site-publico/lib/__tests__/igreja.test.ts` | Criar | Ver testes |
| `features/site-publico/lib/__tests__/seo.test.ts` | Criar | Ver testes |

Não mexer: `middleware.ts` (`/trajetoria` segue na lista pública só para dar 404, como `/quem-somos`), `TextosSiteForm.tsx`, `InformacoesSiteForm.tsx`, `convex/preferencias/queries.ts` e `mutations.ts`, `app/not-found.tsx`, `content/privacidade.mdx`, `InscricaoForm.tsx`.

### Testes (Vitest)

- `igreja.test.ts`, `resolverTextosHero`:
  - `{}` devolve o nome da igreja, `sub` vazio e `tituloPadrao: true`.
  - `{ heroTitulo: "", heroSub: " " }` devolve o mesmo (o caso de produção depois da limpeza).
  - `{ heroTitulo: "   " }` devolve o nome da igreja.
  - `{ heroTitulo: "Título escrito", heroSub: "Sub" }` devolve os dois e `tituloPadrao: false`.
  - `{ heroTitulo: null }` (valor não-string) devolve o nome da igreja, sem lançar erro.
  - `{ heroTitulo: "  Título  " }` devolve o título aparado.
  - `{ heroTitulo: "Título", heroSub: "   " }` devolve o título e `sub` vazio.
- `seo.test.ts`: `churchJsonLd()` não tem a chave `description` e mantém `name` e `address`.
- Descrição da metadata da home: exportar o texto como constante de `igreja.ts` (montada com `IGREJA_DEFAULTS`) e testar que contém o horário e o endereço.
- `convex/preferencias/__tests__/` (criar ou usar o existente): `corrigirIgrejaInfo` não altera `igreja.descricao` já preenchida.
- `app/sitemap.ts`: a lista devolvida não contém `/trajetoria` (teste com `getInscricoesAtivas` simulada, ou conferência por `curl` no critério 6 se o mock custar mais que o teste vale).
- Não há teste de componente no projeto: a cobertura visual é por screenshot (critério 9).

### Critérios de verificação

1. `npm test`, `npm run lint` e `npm run build` passam (o build pega import de MDX removido).
2. `grep -rn "comunidade bíblica de discipulado\|Pequena por escolha\|Westminster\|Estamos esperando\|venha como está" app features content public convex --include=*.ts --include=*.tsx --include=*.mdx --include=*.json` não devolve nada.
3. Depois do deploy **e** da limpeza do campo em produção: `curl -s <prod>/ | grep -c "comunidade bíblica de discipulado"` devolve `0`; o `<h1>` da home é "Igreja Presbiteriana do Caminho".
4. `curl -s <prod>/ | grep -o 'application/ld+json">[^<]*'` não contém `"description"`.
5. `curl -s <prod>/visite` não contém "O que esperar" nem "Ceia"; contém o endereço e o horário.
6. `curl -s -o /dev/null -w "%{http_code}" <prod>/trajetoria` devolve `404`; `<prod>/sitemap.xml` não lista `/trajetoria`.
7. `<prod>/opengraph-image` aberto no navegador: nome da igreja em destaque, sem a frase.
8. `npx convex run preferencias/queries:getTextosSite --prod` devolve `heroTitulo` vazio; `getIgrejaInfo` devolve `descricao` vazia. Repetir alguns dias depois da limpeza: uma aba do painel de textos aberta antes da limpeza envia o valor antigo ao salvar (`TextosSiteForm.tsx:26`) e devolveria a frase ao banco.
9. Screenshots a 390px e 1280px: home em três estados (com agenda e inscrições; sem inscrições abertas; durante o culto, com "Culto em andamento"), `/visite`, `/agenda`, `/inscricoes` e rodapé. Sem bloco vazio, sem título duplicado, título do hero sem quebra feia, atalhos alinhados sem a linha de descrição.
10. Reconferir contra `dados.json` (`a == "Site público"`): toda linha `ia-*` das rotas deste PR ou saiu ou se enquadra em uma das categorias que ficam.

### Deploy e dado em produção

- **Frontend**: Vercel, no merge. **Convex**: o PR não muda nenhuma função usada pelo site; a única alteração em `convex/` é tirar um campo de uma correção de dados que não é executada. Não exige deploy próprio; entra no próximo `npx convex deploy`.
- **Dado em produção (com OK do André, depois do deploy)**:
  1. `/admin/site-publico/textos`: limpar "Título do hero" e salvar (grava `site.heroTitulo = ""`). O painel já dispara a revalidação da home.
  2. `/admin/site-publico/informacoes`: limpar "Descrição curta" e salvar (grava `igreja.descricao = ""`). Não muda nada visível; tira a frase da resposta da query pública.
- Os dois passos podem ser feitos pelo próprio André no painel; ficam registrados na auditoria com o usuário dele.

### Riscos

- Sem o passo 1 em produção, a home continua com a frase. É o único ponto em que o PR sozinho não resolve.
- Home sem frase de efeito e sem descrições nos atalhos fica mais seca. A memória do projeto registra que tela "funcional mas genérica" é rejeitada: conferir os screenshots antes de pedir aprovação.
- A imagem de compartilhamento fica em cache nos aplicativos de mensagem por tempo indeterminado; links já enviados podem continuar mostrando a imagem antiga.
- Horário e endereço passam a aparecer fixos em mais dois lugares (descrição da home e imagem de compartilhamento), além do JSON-LD. Se o endereço mudar no painel, rodapé e `/visite` acompanham; esses três, não, até alguém mudar o código.
- `/visite` fica curta (título, dois dados e rodapé) e a home sem inscrições abertas fica com hero e três atalhos. É consequência do pedido; os screenshots mostram ao André antes do merge.
- Buscadores podem levar dias para trocar a descrição exibida.

---

## Ordem de Implementação

1. André responde as decisões abaixo: 5, 6 e 9 travam o PR 1; 10 trava só o passo de aplicar a correção do PR 2 (o código atende A e B); 1, 2, 3, 4, 7 e 8 travam o PR 3.
2. PR 1: worktree `../ipc-resumos-gravacoes`, ramo `feature/resumos-gravacoes`. Testes, lint, PR vinculado à #383.
3. PR 2: worktree `../ipc-avisos-ia-site`, ramo `feature/avisos-ia-site`. Pode ser aberto em paralelo ao PR 1 (não toca `schema.ts` nem arquivos em comum além do `DevContext.tsx`). PR vinculado à #382.
4. Integrar PR 1 e PR 2 no main, um de cada vez, com rebase e `merge --ff-only`.
5. Um único `npx convex deploy` cobre os PRs 1 e 2 (OK do André), seguido da correção dos eventos (simulação, depois aplicação conforme a decisão 10).
6. PR 3: worktree `../ipc-textos-site`, ramo `feature/textos-site`, criado a partir do main já com o PR 2. PR vinculado à #381.
7. Merge do PR 3, deploy da Vercel, limpeza dos dois campos em produção.
8. Mover este PRD para `docs/implementations/ready/`.

## Pendências fora de escopo

Registradas aqui; nenhuma issue aberta agora.

- A aba Avisos continua no hub `/admin/site-publico` e exige `site_publico:manage` (`convex/gravacoes/mutations.ts:160`), embora depois do PR 2 não afete mais o site. O subtítulo do hub diz que tudo que aparece no site é mantido ali (`app/(ready)/admin/site-publico/page.tsx:37`). Mover a aba muda permissão e navegação.
- Mapa fixo de contatos com WhatsApp fictício no pipeline (`convex/gravacoes/aiAction.ts:304-307`).
- Acesso de membros a gravações que ainda não foram publicadas, nas queries de lista e de detalhe: rever em issue própria, sem detalhe (repositório público).
- `#257` (confirmar eventos da IA antes de salvar) continua aberta e independente.

## Achados da crítica não aceitos

Nenhum. Dois achados ofereciam duas correções e o plano ficou com a mais barata:

- Eventos da IA passados (rodada 2, B2): a primeira versão só registrava em Riscos do PR 2. No code review do PR 2 isso mudou: a correção passou a cobrir também os passados, lendo a tabela inteira por `by_data` (não há índice por `origem`; ver "Sobre a correção"), porque um evento passado sem o campo seria republicado ao ganhar data futura.
- Endereço e horário fixos na metadata (rodada 2, B11): registrado em Riscos do PR 3, em vez de a descrição da home ler o banco.

## Decisões para o André

**Respondidas em 28/11/2026: "sim para todos" — vale a recomendação de cada item abaixo.**

Só o que o brief não decidiu. Cada uma com a recomendação.

1. **Mensagens funcionais do site** (lista vazia, erro, confirmação de inscrição, rótulos de campo e botão) foram escritas por IA no código. Ficam? **Recomendo: sim.** Sem elas o visitante não sabe o que aconteceu; não são texto em nome da igreja.
2. **Política de privacidade e frase de consentimento dos formulários**: (A) manter até haver texto revisado por uma pessoa, (B) tirar a página e o link, (C) trocar por um texto mínimo. **Recomendo: A.** O formulário pede consentimento "conforme a Política de Privacidade"; tirar a página deixa o consentimento apontando para nada, e um texto mínimo novo seria outra vez texto de IA.
3. **Telas públicas de entrada do sistema e ferramentas** (`/signin`, `/esqueci-senha`, `/convite`, `/ativar`, `/comprovante`, `/inscricao`, `/subir-audio`, `/retiro`, `/acervo`, `/livro`, `/treinamento/mesa-de-som`, `/culto`) entram na limpeza? **Recomendo: não.** São telas de uso (rótulos, instruções, erros), não apresentação da igreja. Se quiser rever alguma (as lições da mesa de som são o maior bloco de prosa), vira issue própria.
4. **`/trajetoria`** (página "em construção" publicada, fora do menu): remover a rota, como foi feito com `/quem-somos`? **Recomendo: sim.**
5. **O que a IA continua gerando nas gravações**:
   - 5a. Título, pregador, passagem e tags continuam sendo preenchidos pela IA? **Recomendo: sim.** O pedido citou resumos; sem título a gravação fica sem nome.
   - 5b. Parar de gerar: (A) só resumo e descrição, ou (B) também tema central, pontos-chave, aplicações, frases e descrições para redes sociais? **Recomendo: A.** O restante só aparece na tela do admin e não é publicado sozinho.
   - 5c. Os avisos continuam sendo extraídos (alimentam o painel do membro e o calendário interno)? **Recomendo: sim.**
6. **Tela de edição do admin** (`/gravacoes/[id]/admin`): os campos de resumo e descrição guardados continuam visíveis ali? **Recomendo: sim.** É onde a revisão futura vai acontecer; some para membros e para o público. Quem abre essa tela (`gravacoes:update` ou `gravacoes:process_ai`) continua recebendo também a transcrição e a análise.
7. **Metadata e imagem de compartilhamento**: (A) texto factual montado com nome, horário e endereço, ou (B) nenhuma descrição e imagem só com o nome? **Recomendo: A.**
8. **Rodapé, bloco Tradição**: tirar "Presbiteriana reformada. Alinhados à Confissão de Fé de Westminster (1647)." e manter "Denominação: Igreja Presbiteriana do Brasil."? **Recomendo: sim.** A primeira é afirmação doutrinária redigida por IA; a segunda é dado.
9. **Resumo digitado por uma pessoa** em gravação que nunca passou pela IA também some das telas? **Recomendo: sim.** Não há marca confiável de quem escreveu cada resumo, e separar os casos exigiria regra nova.
10. **Eventos da IA que já estão com `publicadoNoSite: true` em produção.** Esse valor pode ter sido gravado só porque alguém editou título ou data (o formulário abre com o botão de publicar ligado). (A) Despublicar todos os de origem `aviso-ia`; uma pessoa republica no painel Agenda os que quiser. (B) Decidir um a um pela lista da simulação. **Recomendo: A.** Cumpre o aceite da #382 sem depender de adivinhar a intenção de cada edição, e republicar é um clique.
