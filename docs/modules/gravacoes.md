# Modulo Gravacoes

Gerencia gravacoes de pregacoes/sermoes: upload de audio com cadastro manual (publica direto), player de audio global, comentarios, reacoes, rastreamento de escutas e filtro por livro da Biblia. Nenhum audio ou texto e enviado para servico externo de IA (#388).

---

## Indice

1. [Visao geral](#visao-geral)
2. [Schema (tabelas)](#schema-tabelas)
3. [Rotas e paginas](#rotas-e-paginas)
4. [Cadastro manual](#cadastro-manual)
5. [Player de audio global](#player-de-audio-global)
6. [Comentarios](#comentarios)
7. [Reacoes](#reacoes)
8. [Rastreamento de escutas](#rastreamento-de-escutas)
9. [Filtro por livro da Biblia](#filtro-por-livro-da-biblia)
10. [Editor de segmentos](#editor-de-segmentos)
11. [Frases (carrossel)](#frases-carrossel)
12. [Series de gravacoes](#series-de-gravacoes)
13. [Permissoes (RBAC)](#permissoes-rbac)
14. [Arquivos-chave](#arquivos-chave)

---

## Visao geral

O modulo permite que a igreja gerencie gravacoes de cultos. O fluxo principal e:

1. Quem tem `gravacoes:create` e `gravacoes:update` envia o audio em `/gravacoes/nova` (ou varios em `/gravacoes/lote`)
2. A gravacao e criada ja PUBLICADA, com titulo, data, pregador e passagem digitados (no lote, o titulo vem do nome do arquivo)
3. Na edicao (`/gravacoes/[id]/admin`), ajusta dados e, se quiser, marca o trecho do sermao
4. Membros ouvem (sem trecho marcado, toca o audio inteiro), reagem e comentam
5. Voluntarios enviam por `/subir-audio` (sem login, com token): a gravacao nasce PUBLICADA (sem revisao previa), com a passagem ou o titulo e a data do culto informados pelo voluntario, e um log de origem

### Tipos de gravacao

| Valor            | Label           |
|------------------|-----------------|
| `SERMAO`         | Sermao          |
| `ESTUDO_BIBLICO` | Estudo Biblico  |
| `PALESTRA`       | Palestra        |
| `OUTRO`          | Outro           |

### Status

| Valor       | Descricao                              |
|-------------|----------------------------------------|
| `RASCUNHO`  | Criado, nao visivel para membros       |
| `PUBLICADO` | Visivel na listagem para todos         |

---

## Schema (tabelas)

### `gravacoes`

Tabela principal. Campos:

| Campo                     | Tipo                                | Descricao                                   |
|---------------------------|-------------------------------------|---------------------------------------------|
| `titulo`                  | `string`                            | Titulo da gravacao                           |
| `tipo`                    | `SERMAO\|ESTUDO_BIBLICO\|PALESTRA\|OUTRO` | Tipo da gravacao           |
| `serieId`                 | `Id<serieGravacoes>?`              | Referencia a serie                           |
| `pregadorId`              | `Id<membros>?`                     | Pregador (se for membro)                     |
| `pregadorNome`            | `string?`                           | Nome do pregador (texto livre)               |
| `data`                    | `string` (YYYY-MM-DD)              | Data da gravacao                             |
| `descricao`               | `string?`                           | Descricao curta                              |
| `resumo`                  | `string?`                           | Resumo longo (2-4 paragrafos)                |
| `textoBase`               | `string?`                           | Passagem biblica (ex: "Romanos 8:28-30")     |
| `audioUrl`                | `string?`                           | URL do audio no B2/CDN                       |
| `youtubeUrl`              | `string?`                           | Legado: URL do YouTube (importacao removida; sem leitura nem escrita) |
| `materiaisComplementares` | `string[]?`                         | URLs de materiais extras                     |
| `tags`                    | `string[]?`                         | Tags de categorizacao                        |
| `status`                  | `RASCUNHO\|PUBLICADO`              | Status de publicacao                         |
| `inicioSermao`            | `number?`                           | Segundo de inicio do sermao no audio (opcional, marcado na edicao) |
| `fimSermao`               | `number?`                           | Segundo de fim do sermao no audio (opcional) |

**Campos legados do antigo processamento por IA** (sem leitura nem escrita pelo sistema; ficam nos documentos antigos e no schema, nada foi apagado): `iaStatus`, `iaErro`, `iaTranscricao`, `iaResultado`, `iaFrases`, `iaProcessadoEm`, `iaProcessadoPor`, `inicioAvisos`, `fimAvisos`, `iaAvisos`. A transcricao e a analise ficam tambem na tabela `gravacoesIA`. `getById` nao entrega nenhum deles a ninguem e as listas tiram `iaAvisos`, `iaStatus` e `iaErro`.

**Indices**: `by_tipo`, `by_status`, `by_data`, `by_pregador`, `by_serie`

### `comentariosGravacao`

| Campo        | Tipo                        | Descricao                     |
|--------------|-----------------------------|-------------------------------|
| `gravacaoId` | `Id<gravacoes>`             | Gravacao referenciada         |
| `membroId`   | `Id<membros>`               | Autor do comentario           |
| `texto`      | `string`                    | Conteudo do comentario        |
| `parentId`   | `Id<comentariosGravacao>?`  | Comentario pai (para replies) |
| `createdAt`  | `number`                    | Timestamp de criacao          |

**Indices**: `by_gravacao` (gravacaoId, createdAt), `by_parent` (parentId)

### `reacoesGravacao`

| Campo        | Tipo            | Descricao                |
|--------------|-----------------|--------------------------|
| `gravacaoId` | `Id<gravacoes>` | Gravacao referenciada    |
| `membroId`   | `Id<membros>`   | Quem reagiu              |
| `tipo`       | `string`        | Emoji da reacao          |
| `createdAt`  | `number`        | Timestamp               |

**Tipos de reacao disponveis**: `["❤️", "🙏", "🔥", "👏", "💡"]`

**Indices**: `by_gravacao`, `by_gravacao_membro`

### `escutasGravacao`

| Campo           | Tipo            | Descricao                          |
|-----------------|-----------------|------------------------------------|
| `gravacaoId`    | `Id<gravacoes>` | Gravacao escutada                  |
| `membroId`      | `Id<membros>`   | Ouvinte                            |
| `ultimoSegundo` | `number`        | Ultimo segundo ouvido              |
| `duracaoTotal`  | `number`        | Duracao total do audio             |
| `progresso`     | `number`        | Percentual de progresso (0-100)    |
| `completou`     | `boolean`       | Se ouviu >= 90%                    |
| `iniciadoEm`    | `number`        | Timestamp do primeiro heartbeat    |
| `atualizadoEm`  | `number`        | Timestamp do ultimo heartbeat      |

**Indices**: `by_gravacao`, `by_membro`, `by_gravacao_membro`

### `serieGravacoes`

| Campo      | Tipo      | Descricao            |
|------------|-----------|----------------------|
| `nome`     | `string`  | Nome da serie        |
| `descricao`| `string?` | Descricao da serie   |

---

## Rotas e paginas

### `/gravacoes` — Listagem publica

**Arquivo**: `app/(ready)/gravacoes/page.tsx`

Pagina principal do modulo. Exibe todas as gravacoes com status `PUBLICADO`. Protegida por `ModuloGuard` ("gravacoes").

**Funcionalidades**:

- **Busca com debounce** (300ms): filtra por titulo, pregador, texto base e tags
- **Ordenacao**: segmented control com dois modos — "Por data" (agrupado por mes/ano) ou "Pregador" (agrupado alfabeticamente por nome)
- **Filtro por tag**: barra de pills mostrando as top 5 tags (expansivel). Tags retornadas pela query `listTags` com contagem. Toggle ativo/inativo.
- **Filtro por livro da Biblia**: popover com heatmap de todos os 66 livros (ver secao dedicada)
- **Cards de gravacao**: cada card exibe data (dia + mes abreviado), titulo, passagem biblica (badge), pregador, descricao (line-clamp-2), ate 2 tags, resumo de reacoes e contagem de comentarios

**Queries utilizadas**: `gravacoes.queries.list` (com filtros search, tag), `gravacoes.queries.listTags`

### `/gravacoes/[id]` — Detalhe da gravacao

**Arquivo**: `app/(ready)/gravacoes/[id]/page.tsx`

Pagina de detalhe com layout fixo (header fixo + scroll no meio + input de comentario fixo no rodape).

**Layout**:

1. **Topo fixo**: badge de passagem biblica, titulo, metadados (pregador + data formatada), botao "Ouvir" (aparece sempre que `audioUrl` existe; sem trecho marcado, toca o audio inteiro)
2. **Area scrollavel**: resumo (expansivel se > 300 chars), tags, reacoes, header de comentarios, lista de comentarios
3. **Rodape fixo**: input de comentario

**Logica do botao de play**: usa `useAudioPlayer` global. Verifica se a track atual corresponde a mesma gravacao (comparando `gravacaoId`, `inicioSermao`, `fimSermao`). Se ja esta tocando, pausa. Se e a mesma track pausada, retoma. Se nao, inicia nova track com `resumeFrom` do ultimo segundo salvo via `useEscutaTracker`.

**Queries**: `gravacoes.queries.getById`

### `/gravacoes/[id]/admin` — Administracao

**Arquivo**: `app/(ready)/gravacoes/[id]/admin/page.tsx`

Pagina administrativa para gestao completa da gravacao. Requer permissao `gravacoes:update`.

**Header**: titulo, botoes publicar/despublicar, botao excluir.

**Tabs**:

| Tab            | Conteudo                                               |
|----------------|---------------------------------------------------------|
| **Dados**      | `DadosEditor` — formulario completo de edicao          |
| **Trechos**    | `SegmentEditor` — ajuste de timestamps                 |
| **Audio completo** | Player do audio completo (sem restricao de trecho) |

**DadosEditor**: formulario com campos titulo, tipo (select), data, pregador, texto base, descricao (textarea), resumo (textarea), tags (separadas por virgula). Salva via `gravacoes.mutations.update`.

**Mutations**: `gravacoes.mutations.update`, `gravacoes.mutations.publish`, `gravacoes.mutations.remove`

---

## Cadastro manual

Nao ha processamento automatico: o audio sobe, a gravacao e criada e publicada, e o conteudo e digitado.

### Criacao

`gravacoes.mutations.create` e a unica porta de criacao das telas `/gravacoes/nova` e `/gravacoes/lote`:

- exige **`gravacoes:create` e `gravacoes:update`** (criar ja publica, e publicar e poder de `update`); as duas telas mostram "Sem permissao" a quem nao tem as duas, antes de qualquer envio;
- grava sempre `status: "PUBLICADO"` (nao ha argumento `status`);
- so aceita `audioUrl` da pasta `gravacoes-audio/` do CDN (mesma regra do `/subir-audio`) e titulo nao vazio;
- registra log de auditoria CREATE (usuario, membro e hora; o log nao guarda o conteudo);
- nao agenda nenhuma funcao.

| Tela | O que pede | Titulo |
|------|-----------|--------|
| `/gravacoes/nova` | tipo, data (ultimo domingo por padrao, data local), titulo, pregador e passagem (opcionais), audio | sugerido `"<tipo> — dd/MM/yyyy"`, acompanha a data ate ser editado |
| `/gravacoes/lote` | audios (varios); tipo e data por arquivo | nome do arquivo sem extensao e sem prefixo de data; vazio cai no formato de `nova` |

Funcoes puras de titulo e data em `features/gravacoes/lib/rascunho.ts`: `tituloProvisorio`, `tituloDoArquivo`, `dataISOValida`, `hojeLocalISO` e `hojeSaoPauloISO` (usada em `/subir-audio`, igual ao servidor). A data vinda do nome do arquivo ("2025 03 30", "2025-03-30" ou "20250330") so vale se existir no calendario; senao usa hoje (data local, nao UTC).

Depois de criar em `nova`, a tela vai para `/gravacoes/[id]/admin` com o toast "Gravacao publicada", para marcar o trecho do sermao. Se `create` falhar depois do envio, a tela guarda o endereco do audio e oferece "Tentar de novo" sem reenviar.

### `/subir-audio` (voluntarios)

Sem login, com token (`publicUpload.create`): o voluntario informa a passagem biblica (sermao, vira titulo e `textoBase`) ou o titulo (demais tipos), obrigatorio, ate 120 caracteres, e a data do culto (a tela ja a preenche com a de hoje; o servidor recusa data inexistente ou posterior a hoje em Sao Paulo, com "Data inválida"). Cria ja PUBLICADO (desde 12/2026, #390), com a descricao "Enviado por ..." e log `CREATE` de origem "link público de envio" (sem autor quando nao ha login; com sessao ativa, o log leva o usuario logado).

### Trecho do sermao

Opcional. Sem trecho, o player toca o audio inteiro. Marcado na aba Trechos da edicao (ver Editor de segmentos).

### Lacunas conhecidas

- **Auditoria**: o CREATE nao guarda conteudo (de uma gravacao excluida sobra so "criou" e "excluiu"); o log do `/subir-audio` so registra a origem ("link público de envio"), sem autor quando nao ha login; nao ha campo de motivo.
- **Arquivo orfao**: fechar a aba entre o envio e a criacao, ou um item do lote que falha (sem nova tentativa), deixa audio no B2 sem gravacao; so a varredura manual (`convex/files/varredura.ts`) limpa.
- **Edicao em duas abas**: `DadosEditor` copia a gravacao uma vez e salva os 8 campos; a segunda aba grava valores velhos por cima.
- **Trecho digitado**: o editor aceita fim antes do inicio e tempo alem da duracao, e apagar o campo nao limpa o trecho.
- **Passagem em texto livre**: o filtro por livro le `textoBase`; abreviacao pode ficar fora do filtro.

---

## Player de audio global

Sistema de audio centralizado que persiste enquanto o usuario navega entre paginas. Implementado como Context + Provider com `<audio>` HTML oculto.

### Arquitetura

```
AudioPlayerProvider (Context)
    ├── <audio> hidden element
    ├── GainNode (Web Audio API — volume boost ate 2x)
    ├── Heartbeat integrado (escutas tracking)
    └── GlobalAudioPlayer (UI)
```

### `AudioPlayerProvider` (`shared/audio/AudioPlayerProvider.tsx`)

Provider que gerencia todo o estado do audio. Usa um `<audio>` HTML escondido como engine.

**Interface `AudioTrack`**:

| Campo          | Tipo                 | Descricao                              |
|----------------|----------------------|----------------------------------------|
| `url`          | `string`             | URL do audio (convertida para CDN)     |
| `title`        | `string`             | Titulo para exibicao                   |
| `artist`       | `string?`            | Nome do pregador                       |
| `gravacaoId`   | `Id<gravacoes>?`     | ID para tracking de escuta             |
| `inicioSermao` | `number?`            | Inicio do segmento em segundos         |
| `fimSermao`    | `number?`            | Fim do segmento em segundos            |
| `resumeFrom`   | `number?`            | Posicao para retomar de onde parou     |

**Estado exposto**:

| Campo             | Descricao                                              |
|-------------------|---------------------------------------------------------|
| `track`           | Track atual (null se nenhuma)                          |
| `isPlaying`       | Se esta tocando                                        |
| `isActive`        | Se ha uma track carregada (track != null)              |
| `relativeTime`    | Tempo relativo ao segmento (nao ao audio completo)     |
| `segmentDuration` | Duracao do segmento (ou do audio todo se sem segmento) |
| `volume`          | Volume atual (0 a maxVolume)                           |
| `maxVolume`       | 1 (sem GainNode) ou 2 (com GainNode)                  |
| `duration`        | Duracao total do audio                                 |

**Acoes**:

| Acao               | Descricao                                             |
|--------------------|-------------------------------------------------------|
| `play(track)`      | Inicia nova track (ou retoma se mesma track pausada)  |
| `pause()`          | Pausa                                                 |
| `resume()`         | Retoma                                                |
| `togglePlayPause()`| Alterna play/pause                                    |
| `seek(relative)`   | Seek para posicao relativa ao segmento                |
| `seekRelative(d)`  | Avanca/retrocede delta segundos                       |
| `setVolume(v)`     | Ajusta volume (0-maxVolume)                           |
| `close()`          | Fecha player, limpa tudo                              |

**Restricao de segmento**: quando `inicioSermao` esta definido, o player:

- No `loadedMetadata`: posiciona no `resumeFrom` (se valido) ou no `inicioSermao`
- No `timeUpdate`: impede seek antes do `inicioSermao` e pausa automaticamente ao atingir `fimSermao`
- No `togglePlayPause`: se o audio ja acabou (currentTime >= fimSermao), reinicia do inicio do segmento

**GainNode (Web Audio API)**: permite amplificar o volume acima de 100% (ate 200%). Inicializado na primeira interacao do usuario. Requer `crossOrigin = "anonymous"` no elemento `<audio>`. Se falhar (CORS), fallback para volume nativo.

**Heartbeat integrado**: a cada 15 segundos de playback, envia `escutas.heartbeat` para registrar progresso de escuta. Reseta o timer quando troca de track.

**CDN URL**: todas as URLs de audio sao convertidas para CDN (`https://cdn.yhc.com.br/`) via `toCdnUrl()` antes de carregar no `<audio>`.

### `GlobalAudioPlayer` (`shared/audio/GlobalAudioPlayer.tsx`)

Componente de UI do player. Fixo no rodape da aplicacao. Responsivo:

**Desktop** (barra compacta):
- Titulo + artista, botao play/pause, slider de progresso com tempos, slider de volume

**Mobile**:
- **Colapsado**: barra de progresso fina no topo, titulo (tap para expandir), botao expand, botao play/pause, botao fechar
- **Expandido**: artista, slider de progresso com tempos, controles (skip back -10s, play/pause, skip forward +30s)

**Animacao**: slide-up ao montar, slide-down ao fechar (com timeout de 200ms para completar animacao antes de destruir).

### `useAudioPlayer` (`shared/audio/useAudioPlayer.ts`)

Hook simples que consome o `AudioPlayerContext`. Lanca erro se usado fora do Provider.

### `useMediaSession` (`shared/audio/useMediaSession.ts`)

Hook que integra com a Media Session API do navegador para controles de midia nativos (lock screen, notificacoes de midia, etc.).

Funcionalidades:
- **Metadata**: define titulo e artista na sessao
- **Playback state**: atualiza `playing`/`paused`
- **Action handlers**: play, pause, seekbackward (-10s), seekforward (+30s), stop
- **Position state**: atualiza posicao e duracao para a barra de progresso nativa

### `utils.ts` (`shared/audio/utils.ts`)

Duas utilidades:

- **`toCdnUrl(url)`**: converte URL de B2 (`/file/bucket/key`) para CDN (`https://cdn.yhc.com.br/key`)
- **`formatTime(seconds)`**: formata segundos para `MM:SS` ou `H:MM:SS`

---

## Comentarios

Sistema de comentarios threaded (com respostas) nas gravacoes.

### Backend (`convex/gravacoes/comentarios.ts`)

**`listByGravacao(gravacaoId)`**: retorna todos os comentarios de uma gravacao, enriquecidos com `autorNome` (resolvido via membro → entidade).

**`create(gravacaoId, texto, parentId?)`**: cria comentario. Requer autenticacao. `parentId` opcional para respostas. `texto` e trimmed.

**`remove(id)`**: exclui comentario. Apenas o autor ou admin pode excluir. Ao excluir um comentario pai, remove tambem todas as respostas (`by_parent` index).

### Frontend

**`ComentarioInput`** — input de texto no rodape fixo da pagina de detalhe. Enter para enviar. Callback `onCreated` com o ID do novo comentario.

**`ComentariosList`** — lista de comentarios. Separa comentarios top-level e respostas. Top-level ordenados por `createdAt` crescente. Respostas agrupadas por `parentId` em um `repliesMap`.

**`ComentarioItem`** — um comentario individual com:
- Avatar com inicial do nome
- Nome (com `MembroProfilePopover` para ver perfil ao clicar)
- Tempo relativo ("ha 3 horas")
- Texto
- Botao "Responder" (abre input inline)
- Botao "Excluir" (visivel apenas para autor ou admin)
- Respostas renderizadas indentadas com borda lateral

**Highlight de novo comentario**: quando o usuario cria um comentario, o ID e passado como `highlightId`. O comentario recebe background azul temporario (1s de transicao, removido apos 2s).

**`Comentarios`** — componente legado (`@deprecated`) que combina `ComentarioInput` + `ComentariosList`. Mantido para retrocompatibilidade.

---

## Reacoes

Sistema de reacoes com emoji tipo toggle (like/unlike).

### Backend (`convex/gravacoes/comentarios.ts`)

**`listReacoes(gravacaoId)`**: retorna array de `{tipo, count, mine}` — agrupado por tipo, com flag indicando se o usuario atual reagiu.

**`toggleReacao(gravacaoId, tipo)`**: toggle de reacao. Se ja existe reacao do usuario com esse tipo, remove. Senao, cria. Retorna `{action: "removed" | "added"}`.

### Frontend (`Reacoes`)

Renderiza 5 botoes de emoji: `["❤️", "🙏", "🔥", "👏", "💡"]`

Cada botao:
- Mostra emoji + contagem (se > 0)
- Estilo diferenciado quando o usuario ja reagiu (`mine === true`): borda e fundo azul
- Click dispara `toggleReacao`

---

## Rastreamento de escutas

Sistema de tracking que registra o progresso de escuta de cada membro, permitindo retomar de onde parou e saber quem ouviu o que.

### Backend

#### `escutasHelpers.ts` (funcoes puras)

- **`calcProgress(currentTime, duration)`**: calcula percentual de progresso (0-100)
- **`isComplete(progresso)`**: retorna `true` se progresso >= 90%
- **`mergeHeartbeat(existing, newProgresso, newCurrentTime)`**: merge de heartbeat — progresso e posicao so avancam (nunca regridem). Uma vez `completou = true`, nunca volta a `false`.

#### `escutas.ts` (mutations/queries)

**`heartbeat(gravacaoId, currentTime, duration)`**: upsert de escuta. Se nao existe, cria registro. Se ja existe, faz merge. Chamado a cada 15 segundos pelo `AudioPlayerProvider` e pelo `useEscutaTracker`.

**`getMyProgress(gravacaoId)`**: retorna o registro de escuta do usuario atual para uma gravacao.

**`listByGravacao(gravacaoId)`**: lista todos os ouvintes de uma gravacao (enriquecido com nome e foto).

**`listByMembro(membroId?)`**: lista todas as escutas de um membro (enriquecido com titulo da gravacao).

### Frontend (`useEscutaTracker`)

Hook que expoe:

| Retorno         | Descricao                                      |
|-----------------|-------------------------------------------------|
| `onTimeUpdate`  | Callback para enviar heartbeat (throttled 15s)  |
| `ultimoSegundo` | Ultimo segundo ouvido (para "retomar de onde parou") |
| `completou`     | Se o membro completou >= 90% da escuta         |

O `onTimeUpdate` usa `useRef` para throttling — so envia se passaram >= 15 segundos desde o ultimo envio. Erros sao silenciosos (non-critical).

Na pagina de detalhe, `ultimoSegundo` e passado como `resumeFrom` ao iniciar o play, permitindo que o membro retome exatamente de onde parou.

---

## Filtro por livro da Biblia

### Dados (`features/gravacoes/lib/bible.ts`)

Constante `BIBLE` com a estrutura completa da Biblia:

```
BIBLE: BibleTestament[]
  └── sections: BibleSection[]
       └── books: BibleBook[]
            ├── name: string      (ex: "Romanos")
            ├── abbr: string      (ex: "Rm")
            └── aliases: string[] (ex: ["romanos", "rm"])
```

Organizado em dois testamentos (AT, NT) com secoes (Pentateuco, Historicos, Poeticos, Profetas Maiores, Profetas Menores, Evangelhos, Historico, Cartas Paulinas, Cartas Gerais, Profetico).

**Lookup table**: `ALIAS_LOOKUP` — array flat de `{alias, bookName}` ordenado por tamanho de alias decrescente para evitar matches parciais.

**`extractBookName(textoBase)`**: extrai o nome do livro a partir do campo `textoBase` da gravacao. Normaliza para lowercase, percorre a lookup table, verifica que o alias e seguido por espaco, digito, `:`, `;` ou fim da string. Retorna o nome canonico (ex: "Salmos" para input "Sl 23").

**`getAllBooks()`**: retorna array flat de todos os livros.

### Componente (`BibleBookFilter`)

Popover com visualizacao heatmap de todos os 66 livros da Biblia.

**Funcionamento**:

1. Recebe array de gravacoes publicadas
2. Conta quantas gravacoes referenciam cada livro (via `extractBookName`)
3. Renderiza grid de botoes por secao, divididos em AT e NT
4. **Heatmap**: cor proporcional a contagem relativa ao maximo:
   - 0: cinza apagado, cursor default
   - < 30%: primary/15
   - 30-70%: primary/30
   - >= 70%: primary/50
5. Livro selecionado: anel primario com ring-2
6. **Tooltip**: nome completo + contagem ao hover
7. **Legenda**: "Nenhum", "Poucos", "Alguns", "Muitos"
8. Botao de limpar filtro

O botao trigger muda de `variant="outline"` para `variant="default"` quando um livro esta selecionado, e mostra o nome do livro com `X` para limpar.

---

## Editor de segmentos

### `SegmentEditor` (`features/gravacoes/components/SegmentEditor.tsx`)

Ferramenta administrativa para marcar o trecho do sermao (inicio/fim). So le e grava `inicioSermao`/`fimSermao`; `inicioAvisos`/`fimAvisos` guardados nos documentos antigos nao sao lidos nem apagados.

**Interface**:

1. **Player de referencia**: elemento `<audio>` proprio (nao usa o global) com slider, play/pause e display de tempo. Permite navegar livremente pelo audio completo para encontrar os pontos exatos.
2. **2 campos de timestamp** (formato `HH:MM:SS`):
   - Inicio do sermao
   - Fim do sermao
3. **Botao de captura**: cada campo tem um botao que preenche o valor com a posicao atual do player de referencia
4. **Botao salvar**: persiste via `gravacoes.mutations.update`

**Conversao de tempo**:
- `secondsToHHMMSS(seconds)`: converte segundos para string `HH:MM:SS`
- `hhmmssToSeconds(value)`: converte string para segundos (aceita `HH:MM:SS`, `MM:SS` ou numero direto)

Ao iniciar o play no editor, o player global e pausado (`globalPlayer.pause()`) para evitar dois audios simultaneos.

---

## Frases (carrossel)

### `FrasesCarrossel` (`features/gravacoes/components/FrasesCarrossel.tsx`)

Widget para a dashboard que exibe uma frase aleatoria extraida das gravacoes ja processadas (campo legado `iaFrases`; nenhuma gravacao nova gera frases).

**Query**: `gravacoes.queries.listFrases` — coleta `fraseChave` e `frasesRedesSociais` de todas as gravacoes publicadas e concluidas.

**Logica de selecao**: escolhe uma frase aleatoria do array completo (`Math.random()`). Memorizado com `useMemo` para nao trocar a cada re-render.

**UI**:
- Card com background `primary/5` e borda `primary/10`
- Icone de aspas
- Frase em italico
- Autor (pregador) e titulo da gravacao
- Botao "Ouvir pregacao" linkando para a pagina de detalhe

---

## Series de gravacoes

### Backend (`convex/gravacoes/series.ts`)

CRUD simples:
- **`list()`**: retorna todas as series
- **`create(nome, descricao?)`**: cria nova serie (requer autenticacao)

Series sao referenciadas pelo campo `serieId` nas gravacoes e exibidas como badge violeta nos cards da listagem.

---

## Permissoes (RBAC)

| Permissao              | Descricao                        |
|------------------------|----------------------------------|
| `gravacoes:create`     | Criar gravacao (junto com `update`, porque criar ja publica) |
| `gravacoes:update`     | Editar dados, publicar/despublicar, marcar o trecho; abrir a tela de edicao; ver resumo e descricao guardados |
| `gravacoes:delete`     | Excluir gravacao                  |

A permissao de processar com IA deixou de existir. A string antiga que sobrou em `rolePermissions` ou em `membros.permissions` e residuo inofensivo: nao concede nada.

`/gravacoes/nova` e `/gravacoes/lote` exigem `gravacoes:create` **e** `gravacoes:update` (`AllPermissionsGate`) e o backend confere as duas. A pagina de edicao exige `gravacoes:update`; botoes individuais sao protegidos com `PermissionGate`.

---

## Arquivos-chave

### Frontend — Paginas

| Arquivo | Descricao |
|---------|-----------|
| `app/(ready)/gravacoes/page.tsx` | Listagem de gravacoes |
| `app/(ready)/gravacoes/[id]/page.tsx` | Detalhe da gravacao |
| `app/(ready)/gravacoes/[id]/admin/page.tsx` | Administracao da gravacao |
| `app/(ready)/gravacoes/nova/page.tsx` | Nova gravacao (cadastro manual, publica direto) |
| `app/(ready)/gravacoes/lote/page.tsx` | Upload em lote (cada arquivo publicado ao terminar) |

### Frontend — Componentes

| Arquivo | Descricao |
|---------|-----------|
| `features/gravacoes/components/BibleBookFilter.tsx` | Filtro heatmap por livro biblico |
| `features/gravacoes/components/Comentarios.tsx` | Sistema de comentarios threaded |
| `features/gravacoes/components/Reacoes.tsx` | Reacoes com emoji |
| `features/gravacoes/components/SegmentEditor.tsx` | Editor de timestamps de trechos |
| `features/gravacoes/components/FrasesCarrossel.tsx` | Frase aleatoria para dashboard |

### Frontend — Hooks

| Arquivo | Descricao |
|---------|-----------|
| `features/gravacoes/hooks/useEscutaTracker.ts` | Rastreamento de escuta com heartbeat |

### Frontend — Lib

| Arquivo | Descricao |
|---------|-----------|
| `features/gravacoes/lib/bible.ts` | Dados biblicos e funcao `extractBookName` |
| `features/gravacoes/lib/constants.ts` | Opcoes de tipo e status |
| `features/gravacoes/lib/rascunho.ts` | Titulo sugerido, titulo pelo nome do arquivo, validacao de data e data local |

### Frontend — Audio (shared)

| Arquivo | Descricao |
|---------|-----------|
| `shared/audio/AudioPlayerProvider.tsx` | Provider central de audio |
| `shared/audio/GlobalAudioPlayer.tsx` | UI do player global |
| `shared/audio/useAudioPlayer.ts` | Hook para consumir o player |
| `shared/audio/useMediaSession.ts` | Integracao com Media Session API |
| `shared/audio/utils.ts` | `toCdnUrl` e `formatTime` |

### Backend

| Arquivo | Descricao |
|---------|-----------|
| `convex/gravacoes/queries.ts` | Queries: list, getById, listFrases, listTags |
| `convex/gravacoes/mutations.ts` | Mutations: create (ja publica; exige create e update), update, publish, remove |
| `convex/gravacoes/comentarios.ts` | Comentarios + reacoes |
| `convex/gravacoes/escutas.ts` | Tracking de escutas |
| `convex/gravacoes/escutasHelpers.ts` | Funcoes puras de calculo de progresso |
| `convex/gravacoes/publicUpload.ts` | Envio publico (`/subir-audio`): cria ja PUBLICADO, com a data escolhida pelo voluntario e log de origem |
| `convex/gravacoes/series.ts` | CRUD de series |
