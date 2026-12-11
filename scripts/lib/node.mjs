// As ferramentas de gate (dependency-cruiser) e o package.json de api/ e web/
// pedem Node 22 ou mais novo. Sem esta conferência, um Node antigo faz uma
// ferramenta quebrar no meio e o erro aparece como se fosse violação de regra.
export function exigirNode() {
  const maior = Number(process.versions.node.split('.')[0])
  if (maior < 22) {
    console.error(`Node.js ${process.versions.node} não serve: o Balcão precisa do Node 22 ou mais novo (LTS atual).`)
    console.error('Troque a versão (ex.: `nvm use 22`) e rode de novo.')
    process.exit(2)
  }
}
