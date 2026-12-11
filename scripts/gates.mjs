#!/usr/bin/env node
// Gates do Balcão: roda todas as verificações (nunca para na primeira falha) e
// termina com a lista das violações, uma por linha: `<ID> <arquivo> [detalhe]`.
//
//   node scripts/gates.mjs                 todas as verificações
//   node scripts/gates.mjs tipos lint      só os grupos pedidos
//
// Grupos: tipos (G1), lint (G2, G5, P1), testes (G3), arquitetura (G4, G6, G7,
// G8, G9, P2), codigo-morto (G10), supressoes (P3). Regras em docs/gates.md.

import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { exigirNode } from './lib/node.mjs'

exigirNode()

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..')
process.chdir(RAIZ)

// Resumo de cada regra, sem caminho de arquivo: assim uma busca por pasta na
// saída (ex.: grep web/) só encontra linhas de violação.
const REGRAS = {
  G1: 'erro de tipo',
  G2: 'lint: variável ou import sem uso, any explícito e o resto do recomendado',
  G3: 'teste unitário da API que não roda ou não passa',
  G4: 'a camada http não importa o Prisma nem os repositories',
  G5: 'variável de ambiente só é lida na pasta config',
  G6: 'services não importam express, multer nem a camada http (nem como tipo)',
  G7: 'o pacote openai só é importado na pasta integrations',
  G8: 'o front não importa arquivos da API (nem como tipo)',
  G9: 'import circular',
  G10: 'arquivo, export ou dependência sem uso',
  P1: 'endereço fixo (host local, pasta temporária) só na pasta config',
  P2: 'o Prisma só é importado nos repositories',
  P3: 'comentário de supressão',
}

const relativo = (caminho) => relative(RAIZ, resolve(RAIZ, caminho)).split(sep).join('/')

