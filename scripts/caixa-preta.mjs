#!/usr/bin/env node
// Roda a suíte caixa-preta (blackbox/) contra a API DESTA cópia.
// Precisa da cópia no ar: node scripts/subir.mjs

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { RAIZ, lerEstado } from './lib/copia.mjs'

const { api } = lerEstado()
const noAr = api && (await fetch(`${api}/api/health`).then((r) => r.status === 200, () => false))
if (!noAr) {
  console.error('A API desta cópia não está no ar. Rode: node scripts/subir.mjs')
  process.exit(2)
}

const pasta = join(RAIZ, 'blackbox')
if (!existsSync(join(pasta, 'node_modules'))) {
  const ci = spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: pasta, stdio: 'inherit' })
  if (ci.status !== 0) process.exit(ci.status ?? 1)
}
console.log(`> caixa-preta contra ${api}`)
const r = spawnSync('npm', ['test', '--', ...process.argv.slice(2)], { cwd: pasta, stdio: 'inherit', env: { ...process.env, API_URL: api } })
process.exit(r.status ?? 1)
