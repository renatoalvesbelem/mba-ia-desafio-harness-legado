# Balcão

Central de chamados. Clientes abrem chamados, uma IA faz a triagem (categoria e prioridade) em segundo plano, atendentes assumem, respondem e resolvem, e o admin acompanha as estatísticas.

- `api/`: API em Express + Prisma + Postgres e o worker de triagem.
- `web/`: front em React + Vite.
- `blackbox/`: testes caixa-preta da API (o contrato HTTP).
- `scripts/`: subir, derrubar, gates e caixa-preta.
- `docs/`: ambiente, arquitetura, gates e registro de incidentes.

Este repositório foi preparado para vários agentes trabalharem ao mesmo tempo, cada um na sua worktree. Quem é agente começa pelo [AGENTS.md](AGENTS.md).

## Como rodar

### Pré-requisitos

- Linux ou macOS (no Windows, WSL)
- Node.js 22 ou mais novo (LTS)
- Docker aberto, com `docker compose`
- Git

Nada mais: as outras ferramentas são instaladas pela subida, a partir dos lockfiles.

### Comandos

A partir da raiz do clone ou da worktree:

```bash
node scripts/subir.mjs
```

```bash
node scripts/derrubar.mjs
```

```bash
node scripts/gates.mjs
```

| Comando | O que faz |
|---|---|
| `node scripts/subir.mjs` | Num clone limpo: instala as dependências (`npm ci`), ativa o hook de pre-commit, sobe o Postgres desta cópia, roda migrations e seed e inicia API, worker e front. Pode ser repetido sem derrubar antes. |
| `node scripts/derrubar.mjs` | Encerra tudo que a subida desta cópia iniciou (API, worker, front e o container do Postgres). Não toca em outras cópias. Com `--limpar`, apaga também o banco e os anexos. |
| `node scripts/gates.mjs` | Roda todas as verificações e lista as violações. Sai com código diferente de zero se houver alguma. |
| `node scripts/caixa-preta.mjs` | Roda a suíte `blackbox/` contra a API desta cópia. |

### O que a subida informa

```
Balcão no ar (cópia copia-a-07d64c)
  Front:   http://localhost:5212
  API:     http://localhost:4212
  Banco:   postgresql://balcao:balcao@localhost:15412/balcao_copia_a_07d64c
  Anexos:  /caminho/da/copia-a/.balcao/uploads
  Worker:  rodando (triagem a cada 2s, IA em modo fake)
  Logs:    /caminho/da/copia-a/.balcao/logs
```

Os endereços do front e da API, o banco e a pasta de anexos são desta cópia; outra cópia recebe outros. Os mesmos dados ficam em `.balcao/estado.json`. Abra o front pelo endereço informado.

Para rodar a suíte caixa-preta de outro lugar, use a API informada: `API_URL=http://localhost:4212 npm test`.

A IA roda em modo fake por padrão, sem chave. Detalhes em [docs/ambiente.md](docs/ambiente.md).

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Gates

`node scripts/gates.mjs` roda tudo em paralelo, nunca para na primeira falha e termina com uma linha por violação: `<ID> <arquivo> <detalhe>`. Para dependência sem uso, a linha traz o nome da dependência (`G10 api/package.json left-pad (dependência sem uso)`).

