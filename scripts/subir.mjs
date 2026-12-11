#!/usr/bin/env node
// Sobe o Balcão inteiro para ESTA cópia do repositório: dependências, hook do
// Git, Postgres, migrations, seed, API, worker e front. Pode rodar de novo a
// qualquer momento (reinicia API, worker e front e mantém o banco).
//
//   node scripts/subir.mjs            sobe tudo
//   node scripts/subir.mjs --so-deps  só instala dependências e ativa o hook

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  PASTA_ANEXOS,
  PASTA_LOGS,
  RAIZ,
  compose,
  encerrarProcessos,
  escolherPorta,
  gravarEstado,
  identidade,
  lerEstado,
  portaDoBancoNoAr,
  processosDaCopia,
} from './lib/copia.mjs'

const SO_DEPS = process.argv.includes('--so-deps')
const copia = identidade()
const dormir = (ms) => new Promise((r) => setTimeout(r, ms))
const passo = (texto) => console.log(`> ${texto}`)

function falhar(mensagem, log) {
  console.error(`\nERRO: ${mensagem}`)
  if (log && existsSync(log)) {
    console.error(`--- últimas linhas de ${log}`)
    console.error(readFileSync(log, 'utf8').split('\n').slice(-25).join('\n'))
  }
  process.exit(1)
}

function executar(comando, args, { cwd = RAIZ, env = {}, erro }) {
  const r = spawnSync(comando, args, { cwd, env: { ...process.env, ...env }, encoding: 'utf8' })
  if (r.status !== 0) {
    process.stderr.write(`${r.stdout ?? ''}${r.stderr ?? ''}`)
    falhar(r.error ? `${erro} (${r.error.message})` : erro)
  }
  return r.stdout
}

// --- 1. pré-requisitos ----------------------------------------------------------
const [maior, menor] = process.versions.node.split('.').map(Number)
if (maior < 20 || (maior === 20 && menor < 19)) falhar(`Node.js ${process.versions.node} é antigo demais: use uma versão LTS (20.19 ou mais nova).`)

// --- 2. dependências (npm ci respeita o lockfile como ele está) -----------------
function instalar(pasta) {
  const lock = readFileSync(join(RAIZ, pasta, 'package-lock.json'))
  const marca = join(RAIZ, pasta, 'node_modules', '.balcao-lock')
  const hash = createHash('sha1').update(lock).digest('hex')
  if (existsSync(marca) && readFileSync(marca, 'utf8') === hash) return false
  passo(`instalando dependências de ${pasta === '.' ? 'raiz (ferramentas de gate)' : pasta}/`)
  executar('npm', ['ci', '--no-audit', '--no-fund'], { cwd: join(RAIZ, pasta), erro: `npm ci falhou em ${pasta}` })
  writeFileSync(marca, hash)
  return true
}

instalar('.')
const instalouApi = instalar('api')
instalar('web')
const prisma = join(RAIZ, 'api/node_modules/prisma/build/index.js')
if (instalouApi || !existsSync(join(RAIZ, 'api/node_modules/.prisma/client/index.js'))) {
  executar(process.execPath, [prisma, 'generate'], { cwd: join(RAIZ, 'api'), erro: 'prisma generate falhou' })
}

// --- 3. hook do Git (gates antes de cada commit) ------------------------------
const dentroDoGit = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: RAIZ, encoding: 'utf8' }).status === 0
if (dentroDoGit) executar('git', ['config', 'core.hooksPath', '.githooks'], { erro: 'não consegui ativar o hook do Git' })

if (SO_DEPS) {
  console.log('Dependências instaladas e hook ativo. Gates: node scripts/gates.mjs')
  process.exit(0)
}

// --- 4. para o que esta cópia já tinha no ar e escolhe as portas ---------------
if (spawnSync('docker', ['info'], { encoding: 'utf8' }).status !== 0) {
  falhar('o Docker não está respondendo (`docker info` falhou). Abra o Docker e rode de novo.')
}
const parados = await encerrarProcessos()
if (parados > 0) passo('reiniciando API, worker e front desta cópia')

const anterior = lerEstado().portas ?? {}
const portas = {}
portas.banco = portaDoBancoNoAr() ?? (await escolherPorta(anterior.banco, 15400 + copia.vaga))
portas.api = await escolherPorta(anterior.api, 4200 + copia.vaga, [portas.banco])
portas.web = await escolherPorta(anterior.web, 5200 + copia.vaga, [portas.banco, portas.api])

const urlApi = `http://localhost:${portas.api}`
const urlWeb = `http://localhost:${portas.web}`
const urlBanco = `postgresql://balcao:balcao@localhost:${portas.banco}/${copia.banco}`
gravarEstado({ id: copia.id, portas, api: urlApi, web: urlWeb, banco: urlBanco, anexos: PASTA_ANEXOS })

