#!/usr/bin/env node
// Derruba tudo que a subida DESTA cópia iniciou: API, worker, front e o
// container do Postgres. Outras cópias não são tocadas.
//
//   node scripts/derrubar.mjs            para tudo e mantém os dados
//   node scripts/derrubar.mjs --limpar   também apaga o banco, os anexos e os logs

import { rmSync } from 'node:fs'
import { PASTA, compose, encerrarProcessos, identidade } from './lib/copia.mjs'

const LIMPAR = process.argv.includes('--limpar')
const copia = identidade()

const parados = await encerrarProcessos()
console.log(parados > 0 ? `> API, worker e front encerrados (${parados} processos)` : '> nenhum processo desta cópia estava rodando')

const r = compose(['down', '--remove-orphans', ...(LIMPAR ? ['--volumes'] : [])], { silencioso: true })
if (r.codigo !== 0) {
  process.stderr.write(r.saida)
  console.error('\nERRO: não consegui derrubar o Postgres desta cópia (o Docker está aberto?).')
  process.exit(1)
}
console.log(`> Postgres do projeto ${copia.projeto} removido${LIMPAR ? ', com o volume de dados' : ' (os dados ficam no volume)'}`)

if (LIMPAR) {
  rmSync(PASTA, { recursive: true, force: true })
  console.log('> anexos, logs e estado apagados (.balcao/)')
}
console.log(`Cópia ${copia.id} derrubada.`)
