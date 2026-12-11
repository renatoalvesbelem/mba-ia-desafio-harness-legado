# Ambiente

Cada cópia do repositório (clone ou worktree) tem o seu Balcão completo: portas, banco, pasta de anexos e worker próprios. Nada é dividido, então vários agentes trabalham ao mesmo tempo sem se atrapalhar.

## Comandos

Todos rodam a partir da raiz da cópia e só enxergam a cópia em que estão.

| Comando | O que faz |
|---|---|
| `node scripts/subir.mjs` | Instala dependências (`npm ci`), ativa o hook, sobe o Postgres da cópia, roda migrations e seed, inicia API, worker e front e informa os endereços. |
| `node scripts/subir.mjs --so-deps` | Só instala dependências e ativa o hook. Serve para rodar os gates sem subir nada. |
| `node scripts/derrubar.mjs` | Encerra API, worker e front e remove o container do Postgres. Os dados ficam no volume. |
| `node scripts/derrubar.mjs --limpar` | O mesmo, e apaga o volume do banco e a pasta `.balcao/` (anexos, logs, estado). |
| `node scripts/caixa-preta.mjs` | Roda a suíte `blackbox/` contra a API desta cópia. |
| `node scripts/gates.mjs` | Roda os gates ([gates.md](gates.md)). |

A subida pode ser repetida a qualquer momento, sem derrubar antes: ela reinicia API, worker e front, mantém o banco e as portas e roda a seed de novo (a seed regrava as três contas e não duplica os chamados de exemplo).

## O que a subida informa

```
Balcão no ar (cópia copia-b-3fa91c)
  Front:   http://localhost:5364
  API:     http://localhost:4364
  Banco:   postgresql://balcao:balcao@localhost:15564/balcao_copia_b_3fa91c
  Anexos:  /caminho/da/copia-b/.balcao/uploads
  Worker:  rodando (triagem a cada 2s, IA em modo fake)
  Logs:    /caminho/da/copia-b/.balcao/logs
```

Os mesmos dados ficam em `.balcao/estado.json`. Abra o front pelo endereço informado (com `localhost`): a API só aceita essa origem no CORS.

## Como as cópias são isoladas

| Recurso | Como fica por cópia |
|---|---|
| Identidade | `<nome da pasta>-<hash do caminho>`, por exemplo `copia-b-3fa91c`. |
| Portas | Escolhidas na primeira subida, a partir de uma faixa que depende do hash (API a partir de 4200, front de 5200, banco de 15400), sempre testando se a porta está livre. Ficam gravadas em `.balcao/estado.json` e são reaproveitadas. |
| Banco | Um container Postgres por cópia: projeto do Compose `balcao-<id>`, banco `balcao_<id>`, volume próprio. |
| Anexos | `.balcao/uploads/` dentro da cópia. |
| Worker | Um processo por cópia, lendo o banco da cópia. |
| Front → API | A subida grava `web/.env.local` com `VITE_API_URL` da API da cópia. |
| API → front (CORS) | A subida grava `CORS_ORIGIN` com o endereço do front da cópia. |
| Token | `JWT_SECRET` leva o id da cópia: um token de uma cópia não vale na outra. |

`api/.env` e `web/.env.local` são gerados pela subida e ignorados pelo Git. Não edite na mão; a exceção é `AI_MODE` e `OPENAI_API_KEY` em `api/.env`, que a subida preserva.

A derrubada acha os processos pelo caminho da cópia na linha de comando (`<cópia>/api/node_modules/tsx`, `<cópia>/web/node_modules/vite`), sem arquivo de pid, e por isso nunca alcança outra cópia.

## Logs e diagnóstico

- `.balcao/logs/api.log`, `worker.log` e `web.log`: saída de cada processo desde a última subida.
- API e worker rodam com `tsx watch`: salvar um arquivo de `api/src/` reinicia o processo sozinho.
- Se a subida falhar, ela mostra o fim do log do processo que não respondeu.
- "O Docker não está respondendo": o Docker precisa estar aberto antes da subida.

## IA

O padrão é `AI_MODE=fake`: a triagem classifica por palavras-chave e não usa chave nenhuma. Para testar a falha da triagem, ponha `[falha-ia]` no título do chamado. Para usar a OpenAI, troque `AI_MODE` para `openai` e preencha `OPENAI_API_KEY` em `api/.env` e suba de novo.

## Testes

- Unitários (`api/src/**/*.test.ts`): `cd api && npm test`. Não usam banco nem variável de ambiente. Fazem parte dos gates (G3).
- Caixa-preta: `node scripts/caixa-preta.mjs`, com a cópia no ar. É o contrato da API HTTP.
- Integração (`api/test/integration/`): usam um banco separado, que precisa ser criado e migrado uma vez por cópia. Com a cópia no ar, a partir de `api/`:

```bash
node --env-file=.env -e "const {execSync}=require('child_process');const u=new URL(process.env.DATABASE_URL_TEST);execSync('npx prisma migrate deploy',{stdio:'inherit',env:{...process.env,DATABASE_URL:u.href}})"
npm run test:integration
```

O `prisma migrate deploy` cria o banco de teste se ele não existir.