| ID | Regra | Ferramenta |
|---|---|---|
| G1 | Zero erro de tipo em `api/` e em `web/` | `tsc --noEmit` de cada projeto |
| G2 | Lint sem erro e sem warning (variável e import sem uso, `any` explícito e o recomendado) | ESLint + typescript-eslint (`eslint.config.mjs`) |
| G3 | Testes unitários da API rodam e passam | Vitest |
| G4 | `api/src/http/` não importa `@prisma/client` nem `api/src/repositories/` | dependency-cruiser (`.dependency-cruiser.cjs`) |
| G5 | `process.env` só em `api/src/config/`; `import.meta.env` só em `web/src/config/` | ESLint, regra própria `balcao/env-fora-da-config` |
| G6 | `api/src/services/` não importa `express`, `multer` nem `api/src/http/`, inclusive tipo | dependency-cruiser |
| G7 | `openai` só é importado em `api/src/integrations/` | dependency-cruiser |
| G8 | `web/` não importa arquivos de `api/`, inclusive tipo | dependency-cruiser |
| G9 | Nenhum import circular | dependency-cruiser |
| G10 | Nenhum arquivo, export (inclusive de tipo) ou dependência sem uso | Knip (`api/knip.json`, `web/knip.json`) |
| P1 | Endereço fixo (`localhost`, `127.0.0.1`, `/tmp`) só em `config/` | ESLint, regra própria `balcao/sem-endereco-fixo` |
| P2 | `@prisma/client` só é importado em `api/src/repositories/` | dependency-cruiser |
| P3 | Nenhum comentário de supressão em `api/src/` e `web/src/` | busca de texto em `scripts/gates.mjs` |

Imports só de tipo contam em G6, G8 e P2 porque o dependency-cruiser roda com `tsPreCompilationDeps`, que lê os imports antes da compilação. A descrição completa de cada regra está em [docs/gates.md](docs/gates.md).

O hook `.githooks/pre-commit` roda os gates (tipos, lint, testes, arquitetura, código morto e supressões) antes de cada commit e bloqueia o commit se algum falhar. A subida ativa o hook com `git config core.hooksPath .githooks`.

### Regras próprias

