# Regras próprias do Balcão: exemplos de violação

Além das invariantes G1 a G10, os gates barram três regras que nasceram de problemas reais deste repositório (motivação em [docs/gates.md](../docs/gates.md)):

| ID | Regra |
|---|---|
| P1 | Endereço fixo (`localhost`, `127.0.0.1`, `/tmp`) só em `api/src/config/` e `web/src/config/`. |
| P2 | `@prisma/client` só é importado em `api/src/repositories/`. |
| P3 | Nenhum comentário de supressão em `api/src/` e `web/src/`. |

Cada pasta em `violacoes/` é um exemplo no mesmo formato do `kit-gates/`: um `manifesto` e os arquivos que são plantados (terminam em `.modelo` para nenhuma ferramenta os ler enquanto estão guardados aqui).

## Como aplicar

Com o `git status` limpo e as dependências instaladas, a partir da raiz:

```bash
bash regras-proprias/verificar.sh . "node scripts/gates.mjs"
bash regras-proprias/verificar.sh . "node scripts/gates.mjs" P2
```

O `verificar.sh` daqui é um link para o do `kit-gates/`: ele planta uma violação de cada vez, roda os gates, confere a linha com o ID e o arquivo e desfaz. O resultado esperado é `barrada` em todas.

Para aplicar uma na mão:

```bash
cp regras-proprias/violacoes/P1-a-link-fixo-na-api/arquivos/api/src/services/link-do-chamado.ts.modelo api/src/services/link-do-chamado.ts
node scripts/gates.mjs        # falha com: P1 api/src/services/link-do-chamado.ts ...
rm api/src/services/link-do-chamado.ts
```
