# Arquitetura

## Camadas da API

```
api/src/
  main.ts                  entrada da API: liga repositories -> services -> http e escuta a porta
  jobs/triage-worker.ts    entrada do worker (processo separado): repositories + integrations
  config/                  único lugar que lê process.env
  domain/                  tipos e erros de negócio, sem dependência de framework
  http/                    Express: app, rotas, middlewares e tradução de erro para status
  services/                regras de negócio
  repositories/            único lugar que importa @prisma/client
  integrations/            cliente de IA (fake e OpenAI); único lugar que importa openai
```

Quem pode importar quem:

| De | Pode importar | Não pode (regra) |
|---|---|---|
| `http/` | `services/`, `domain/`, `config/` | `repositories/`, `@prisma/client` (G4), `openai` (G7) |
| `services/` | `domain/`, `config/`, interfaces de `repositories/`, outros services | `http/`, `express`, `multer` (G6), `@prisma/client` (P2), `openai` (G7) |
| `repositories/` | `domain/`, `config/`, `@prisma/client` | |
| `integrations/` | `domain/`, `config/`, `openai` | |
| `jobs/` | `repositories/`, `integrations/`, `config/` | `@prisma/client` (P2) |
| `main.ts` | tudo: é a raiz de composição | |

## Fluxo de um pedido

1. `http/routes/*.ts` exporta uma fábrica (`ticketRoutes(tickets, attachments, suggestions)`) que recebe os services prontos. A rota valida o que é de HTTP, pega o usuário com `currentUser(req)` (de `http/middlewares/auth.ts`) e chama o service.
2. O service aplica a regra. Quando algo não pode, lança `DomainError(kind, code, message)`, de `domain/errors.ts`. Ele não sabe o que é status HTTP.
3. `http/errors.ts` traduz o `kind` para o status (`validation` 422, `unauthorized` 401, `forbidden` 403, `not_found` 404, `conflict` 409, `payload_too_large` 413, `unsupported_media_type` 415) e responde `{ "error": code, "message": message }`.
4. O acesso a dados é sempre por um repository, que devolve tipos de `domain/`.

`main.ts` cria os repositories e os services e passa tudo para `createApp(deps)`, de `http/app.ts`.

## Onde colocar código novo

- Rota nova: fábrica em `http/routes/`, registrada em `http/app.ts`; a dependência entra por `AppDeps` e é criada em `main.ts`.
- Regra nova: em um service, com teste ao lado (`*.test.ts`), usando repositories falsos em memória. Teste unitário não pode precisar de banco nem de variável de ambiente.
- Consulta nova: método no repository (interface + implementação com Prisma).
- Variável de ambiente nova: em `api/src/config/settings.ts` (com padrão) e em `scripts/subir.mjs`, se o valor muda por cópia. `config/env.ts` é a parte estrita (exige `DATABASE_URL`) e só é carregada por `repositories/prisma.ts`.
- Upload: a rota converte o arquivo do multer para `UploadedFile` (`domain/upload.ts`) antes de chamar o service.

## Worker

`jobs/triage-worker.ts` roda a cada `TRIAGE_INTERVAL_MS`: busca até 10 chamados pendentes pelo repository, classifica com `integrations/ai-client.ts` e grava categoria, prioridade e `triageStatus`. Com `[falha-ia]` no título, a IA fake falha de propósito e o chamado fica `failed`.

## Front

```
web/src/
  main.tsx        entrada e rotas
  config/env.ts   único lugar que lê import.meta.env (endereço da API)
  api/            chamadas à API e os tipos das respostas, declarados no próprio front
  pages/, components/, utils/
```

O front não importa nada de `api/` (G8): os tipos das respostas são repetidos em `web/src/api/`. Se o contrato da API mudar, mude os dois lados.
