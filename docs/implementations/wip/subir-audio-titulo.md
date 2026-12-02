# Título obrigatório no link público de envio de áudio (#390)

## Escopo
No `/subir-audio`, o voluntário passa a informar um texto obrigatório: a passagem bíblica (sermão) ou o título (demais tipos). O servidor recusa o envio sem ele. O voluntário também escolhe a data do culto (decisão do André em 02/12/2026: "sim" para "o voluntário escolhe a data do culto, já preenchida com a de hoje"), em vez de a gravação sempre levar a data do envio. Motivo: a IA que preenchia título e passagem saiu em 02/12 (#388) e hoje o rascunho nasce com `"<Tipo> — dd/MM/yyyy"` (`convex/gravacoes/publicUpload.ts:72`).

## Modelos Afetados
| Tabela | Tipo de Mudança |
|--------|-----------------|
| `gravacoes` | Sem mudança de schema. `titulo` (`convex/schema.ts:238`) recebe o texto digitado; no sermão, `textoBase` (`convex/schema.ts:251`) também. `data` recebe a data escolhida pelo voluntário (antes, sempre a de hoje). |

`textoBase` é o campo de passagem do sistema: `/gravacoes/nova` ("Texto base / Passagem", `app/(ready)/gravacoes/nova/page.tsx:248`), edição (`app/(ready)/gravacoes/[id]/admin/page.tsx:148`) e `mutations.create` (`convex/gravacoes/mutations.ts:24`).

## Permissões
- Sem login; a barreira continua sendo o token do link (`tokenOk`, `publicUpload.ts:19-22`). Nada muda em RBAC.
- Repo público: nunca escrever o token em issue, PR, teste ou neste PRD.

## Tela (`features/gravacoes/components/SubirAudioForm.tsx`)
- Novo estado `titulo` (junto de `nome`/`observacao`, linhas 47-48) e novo bloco **logo depois de Categoria** (entre as linhas 245 e 247), porque o rótulo depende dela. Ordem final: arquivo, categoria, passagem/título, data, nome, observação.
- Rótulo e exemplo conforme `tipo`:
  - `SERMAO`: "Passagem bíblica", placeholder "Ex.: Romanos 8:28-30" (mesmo exemplo da edição, `admin/page.tsx:149`).
  - Demais: "Título", placeholder "Ex.: Estudo sobre oração".
- Sem "(opcional)" no rótulo; os outros dois campos já dizem "(opcional)" (linhas 248 e 259).
- `Input` do shadcn com `id="titulo"`, `maxLength={120}`, `autoComplete="off"`, `disabled={busy}`, `className="text-base md:text-sm"` (evita o zoom do iOS, como em `nova/page.tsx:232`). Largura total; nada novo lado a lado, cabe em 390px.
- Validação no cliente, **antes de comprimir** (início de `handleSubmit`, junto do teste de arquivo, linhas 67-70): `titulo.trim()` vazio → toast "Informe a passagem bíblica" ou "Informe o título" e não segue. O botão Enviar não fica desabilitado pelo campo vazio: o clique mostra o aviso e diz ao voluntário o que falta (botão cinza sem motivo foi apontado na revisão).
- Campo **Data** logo depois da passagem/título: `DatePickerBR` (`shared/components/ui/date-picker-br.tsx`, mesmo uso de `app/(ready)/gravacoes/nova/page.tsx:216-222`), valor inicial `hojeSaoPauloISO()` (`features/gravacoes/lib/rascunho.ts`, mesmo cálculo de `hojeBR` no servidor, para tela e servidor concordarem em qualquer fuso), `max` = hoje em São Paulo, `disabled={busy}`. O voluntário só muda se o culto não foi hoje. O envio publica a data que está na tela: quem abre no domingo e envia na segunda continua com a data do culto.
- Validação da data no cliente, antes de comprimir e junto das outras: `dataISOValida(data)` falso ou data posterior a hoje → toast "Informe uma data válida" e não segue.
- Trocar a categoria depois de digitar: **o texto fica**, só rótulo e placeholder mudam (um estado único). Quem corrige a categoria não perde o que digitou.
- `publicUpload.create` (linhas 94-100) passa a mandar `titulo: titulo.trim()`.
- "Enviar outro áudio" (linhas 153-159) também limpa `titulo` e volta `data` para hoje.
- Manter `useState` como o resto do formulário; migrar para React Hook Form seria refatoração fora do pedido.
- A observação (placeholder na linha 265) e o nome continuam iguais.

## Backend (`convex/gravacoes/publicUpload.ts`, `create`, linhas 45-82)
- Novo argumento obrigatório `titulo: v.string()` (args, linhas 46-52) e novo argumento obrigatório `data: v.string()` (data do culto, `yyyy-MM-dd`).
- Ordem das checagens: token (linha 54), URL do áudio (linha 59) e só então o texto. Token errado continua recusado sem revelar mais nada.
- `const titulo = args.titulo.trim()`:
  - vazio → `throw new Error("Informe a passagem bíblica")` no sermão, `"Informe o título"` nos demais;
  - `titulo.length > 120` → `throw new Error("Texto muito longo (máximo de 120 caracteres)")`.
- Data (checada depois do token, da URL do áudio e do texto): precisa ser `YYYY-MM-DD` de calendário real (função local `dataISOValida` no arquivo, mesma regra de `features/gravacoes/lib/rascunho.ts`) e não posterior a `hojeBR().iso` (hoje em São Paulo); senão `throw new Error("Data inválida")`. Grava a data recebida. Datas passadas são aceitas sem limite (cadastro de culto antigo).
- Teto de 120: é o único teto de título que o sistema já tem (`TITULO_MAX`, `features/gravacoes/lib/rascunho.ts:3`); `mutations.create` só exige não vazio (`mutations.ts:41-43`). Declarar a constante no próprio `publicUpload.ts` (convex não importa de `features/`).
- Insert (linhas 71-78): `titulo` = texto digitado; se `tipo === "SERMAO"`, também `textoBase` = mesmo texto; nos demais, `textoBase` não é gravado.
- `TIPO_LABEL` (linhas 12-17) e o `br` de `hojeBR()` (linha 63) deixam de ter uso: remover `TIPO_LABEL` e desestruturar só `iso`.
- **Publica direto** (decisão do André em 02/12/2026: "pode entrar direto, não como rascunho"): `status: "PUBLICADO"`, a mutation passa a se chamar `publicUpload.create` e grava log `CREATE` de origem, sem autor quando não há login (com sessão ativa, `getAuditActor` usa o usuário logado), com `field: "origem"` e `to: "link público de envio"`. A tela de sucesso diz "Gravação publicada para os membros". Quem tem o link publica para os membros e para o link de convidado (sermões).
- Inalterado: `tipo`, `descricao` com "Enviado por <nome>" e observação (linhas 64-69), sem agendamento.
- Atenção: em produção o Convex mascara a mensagem de `Error` simples ("Server Error"). Quem vê a mensagem em português é o voluntário pela validação da tela; a do servidor serve a quem chama direto e aos testes. Manter `Error`, como o restante do arquivo (linhas 55 e 60).

## Dado antigo e restante do fluxo
- Nenhuma migração. Rascunhos já criados ficam com o título automático e sem `textoBase`; a equipe ajusta na edição.
- `checkToken`, `getPublicAudioUploadUrl`, compressão, upload e a tela de sucesso não mudam.
- Efeito colateral bom: `textoBase` do sermão alimenta o filtro por livro (`extractBookName`, `shared/bible/data/books.ts:168`) e a busca (`convex/gravacoes/queries.ts:111`). Texto livre que não comece por nome de livro só fica fora do filtro; não quebra nada.

## Impacto em Shared
- [ ] Toca arquivos sensíveis? Não (sem `schema.ts`, sem `FileUpload.tsx`).
- [ ] Risco de regressão: só `/subir-audio`. Único chamador de `publicUpload.create` é `SubirAudioForm.tsx:94`.

## DevContext
Não existe entrada de `/subir-audio` no `CONTEXT_MAP` (só uma menção na nota de `/g/[token]`, `shared/components/layout/DevContext.tsx:335`), e o DevContext só é montado no layout autenticado (`app/(ready)/layout.tsx`). Recomendação: não criar entrada nesta mudança.

## Testes (`convex/gravacoes/__tests__/gravacoesIA.integration.test.ts`, bloco das linhas 155-180)
Ajustar o caso existente (linhas 160-166) para mandar `titulo` e `data` e criar, no mesmo `describe`:
1. Sermão com `"  Romanos 8:28-30  "` → `titulo` e `textoBase` iguais a `"Romanos 8:28-30"`; `PUBLICADO` com um log `CREATE` de origem "link público de envio", descrição "Enviado por Fulano. Culto de domingo", nada agendado.
2. `PALESTRA` com título → `titulo` gravado, `textoBase` indefinido.
3. `titulo: ""` e `titulo: "   "` → rejeita; nenhuma gravação criada.
4. Texto de 121 caracteres → rejeita; texto de exatamente 120 → aceita.
5. Token errado com título válido → rejeita com "Link invalido ou expirado"; nenhuma gravação criada.
6. Data escolhida (`"2026-11-29"`) é a gravada, não a de hoje.
7. `"2026-02-30"`, `"30/11/2026"`, vazio e a data de amanhã → rejeita com "Data inválida"; nenhuma gravação criada.
8. Token errado com data inválida → rejeita pelo token ("Link invalido ou expirado").
9. Fronteira de São Paulo: às 23h30 de 02/12 em São Paulo (02h30 de 03/12 em UTC), a data 02/12 é aceita e 03/12 é recusada.

Os casos de data usam relógio fixo (`vi.useFakeTimers({ toFake: ["Date"] })` + `vi.setSystemTime`), para não depender de quando nem de onde o teste roda.

Todos com `vi.stubEnv("AUDIO_UPLOAD_TOKEN", "token-de-teste")` e `vi.unstubAllEnvs()` no `finally`, como hoje (linhas 157 e 178).

## Deploy e janela
Não há ordem sem janela: o backend antigo recusa os argumentos `titulo` e `data` (validator do Convex) e o backend novo recusa o frontend antigo, que não os manda. Nos dois casos a falha vem **depois** de comprimir e subir o áudio (arquivo órfão no B2 e erro em inglês para o voluntário).

Ordem recomendada (menor janela):
1. Fazer em dia de semana; o link é usado no domingo, depois do culto.
2. Merge ff-only no main e aguardar o build da Vercel ficar pronto (frontend novo no ar).
3. Na sequência imediata, `npx convex deploy` (segundos). Janela = o intervalo entre os passos 2 e 3.

O inverso (Convex antes) deixa a janela do tamanho do build da Vercel (minutos). Fazer em três deploys (argumento opcional, frontend, argumento obrigatório) zeraria a janela, mas é desproporcional para um link usado uma vez por semana. Aba aberta com a tela antiga falha em qualquer ordem até recarregar.

## Riscos
- Voluntário cola a passagem em formato livre ("Jo 3.16 e Rm 8"): aceito como está; a equipe corrige na edição se precisar.
- Janela de deploy descrita acima; mitigada pelo horário.

## Arquivos a Criar/Modificar
| Arquivo | Ação | Descrição |
|---------|------|-----------|
| `convex/gravacoes/publicUpload.ts` | Modificar | Argumento `titulo`, trim, vazio e teto recusados, `textoBase` no sermão, remove `TIPO_LABEL`; argumento `data` validado (calendário real, não futura) e gravado |
| `features/gravacoes/components/SubirAudioForm.tsx` | Modificar | Campo obrigatório com rótulo por tipo, validação, envio e limpeza; campo Data (`DatePickerBR`, inicia em hoje) |
| `convex/gravacoes/__tests__/gravacoesIA.integration.test.ts` | Modificar | Ajusta o caso existente e cria os casos de título e de data |

## Ordem de Implementação
1. Backend + testes de integração (rodar só este arquivo de teste).
2. Tela + screenshot a 390px e a 1280px (sermão e outro tipo).
3. PR vinculada à #390; deploy na ordem acima, com OK do André.

## Critérios de Verificação
- [ ] Os testes do arquivo passam, incluindo os casos novos de título e de data.
- [ ] A 390px: campo logo abaixo de Categoria, rótulo "Passagem bíblica" no sermão e "Título" nos demais, sem rolagem horizontal, botão com 44px.
- [ ] Com o campo vazio ou só com espaços, o clique em Enviar mostra "Informe a passagem bíblica" (ou "Informe o título") e nenhuma compressão começa.
- [ ] Trocar a categoria mantém o texto digitado e troca o rótulo.
- [ ] Envio de sermão em prod (após o deploy): gravação publicada com `titulo` e `textoBase` iguais ao texto; envio de palestra: só `titulo`.
- [ ] Chamada direta a `publicUpload.create` sem `titulo`, com `titulo` vazio ou com 121 caracteres é recusada.
- [ ] Descrição da gravação continua "Enviado por <nome>. <observação>".
- [ ] A 390px: campo "Data" logo abaixo de passagem/título, já com a data de hoje; o calendário não deixa escolher dia futuro.
- [ ] Envio com a data de um culto passado grava essa data; "Enviar outro áudio" volta a data para hoje.
- [ ] Chamada direta com `data` ausente, inexistente, em outro formato ou futura é recusada.
