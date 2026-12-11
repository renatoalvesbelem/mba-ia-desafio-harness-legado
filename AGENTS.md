# Balcão: guia para agentes

Central de chamados: clientes abrem chamados, um worker faz a triagem com IA (fake por padrão), atendentes respondem, o admin vê estatísticas. Este arquivo é o índice; o detalhe está em `docs/`.

## Comandos (a partir da raiz desta cópia)

| Para | Rode |
|---|---|
| Subir tudo (deps, hook, banco, seed, API, worker, front) | `node scripts/subir.mjs` |
| Derrubar o que esta cópia subiu | `node scripts/derrubar.mjs` |
| Rodar os gates | `node scripts/gates.mjs` |
| Rodar a suíte caixa-preta contra esta cópia | `node scripts/caixa-preta.mjs` |
| Só instalar dependências e ativar o hook | `node scripts/subir.mjs --so-deps` |

- A subida informa os endereços do front e da API, o banco e a pasta de anexos **desta** cópia; os mesmos dados ficam em `.balcao/estado.json`. Nunca presuma porta: leia de lá.
- Pode subir de novo sem derrubar. Cada clone ou worktree tem portas, banco, anexos e worker próprios; não mexa em processo ou container de outra cópia.
- Logs: `.balcao/logs/`. Detalhe em [docs/ambiente.md](docs/ambiente.md).

## Antes de dizer que terminou

1. `node scripts/gates.mjs` sem nenhuma violação. A saída lista `<ID> <arquivo> <detalhe>`; corrija o código, nunca a regra.
2. `node scripts/caixa-preta.mjs` passando, se mexeu em `api/`. Ela é o contrato da API HTTP: rotas, corpos, status e códigos de erro não mudam.

O hook de pre-commit roda os gates e bloqueia o commit se falharem.

## Contas da seed

| Papel | E-mail | Senha |
|---|---|---|
| admin | `admin@balcao.dev` | `Admin@123` |
| atendente | `agente@balcao.dev` | `Agente@123` |
| cliente | `cliente@balcao.dev` | `Cliente@123` |

## Regras de camada (os gates barram)

- `api/src/http/` só fala com `services/`: nada de `@prisma/client` nem de `repositories/` (G4).
- `api/src/services/` não conhece `express`, `multer` nem `http/`, nem em `import type` (G6). Erro de regra de negócio é `DomainError`, de `api/src/domain/errors.ts`.
- `@prisma/client` só em `api/src/repositories/` (P2); `openai` só em `api/src/integrations/` (G7).
- Ambiente só em `config/`: `process.env` em `api/src/config/`, `import.meta.env` em `web/src/config/` (G5). Endereço fixo (`localhost`, `/tmp`) também só ali (P1).
- `web/` não importa nada de `api/` (G8). Sem import circular (G9) e sem arquivo, export ou dependência sem uso (G10).
- Sem `any`, sem variável ou import sem uso (G2) e sem comentário de supressão (P3).
- Quem liga as camadas é `api/src/main.ts` (API) e `api/src/jobs/triage-worker.ts` (worker, processo separado).

## Não faça

- Não renomeie nem mova: `api/src/{main.ts,config,domain,http,services,repositories,integrations}`, `api/src/jobs/triage-worker.ts`, `web/src/main.tsx`. Teste unitário fica ao lado do código (`api/src/**/*.test.ts`).
- Não edite `blackbox/` nem `kit-gates/`. Não use `npm install` para instalar o que já está no lockfile: é `npm ci` (a subida já faz).
- Não edite `api/.env` nem `web/.env.local`: são gerados pela subida.
- Não mate processo por porta ou por padrão de nome (`kill -9`, `pkill -f`): acerta processo de outra cópia ou o seu próprio terminal. Use `node scripts/derrubar.mjs`.

## Onde está o detalhe

- [docs/ambiente.md](docs/ambiente.md): subida, isolamento entre cópias, logs, IA, testes.
- [docs/arquitetura.md](docs/arquitetura.md): camadas, fluxo de um pedido, onde colocar código novo.
- [docs/gates.md](docs/gates.md): cada regra, a ferramenta e como testar os próprios gates.
- [docs/incidentes.md](docs/incidentes.md): erros de agentes e o que mudou no harness. Errou algo que o harness deixou passar? Registre ali junto com a correção.