function rodar(comando, args, opcoes = {}) {
  return new Promise((resolver) => {
    const filho = spawn(comando, args, { cwd: RAIZ, ...opcoes, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    filho.stdout.on('data', (d) => (stdout += d))
    filho.stderr.on('data', (d) => (stderr += d))
    filho.on('error', (erro) => resolver({ codigo: 127, stdout, stderr: stderr + String(erro) }))
    filho.on('close', (codigo) => resolver({ codigo: codigo ?? 1, stdout, stderr }))
  })
}

const node = (script, args, opcoes) => rodar(process.execPath, [script, ...args], opcoes)

// Caminho do executável de uma ferramenta, lido do package.json dela. Escrever
// o caminho na mão (bin/alguma-coisa.mjs) quebra em silêncio quando o pacote muda.
function bin(pasta, pacote, nome = pacote) {
  const dir = join(RAIZ, pasta, 'node_modules', pacote)
  const declarado = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).bin
  const caminho = typeof declarado === 'string' ? declarado : declarado?.[nome]
  if (!caminho) throw new Error(`o pacote ${pacote} não declara o executável "${nome}"`)
  return join(dir, caminho)
}

// Quando a ferramenta quebra sem apontar arquivo, o gate falha do mesmo jeito.
function falhaDaFerramenta(regra, onde, resultado) {
  const resumo = (resultado.stderr || resultado.stdout).trim().split('\n').slice(-5).join(' | ')
  return { regra, arquivo: onde, detalhe: `a ferramenta não rodou (código ${resultado.codigo}): ${resumo}` }
}

function lerJson(texto) {
  const inicio = texto.indexOf('{') === -1 ? texto.indexOf('[') : Math.min(...['{', '['].map((c) => texto.indexOf(c)).filter((i) => i >= 0))
  return JSON.parse(texto.slice(inicio))
}

// --- G1: tipos -------------------------------------------------------------
async function tipos() {
  const violacoes = []
  for (const projeto of ['api', 'web']) {
    const r = await node(bin(projeto, 'typescript', 'tsc'), ['--noEmit', '--pretty', 'false', '-p', `${projeto}/tsconfig.json`])
    let achou = false
    for (const linha of r.stdout.split('\n')) {
      const m = /^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(linha)
      if (m) {
        achou = true
        violacoes.push({ regra: 'G1', arquivo: relativo(m[1]), detalhe: `linha ${m[2]}: ${m[3]} ${m[4]}` })
      }
    }
    if (r.codigo !== 0 && !achou) violacoes.push(falhaDaFerramenta('G1', `${projeto}/tsconfig.json`, r))
  }
  return violacoes
}

// --- G2, G5, P1: lint ------------------------------------------------------
const REGRA_DO_LINT = { 'balcao/env-fora-da-config': 'G5', 'balcao/sem-endereco-fixo': 'P1' }

async function lint() {
  const r = await node(bin('.', 'eslint'), ['api', 'web', '--format', 'json', '--max-warnings', '0'])
  let arquivos
  try {
    arquivos = lerJson(r.stdout)
  } catch {
    return [falhaDaFerramenta('G2', 'eslint.config.mjs', r)]
  }
  const violacoes = []
  for (const arquivo of arquivos) {
    for (const m of arquivo.messages) {
      violacoes.push({
        regra: REGRA_DO_LINT[m.ruleId] ?? 'G2',
        arquivo: relativo(arquivo.filePath),
        detalhe: `linha ${m.line ?? 0}: ${m.message.split('\n')[0]}${m.ruleId ? ` (${m.ruleId})` : ''}`,
      })
    }
  }
  if (r.codigo !== 0 && violacoes.length === 0) violacoes.push(falhaDaFerramenta('G2', 'eslint.config.mjs', r))
  return violacoes
}

// --- G3: testes unitários da API -------------------------------------------
async function testes() {
  const pasta = mkdtempSync(join(tmpdir(), 'balcao-gates-'))
  const saida = join(pasta, 'vitest.json')
  try {
    const r = await node(bin('api', 'vitest'), ['run', '--reporter=json', `--outputFile=${saida}`], { cwd: join(RAIZ, 'api') })
    let relatorio
    try {
      relatorio = JSON.parse(readFileSync(saida, 'utf8'))
    } catch {
      return [falhaDaFerramenta('G3', 'api/vitest.config.mts', r)]
    }
    const violacoes = []
    for (const arquivo of relatorio.testResults ?? []) {
      if (arquivo.status === 'passed') continue
      const falhas = (arquivo.assertionResults ?? []).filter((t) => t.status === 'failed')
      if (falhas.length === 0) {
        const motivo = (arquivo.message || 'o arquivo de teste não rodou').split('\n')[0]
        violacoes.push({ regra: 'G3', arquivo: relativo(arquivo.name), detalhe: motivo })
      }
      for (const t of falhas) violacoes.push({ regra: 'G3', arquivo: relativo(arquivo.name), detalhe: `falhou: ${t.fullName ?? t.title}` })
    }
    if (r.codigo !== 0 && violacoes.length === 0) violacoes.push(falhaDaFerramenta('G3', 'api/vitest.config.mts', r))
    if ((relatorio.numTotalTests ?? 0) === 0) {
      violacoes.push({ regra: 'G3', arquivo: 'api/vitest.config.mts', detalhe: 'nenhum teste unitário foi encontrado' })
    }
    return violacoes
  } finally {
    rmSync(pasta, { recursive: true, force: true })
  }
}

// --- G4, G6, G7, G8, G9, P2: dependências entre pastas ----------------------
async function arquitetura() {
  const soltos = (pasta) => readdirSync(pasta).filter((n) => /\.(m|c)?(t|j)sx?$/.test(n)).map((n) => `${pasta}/${n}`)
  const alvos = ['api/src', 'api/prisma', 'api/test', 'web/src', ...soltos('api'), ...soltos('web')].filter((a) => existsSync(a))
  const r = await node(bin('.', 'dependency-cruiser', 'depcruise'), [
    ...alvos,
    '--config',
    '.dependency-cruiser.cjs',
    '--output-type',
    'json',
  ])
  let relatorio
  try {
    relatorio = lerJson(r.stdout)
  } catch {
    return [falhaDaFerramenta('G9', '.dependency-cruiser.cjs', r)]
  }
  const violacoes = []
  for (const v of relatorio.summary.violations) {
    const regra = v.rule.name
    if (v.cycle) {
      const ciclo = [v.from, ...v.cycle.map((c) => (typeof c === 'string' ? c : c.name))]
      for (const arquivo of new Set(ciclo)) violacoes.push({ regra, arquivo: relativo(arquivo), detalhe: `ciclo: ${ciclo.join(' -> ')}` })
    } else {
      const destino = v.to.replace(/^.*node_modules\/(@types\/)?/, '').replace(/\/(index|default)\.(d\.)?[cm]?[jt]s$/, '')
      violacoes.push({ regra, arquivo: relativo(v.from), detalhe: `importa ${destino}` })
    }
  }
  return violacoes
}

// --- G10: código morto -----------------------------------------------------
const TIPOS_DO_KNIP = {
  files: 'arquivo sem uso',
  dependencies: 'dependência sem uso',
  devDependencies: 'devDependency sem uso',
  optionalPeerDependencies: 'peer dependency opcional sem uso',
  unlisted: 'dependência usada e não declarada',
  binaries: 'binário não declarado',
  unresolved: 'import que não resolve',
  exports: 'export sem uso',
  types: 'export de tipo sem uso',
  enumMembers: 'membro de enum sem uso',
  namespaceMembers: 'membro de namespace sem uso',
  duplicates: 'export duplicado',
  subpaths: 'subpath sem uso',
  catalog: 'entrada de catálogo sem uso',
  catalogReferences: 'referência de catálogo que não resolve',
}
const TIPOS_DE_DEPENDENCIA = new Set(['dependencies', 'devDependencies', 'optionalPeerDependencies', 'unlisted', 'binaries'])

async function codigoMorto() {
  const violacoes = []
  for (const projeto of ['api', 'web']) {
    const r = await node(bin('.', 'knip'), ['--reporter', 'json', '--no-progress'], { cwd: join(RAIZ, projeto) })
    let relatorio
    try {
      relatorio = lerJson(r.stdout)
    } catch {
      violacoes.push(falhaDaFerramenta('G10', `${projeto}/knip.json`, r))
      continue
    }
    let achou = false
    for (const item of relatorio.issues ?? []) {
      const arquivo = `${projeto}/${item.file}`
      for (const [tipo, entradas] of Object.entries(item)) {
        if (!Array.isArray(entradas) || entradas.length === 0) continue
        const rotulo = TIPOS_DO_KNIP[tipo] ?? tipo
        for (const entrada of entradas) {
          achou = true
          const nomes = Array.isArray(entrada) ? entrada.map((e) => e.name).join(', ') : entrada.name
          if (tipo === 'files') violacoes.push({ regra: 'G10', arquivo, detalhe: rotulo })
          else if (TIPOS_DE_DEPENDENCIA.has(tipo)) violacoes.push({ regra: 'G10', arquivo, detalhe: `${nomes} (${rotulo})` })
          else violacoes.push({ regra: 'G10', arquivo, detalhe: `${rotulo}: ${nomes}` })
        }
      }
    }
    if (r.codigo !== 0 && !achou) violacoes.push(falhaDaFerramenta('G10', `${projeto}/knip.json`, r))
  }
  return violacoes
}

// --- P3: supressões ----------------------------------------------------------
const SUPRESSAO = /eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck/

function listarArquivos(pasta) {
  if (!existsSync(pasta)) return []
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = `${pasta}/${nome}`
    if (nome === 'node_modules') return []
    return statSync(caminho).isDirectory() ? listarArquivos(caminho) : [caminho]
  })
}

