# Registro de incidentes

Cada entrada é um erro real de um agente durante a instalação do harness, com a mudança que impede a repetição. A regra é a do módulo: erro de agente não se corrige só no código, corrige-se no harness (gate, hook, script ou documento), para o próximo agente não cair no mesmo lugar.

Formato: o que aconteceu, o que mudou, o commit da mudança. Para conferir: `git show --stat <hash>`.

## 1. Gates rodados com Node 20 acusaram um import circular que não existia

- **O que aconteceu:** o agente fez um commit a partir de um terminal em que o Node padrão era o 20. O hook rodou os gates, o dependency-cruiser se recusou a iniciar (ele só roda no Node 22 ou mais novo) e a lista final saiu com `G9 .dependency-cruiser.cjs a ferramenta não rodou`. O commit foi bloqueado, o que é certo, mas a mensagem mandava procurar um ciclo de imports. A subida ainda aceitava Node 20.19, então nada avisava antes.
- **Mudança no harness:** `scripts/lib/node.mjs` confere a versão no começo de `scripts/gates.mjs` e de `scripts/subir.mjs` e para com uma mensagem que diz o problema e a saída (`nvm use 22`), com código 2 e sem listar violação nenhuma. O `engines` da raiz passou a pedir Node 22, igual a `api/` e `web/`.
- **Commit:** `022cc5f`

## 2. Caminho de executável escrito de cabeça desligou cinco regras

- **O que aconteceu:** ao escrever o `scripts/gates.mjs`, o agente chamou o dependency-cruiser por `node_modules/dependency-cruiser/bin/dependency-cruise.mjs`, um caminho que ele presumiu e que não existe (o arquivo se chama `dependency-cruiser.mjs`). G4, G6, G7, G8 e G9 simplesmente não rodavam. Só apareceu porque o gate trata ferramenta que não roda como falha; se tratasse como "nada a reportar", as cinco regras ficariam desligadas com os gates verdes.
- **Mudança no harness:** os gates não têm mais caminho de executável escrito na mão. A função `bin()` lê o campo `bin` do `package.json` de cada ferramenta (tsc, eslint, vitest, depcruise, knip) e falha com o nome do pacote se o executável não estiver declarado. Continua valendo a regra de que ferramenta que não roda derruba o gate.
- **Commit:** `b726869`

## 3. A legenda dos gates foi contada como violação

- **O que aconteceu:** o agente que corrigia o front usava `node scripts/gates.mjs | grep web/` para saber se tinha terminado. Com o front já limpo, a busca ainda devolvia uma linha: a legenda da G5, que dizia "import.meta.env só em web/src/config/". Ele percebeu e avisou no relatório, mas é o tipo de coisa que faz um agente procurar uma violação que não existe ou, pior, concluir que o resto da lista também é ruído.
- **Mudança no harness:** a legenda das regras em `scripts/gates.mjs` não cita mais caminho nenhum ("variável de ambiente só é lida na pasta config"). Depois disso, toda linha da saída que contém um caminho de `api/` ou `web/` é uma violação, no formato `<ID> <arquivo> <detalhe>`.
- **Commit:** `b726869` (o mesmo do incidente 2: as duas mudanças entraram juntas no `scripts/gates.mjs`)

## 4. `pkill -f` para parar a API matou o terminal do próprio agente

- **O que aconteceu:** para derrubar a API e o worker que tinha subido pelo README antigo, o agente usou `pkill -f` com um padrão do caminho do projeto. O padrão também casava com a linha de comando do shell que estava rodando o `pkill`, e o terminal morreu no meio da tarefa (código 144), sem derrubar o banco. O `CLAUDE.md` antigo ensinava exatamente isso: "se der EADDRINUSE, use `kill -9` no processo que está na porta". Com várias cópias no ar, o mesmo hábito derruba a API de outro agente.
- **Mudança no harness:** `scripts/derrubar.mjs` encerra só os processos cuja linha de comando aponta para o `node_modules` da própria cópia (e nunca o processo que está rodando o script), então não depende de padrão digitado na hora. O `AGENTS.md` passou a proibir `kill -9` e `pkill -f` e a apontar o script.
- **Commits:** `1398397` (script) e `51b860f` (regra no `AGENTS.md`)
