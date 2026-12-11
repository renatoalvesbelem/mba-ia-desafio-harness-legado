// O que é desta cópia do repositório (clone ou worktree): identidade, estado,
// portas e processos. Tudo que a subida cria fica em .balcao/ ou leva o id da
// cópia no nome, e é por isso que duas cópias não se enxergam.

import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const RAIZ = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'))
export const PASTA = join(RAIZ, '.balcao')
export const PASTA_LOGS = join(PASTA, 'logs')
export const PASTA_ANEXOS = join(PASTA, 'uploads')
const ARQUIVO_ESTADO = join(PASTA, 'estado.json')

// Ex.: /home/eu/copia-b -> id "copia-b-3fa91c". O hash do caminho evita que
// duas pastas com o mesmo nome (em lugares diferentes) dividam banco.
export function identidade() {
  const nome = basename(RAIZ).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'copia'
  const hash = createHash('sha1').update(RAIZ).digest('hex').slice(0, 6)
  const id = `${nome}-${hash}`
  return {
    id,
    projeto: `balcao-${id}`, // projeto do docker compose (container, rede e volume)
    banco: `balcao_${id.replace(/-/g, '_')}`,
    vaga: parseInt(hash, 16) % 300, // ponto de partida das portas desta cópia
  }
}

export function lerEstado() {
  try {
    return JSON.parse(readFileSync(ARQUIVO_ESTADO, 'utf8'))
  } catch {
    return {}
  }
}

export function gravarEstado(estado) {
  mkdirSync(PASTA, { recursive: true })
  writeFileSync(ARQUIVO_ESTADO, `${JSON.stringify(estado, null, 2)}\n`)
}

// --- portas -------------------------------------------------------------------

function escuta(porta, host) {
  return new Promise((resolver) => {
    const servidor = net.createServer()
    servidor.once('error', (erro) => resolver(['EAFNOSUPPORT', 'EADDRNOTAVAIL'].includes(erro.code)))
    servidor.listen({ port: porta, host, exclusive: true }, () => servidor.close(() => resolver(true)))
  })
}

export async function portaLivre(porta) {
  return (await escuta(porta, '0.0.0.0')) && (await escuta(porta, '::')) && (await escuta(porta, '127.0.0.1')) && (await escuta(porta, '::1'))
}

// Tenta primeiro a porta que a cópia já usava; senão, procura a partir da vaga.
export async function escolherPorta(anterior, base, ocupadas = []) {
  const candidatas = [anterior, ...Array.from({ length: 400 }, (_, i) => base + i)].filter((p) => Number.isInteger(p))
  for (const porta of candidatas) {
    if (!ocupadas.includes(porta) && (await portaLivre(porta))) return porta
  }
  throw new Error(`Nenhuma porta livre a partir de ${base}.`)
}

// --- processos ----------------------------------------------------------------

// Processos que a subida desta cópia iniciou: API e worker (tsx) e front (vite).
// A busca é pelo caminho da cópia na linha de comando, então não depende de
// arquivo de pid e nunca alcança os processos de outra cópia.
const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const DESTA_COPIA = new RegExp(`${escapar(RAIZ)}/(api|web)/node_modules/(tsx|vite|esbuild|@esbuild)/`)

export function processosDaCopia() {
  const saida = execFileSync('ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return saida
    .split('\n')
    .map((linha) => /^\s*(\d+)\s+(.*)$/.exec(linha))
    .filter((m) => m && Number(m[1]) !== process.pid && DESTA_COPIA.test(m[2]))
    .map((m) => ({ pid: Number(m[1]), comando: m[2] }))
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

export async function encerrarProcessos() {
  const iniciais = processosDaCopia()
  for (const sinal of ['SIGTERM', 'SIGKILL']) {
    for (const { pid } of processosDaCopia()) {
      try {
        process.kill(pid, sinal)
      } catch {
        // já terminou
      }
    }
    for (let i = 0; i < 25 && processosDaCopia().length > 0; i++) await dormir(200)
    if (processosDaCopia().length === 0) break
  }
  return iniciais.length
}

// --- docker ---------------------------------------------------------------------

export function compose(args, { env = {}, silencioso = false } = {}) {
  const { projeto } = identidade()
  const r = spawnSync('docker', ['compose', '-p', projeto, '-f', join(RAIZ, 'docker-compose.yml'), ...args], {
    cwd: RAIZ,
    env: { ...process.env, ...env },
    encoding: 'utf8',
  })
  if (r.error) return { codigo: 127, saida: String(r.error.message) }
  const saida = `${r.stdout ?? ''}${r.stderr ?? ''}`
  if (!silencioso && r.status !== 0) process.stderr.write(saida)
  return { codigo: r.status ?? 1, saida }
}

// Porta em que o Postgres desta cópia já está publicado (null se não está no ar).
export function portaDoBancoNoAr() {
  const r = compose(['port', 'db', '5432'], { silencioso: true })
  const m = r.codigo === 0 ? /:(\d+)\s*$/.exec(r.saida.trim()) : null
  return m ? Number(m[1]) : null
}

export const temArquivo = (...partes) => existsSync(join(RAIZ, ...partes))