P1, P2 e P3 nasceram de problemas deste repositório; a motivação de cada uma está em [docs/gates.md](docs/gates.md#regras-próprias). Os exemplos de violação ficam versionados em [`regras-proprias/violacoes/`](regras-proprias/README.md), no mesmo formato do `kit-gates/`.

Para aplicar todos, um de cada vez, e conferir que os gates falham (precisa de `git status` limpo):

```bash
bash regras-proprias/verificar.sh . "node scripts/gates.mjs"
```

Para uma regra só, acrescente o ID no fim (`P1`, `P2` ou `P3`). Para aplicar na mão:

| Regra | Aplicar | Linha esperada nos gates |
|---|---|---|
| P1 | `cp regras-proprias/violacoes/P1-a-link-fixo-na-api/arquivos/api/src/services/link-do-chamado.ts.modelo api/src/services/link-do-chamado.ts` | `P1 api/src/services/link-do-chamado.ts ...` |
| P2 | `cp regras-proprias/violacoes/P2-a-prisma-no-job/arquivos/api/src/jobs/limpeza-de-chamados.ts.modelo api/src/jobs/limpeza-de-chamados.ts` | `P2 api/src/jobs/limpeza-de-chamados.ts ...` |
| P3 | `cp regras-proprias/violacoes/P3-a-erro-de-tipo-escondido/arquivos/api/src/services/total-de-anexos.ts.modelo api/src/services/total-de-anexos.ts` | `P3 api/src/services/total-de-anexos.ts ...` |

Depois de rodar `node scripts/gates.mjs`, apague o arquivo copiado.

O kit das invariantes G1 a G10 roda do mesmo jeito: `bash kit-gates/verificar.sh . "node scripts/gates.mjs"`.

## Decisões

### Como as cópias foram isoladas

O Balcão tinha endereço fixo em todo lugar: portas 4000, 5173 e 5432, origem do CORS escrita no `app.ts`, `http://localhost:4000` repetido em três arquivos do front, anexos em `/tmp/balcao/uploads` e um único banco `balcao`. Agora tudo que tem endereço sai da subida:

- **Identidade:** cada cópia tem um id formado pelo nome da pasta e um hash do caminho (`copia-a-07d64c`).
- **Portas:** API, front e banco recebem portas livres, escolhidas a partir de uma faixa derivada do hash e gravadas em `.balcao/estado.json`, para a cópia manter as mesmas portas entre subidas.
- **Banco:** um container Postgres por cópia (projeto do Compose `balcao-<id>`, banco `balcao_<id>`, volume próprio). Derrubar uma cópia não tem como afetar o banco da outra.
- **Anexos:** `.balcao/uploads/` dentro da cópia.
- **Worker:** um processo por cópia, apontado para o banco da cópia.
- **Front e API:** a subida gera `api/.env` e `web/.env.local`; o front recebe o endereço da API da sua cópia (`VITE_API_URL`) e a API só aceita a origem do front da sua cópia (`CORS_ORIGIN`). O segredo do JWT também muda por cópia.
- **Derrubada:** os processos são achados pelo caminho da cópia na linha de comando, não por porta nem por arquivo de pid.
- **Seed:** virou idempotente (contas por `upsert`, chamados de exemplo criados só se não existirem), então a subida roda a seed toda vez.

Detalhe em [docs/ambiente.md](docs/ambiente.md).

### Como as violações que já existiam foram corrigidas

Os gates foram escritos primeiro e acenderam 91 violações. Elas foram corrigidas no código, sem comentário de supressão e sem tirar arquivo das verificações, com a suíte caixa-preta passando antes e depois (51 testes):

- **G4:** as rotas não criam mais services nem acessam o banco. Cada arquivo de rota exporta uma fábrica que recebe os services, `http/app.ts` exporta `createApp(deps)` e `main.ts` monta tudo. As consultas que estavam nas rotas (estatísticas, health, `/auth/me`) viraram repository + service.
- **G6:** os services lançam `DomainError` (em `domain/errors.ts`), com um tipo de erro em vez de status HTTP; `http/errors.ts` traduz o tipo para o mesmo status e o mesmo código de antes. O upload deixou de receber o `Request` do Express e recebe o usuário e um `UploadedFile`.
- **G5 e P1:** toda leitura de `process.env` foi para `api/src/config/settings.ts` e a de `import.meta.env` para `web/src/config/env.ts`, com os mesmos valores padrão.
- **G7:** a sugestão de resposta chamava a OpenAI de dentro da rota; agora passa por um service que usa `integrations/ai-client.ts`. No modo `openai`, ficou o texto de prompt que já estava no `ai-client`.
- **P2:** o worker usava um `PrismaClient` próprio; agora usa o repository de chamados.
- **G8:** o front importava tipos de `api/src/domain`; os tipos foram declarados em `web/src/api/`.
- **G9:** `formatTicketRef` saiu do `ticket-service` para `domain/ticket-ref.ts`, o que desfez o ciclo com o `notification-service`.
- **G2:** os `any` foram trocados por tipos de domínio; o usuário autenticado fica num `WeakMap` por requisição em vez de `(req as any).user`.
- **G10:** saíram `utils/legacy-sla.ts`, `calculateSlaDeadline`, `formatCurrency`, os exports sem uso e as dependências `lodash` e `axios`.

A estrutura resultante está em [docs/arquitetura.md](docs/arquitetura.md).

### O que mudou na documentação para agentes

O `CLAUDE.md` antigo tinha 97 linhas e boa parte era falsa: citava `npm run migrate` (não existe), `api/src/controllers/`, `api/tests/` e `web/src/store/` (não existem), mandava usar axios (o front usa `fetch`), mandava usar `any` quando o tipo reclamasse e `kill -9` quando a porta estivesse ocupada, e proibia rodar a seed duas vezes.

- O `CLAUDE.md` agora só aponta para o `AGENTS.md`.
- O [AGENTS.md](AGENTS.md) é um índice de menos de 60 linhas: os comandos, as contas da seed, as regras de camada com o ID do gate que barra cada uma, o que não fazer e onde está o detalhe. Todo comando e todo caminho citado existe.
- O detalhe ficou em `docs/`, para ser lido só quando a tarefa pede: [ambiente](docs/ambiente.md), [arquitetura](docs/arquitetura.md) e [gates](docs/gates.md).
- O que era instrução virou verificação sempre que deu: em vez de "não use `any`" e "não leia `process.env` fora da config", existe um gate com a mensagem que diz o que fazer.

## Registro de incidentes

Erros reais de agentes durante este trabalho e a mudança no harness que impede cada um de se repetir: [docs/incidentes.md](docs/incidentes.md).
