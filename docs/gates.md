# Gates

Um comando roda tudo, nunca para na primeira falha e sai com código diferente de zero se qualquer regra falhar:

```bash
node scripts/gates.mjs               # todas as verificações (uns 5 segundos)
node scripts/gates.mjs tipos lint    # só alguns grupos
```

A saída termina com uma linha por violação, sempre no formato `<ID> <arquivo> <detalhe>`:

```
G4 api/src/http/routes/stats.ts importa api/src/repositories/prisma.ts
G10 api/package.json left-pad (dependência sem uso)
```

Corrija o código, não a regra: comentário de supressão não tem efeito (e é a regra P3) e nenhum arquivo de `api/src/` ou `web/src/` fica fora das verificações. As únicas exceções são as pastas `config/`, que são o lugar que a G5 e a P1 reservam para o ambiente e os endereços.

## Regras

| ID | O que barra | Grupo | Ferramenta | Configuração |
|---|---|---|---|---|
| G1 | Erro de tipo em `api/` e em `web/` | `tipos` | `tsc --noEmit` de cada projeto | `api/tsconfig.json`, `web/tsconfig.json` |
| G2 | Lint com erro ou warning (variável e import sem uso, `any` explícito e o resto do recomendado) | `lint` | ESLint + typescript-eslint, com `--max-warnings 0` | `eslint.config.mjs` |
| G3 | Teste unitário da API (`api/src/**/*.test.ts`) que não roda ou não passa | `testes` | Vitest | `api/vitest.config.mts` |
| G4 | `api/src/http/` importando `@prisma/client` ou `api/src/repositories/` | `arquitetura` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G5 | `process.env` fora de `api/src/config/`; `import.meta.env` fora de `web/src/config/` | `lint` | ESLint, regra `balcao/env-fora-da-config` | `harness/eslint-plugin-balcao.mjs` |
| G6 | `api/src/services/` importando `express`, `multer` ou `api/src/http/` (inclusive tipo) | `arquitetura` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G7 | `openai` importado fora de `api/src/integrations/` | `arquitetura` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G8 | `web/` importando arquivos de `api/` (inclusive tipo) | `arquitetura` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G9 | Import circular em `api/src/` ou `web/src/` | `arquitetura` | dependency-cruiser | `.dependency-cruiser.cjs` |
| G10 | Arquivo, export (inclusive de tipo) ou dependência sem uso | `codigo-morto` | Knip | `api/knip.json`, `web/knip.json` |
| P1 | Endereço fixo (`localhost`, `127.0.0.1`, `0.0.0.0`, `/tmp`) fora de `config/` | `lint` | ESLint, regra `balcao/sem-endereco-fixo` | `harness/eslint-plugin-balcao.mjs` |
| P2 | `@prisma/client` importado em `api/src/` fora de `repositories/` | `arquitetura` | dependency-cruiser | `.dependency-cruiser.cjs` |
| P3 | Comentário de supressão em `api/src/` ou `web/src/` | `supressoes` | busca de texto do próprio `scripts/gates.mjs` | `scripts/gates.mjs` |

### Import só de tipo (G6, G8, P2)

`import type` some na compilação, então uma ferramenta que olha o JavaScript gerado não vê nada. O dependency-cruiser roda com `tsPreCompilationDeps: true`, que lê os imports do TypeScript antes de compilar: `import type { Request } from 'express'` dentro de `services/` conta como violação do mesmo jeito que um import de valor. Ciclos formados só por tipos também contam na G9.

### Ambiente (G5)

A regra olha a árvore do código, não o texto. Além de `process.env.X` e `import.meta.env.X`, ela barra as outras formas de chegar no mesmo lugar: `process['env']`, `const { env } = process`, `globalThis.process.env`, `import { env } from 'node:process'`, guardar `process` ou `import.meta` numa variável. `process.exit()` e `import.meta.url` continuam livres.

## Regras próprias

Motivação de cada uma; os exemplos de violação ficam em [`regras-proprias/`](../regras-proprias/README.md).

### P1: endereço fixo só em `config/`

O Balcão achava que era a única cópia no mundo. A origem do CORS era `http://localhost:5173` dentro de `http/app.ts`, o front caía em `http://localhost:4000` em três arquivos diferentes e os anexos iam para `/tmp/balcao/uploads`. Nada disso aparecia com uma cópia só; com duas worktrees, o front de uma falava com a API da outra e os anexos se misturavam. A G5 obriga a ler o ambiente em `config/`, mas não impede ninguém de escrever o endereço direto no código e nem ler ambiente nenhum. A P1 fecha esse lado: host local e pasta temporária só podem aparecer como valor padrão dentro de `config/`.

### P2: `@prisma/client` só em `repositories/`

A G4 tira o Prisma das rotas, mas o worker de triagem criava o próprio `PrismaClient`, com a própria leitura de `DATABASE_URL`, fora de qualquer camada. Era uma segunda conexão com configuração paralela, que nenhuma regra via. Com a P2, tudo que fala com o banco passa por `repositories/` (em `http/` a G4 já cobre o mesmo caso, então lá a P2 não repete a linha). A seed e os testes de integração ficam fora de `api/src/` e podem usar o Prisma direto.

### P3: nenhum comentário de supressão

Gate que pode ser desligado com um comentário não é gate. `eslint-disable`, `@ts-ignore`, `@ts-expect-error` e `@ts-nocheck` em `api/src/` ou `web/src/` falham com ID próprio, para que a saída diga o que aconteceu de verdade em vez de simplesmente passar. O ESLint também roda com `noInlineConfig`, então um `eslint-disable` não desliga regra nenhuma.

## Hook de pre-commit

`.githooks/pre-commit` roda `node scripts/gates.mjs tipos lint testes arquitetura codigo-morto supressoes` e bloqueia o commit se algo falhar. Quem ativa é a subida (`git config core.hooksPath .githooks`), então num clone novo basta `node scripts/subir.mjs` (ou `node scripts/subir.mjs --so-deps`, que não sobe nada).

## Testando os próprios gates

Sempre que mexer na configuração de uma ferramenta, rode os dois kits. Uma opção errada desliga uma regra sem aviso e os gates continuam passando.

```bash
bash kit-gates/verificar.sh . "node scripts/gates.mjs"         # G1 a G10
bash regras-proprias/verificar.sh . "node scripts/gates.mjs"   # P1 a P3
```

Os dois exigem `git status` limpo.