// --- 5. configuração gerada (a única fonte é este script) ----------------------
function valorAtual(arquivo, chave) {
  try {
    const m = new RegExp(`^${chave}=(.*)$`, 'm').exec(readFileSync(arquivo, 'utf8'))
    return m ? m[1].replace(/^"|"$/g, '') : undefined
  } catch {
    return undefined
  }
}
const envApi = join(RAIZ, 'api/.env')
// A IA é fake por padrão; se alguém trocou o modo ou pôs uma chave, a subida respeita.
const modoIa = valorAtual(envApi, 'AI_MODE') || 'fake'
const chaveIa = valorAtual(envApi, 'OPENAI_API_KEY') || ''
mkdirSync(PASTA_ANEXOS, { recursive: true })
mkdirSync(PASTA_LOGS, { recursive: true })
writeFileSync(
  envApi,
  [
    '# Gerado por scripts/subir.mjs para esta cópia. Só AI_MODE e OPENAI_API_KEY são preservados entre subidas.',
    `DATABASE_URL="${urlBanco}"`,
    `DATABASE_URL_TEST="${urlBanco}_test"`,
    `JWT_SECRET="dev-secret-${copia.id}"`,
    `AI_MODE="${modoIa}"`,
    `OPENAI_API_KEY="${chaveIa}"`,
    `UPLOAD_DIR="${PASTA_ANEXOS}"`,
    `PORT=${portas.api}`,
    'TRIAGE_INTERVAL_MS=2000',
    `CORS_ORIGIN="${urlWeb}"`,
    '',
  ].join('\n'),
)
writeFileSync(join(RAIZ, 'web/.env.local'), `# Gerado por scripts/subir.mjs para esta cópia.\nVITE_API_URL=${urlApi}\n`)

// --- 6. banco: container próprio da cópia, migrations e seed -------------------
passo(`banco ${copia.banco} (container do projeto ${copia.projeto}, porta ${portas.banco})`)
const subiuBanco = compose(['up', '-d', '--wait'], { env: { BALCAO_DB_PORT: String(portas.banco), BALCAO_DB_NAME: copia.banco } })
if (subiuBanco.codigo !== 0) falhar('o Postgres desta cópia não subiu (saída do docker compose acima).')

passo('migrations e seed')
const envBanco = { DATABASE_URL: urlBanco }
executar(process.execPath, [prisma, 'migrate', 'deploy'], { cwd: join(RAIZ, 'api'), env: envBanco, erro: 'as migrations falharam' })
const tsx = join(RAIZ, 'api/node_modules/tsx/dist/cli.mjs')
executar(process.execPath, [tsx, '--env-file=.env', 'prisma/seed.ts'], { cwd: join(RAIZ, 'api'), erro: 'a seed falhou' })

// --- 7. API, worker e front, em segundo plano ----------------------------------
function iniciar(nome, cwd, args) {
  const log = join(PASTA_LOGS, `${nome}.log`)
  const saida = openSync(log, 'w')
  const filho = spawn(process.execPath, args, { cwd: join(RAIZ, cwd), detached: true, stdio: ['ignore', saida, saida] })
  filho.unref()
  return log
}

passo('API, worker e front')
const logApi = iniciar('api', 'api', [tsx, 'watch', '--env-file=.env', 'src/main.ts'])
const logWorker = iniciar('worker', 'api', [tsx, 'watch', '--env-file=.env', 'src/jobs/triage-worker.ts'])
const logWeb = iniciar('web', 'web', [join(RAIZ, 'web/node_modules/vite/bin/vite.js'), '--port', String(portas.web), '--strictPort'])

async function esperar(descricao, log, teste) {
  for (let i = 0; i < 150; i++) {
    try {
      if (await teste()) return
    } catch {
      // ainda subindo
    }
    await dormir(400)
  }
  falhar(`${descricao} não respondeu em 60s.`, log)
}

await esperar('A API', logApi, async () => (await fetch(`${urlApi}/api/health`)).status === 200)
await esperar('O front', logWeb, async () => (await fetch(urlWeb)).status === 200)
await esperar('O worker', logWorker, () => {
  const rodando = processosDaCopia().some((p) => p.comando.includes('src/jobs/triage-worker.ts'))
  return rodando && readFileSync(logWorker, 'utf8').includes('worker')
})

// --- 8. prova de que a seed entra ----------------------------------------------
const login = await fetch(`${urlApi}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'cliente@balcao.dev', password: 'Cliente@123' }),
})
if (login.status !== 200) falhar(`o login da conta da seed respondeu ${login.status}.`, logApi)

console.log(`
Balcão no ar (cópia ${copia.id})
  Front:   ${urlWeb}
  API:     ${urlApi}
  Banco:   ${urlBanco}
  Anexos:  ${PASTA_ANEXOS}
  Worker:  rodando (triagem a cada 2s, IA em modo ${modoIa})
  Logs:    ${PASTA_LOGS}
  Contas:  cliente@balcao.dev / Cliente@123 (demais em AGENTS.md)

Caixa-preta: node scripts/caixa-preta.mjs    Gates: node scripts/gates.mjs    Derrubar: node scripts/derrubar.mjs`)