async function supressoes() {
  const violacoes = []
  for (const arquivo of [...listarArquivos('api/src'), ...listarArquivos('web/src')]) {
    readFileSync(arquivo, 'utf8')
      .split('\n')
      .forEach((linha, i) => {
        const m = SUPRESSAO.exec(linha)
        if (m) violacoes.push({ regra: 'P3', arquivo, detalhe: `linha ${i + 1}: ${m[0]}` })
      })
  }
  return violacoes
}

// --- orquestração ------------------------------------------------------------
const GRUPOS = {
  tipos: { regras: 'G1', rodar: tipos },
  lint: { regras: 'G2, G5, P1', rodar: lint },
  testes: { regras: 'G3', rodar: testes },
  arquitetura: { regras: 'G4, G6, G7, G8, G9, P2', rodar: arquitetura },
  'codigo-morto': { regras: 'G10', rodar: codigoMorto },
  supressoes: { regras: 'P3', rodar: supressoes },
}

const pedidos = process.argv.slice(2)
const desconhecidos = pedidos.filter((p) => !GRUPOS[p])
if (desconhecidos.length > 0) {
  console.error(`Grupo desconhecido: ${desconhecidos.join(', ')}. Use: ${Object.keys(GRUPOS).join(', ')}.`)
  process.exit(2)
}
const escolhidos = pedidos.length > 0 ? pedidos : Object.keys(GRUPOS)

const faltando = ['node_modules', 'api/node_modules', 'web/node_modules'].filter((p) => !existsSync(p))
if (faltando.length > 0) {
  console.error(`Dependências não instaladas (${faltando.join(', ')}). Rode: node scripts/subir.mjs --so-deps`)
  process.exit(2)
}

const inicio = Date.now()
const resultados = await Promise.all(
  escolhidos.map(async (nome) => {
    try {
      return { nome, violacoes: await GRUPOS[nome].rodar() }
    } catch (erro) {
      return { nome, violacoes: [{ regra: GRUPOS[nome].regras.split(',')[0], arquivo: 'scripts/gates.mjs', detalhe: `o gate quebrou: ${erro.message}` }] }
    }
  }),
)

for (const { nome, violacoes } of resultados) {
  const marca = violacoes.length === 0 ? 'ok   ' : 'FALHA'
  console.log(`${marca} ${nome.padEnd(13)} ${GRUPOS[nome].regras}${violacoes.length ? ` (${violacoes.length})` : ''}`)
}

const ordem = (regra) => (regra.startsWith('G') ? 0 : 100) + Number(regra.slice(1))
const linhas = [...new Set(resultados.flatMap((r) => r.violacoes).map((v) => `${v.regra} ${v.arquivo}${v.detalhe ? ` ${v.detalhe}` : ''}`))]
linhas.sort((a, b) => ordem(a.split(' ')[0]) - ordem(b.split(' ')[0]) || a.localeCompare(b))

const segundos = ((Date.now() - inicio) / 1000).toFixed(1)
if (linhas.length === 0) {
  console.log(`\nGates: nenhuma violação (${segundos}s).`)
  process.exit(0)
}

const citadas = [...new Set(linhas.map((l) => l.split(' ')[0]))]
console.log('\nO que cada regra pede (detalhe em docs/gates.md):')
for (const regra of citadas) console.log(`  ${regra}: ${REGRAS[regra] ?? ''}`)
console.log(`\nViolações (${linhas.length}):`)
for (const linha of linhas) console.log(linha)
console.log(`\nGates: ${linhas.length} violação(ões) em ${segundos}s.`)
process.exit(1)
