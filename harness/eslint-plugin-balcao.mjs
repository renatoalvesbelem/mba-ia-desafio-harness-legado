// Regras de lint próprias do Balcão. O porquê de cada uma está em docs/gates.md.

const EMBRULHOS = new Set(['TSNonNullExpression', 'TSAsExpression', 'TSTypeAssertion', 'TSSatisfiesExpression', 'ChainExpression'])
const GLOBAIS = new Set(['globalThis', 'global', 'window', 'self'])
const MODULOS_PROCESS = new Set(['process', 'node:process'])

// Sobe pelos nós que só "embrulham" a expressão (as, !, ?.), devolvendo o nó mais externo.
function desembrulhar(node) {
  let atual = node
  while (atual.parent && EMBRULHOS.has(atual.parent.type)) atual = atual.parent
  return atual
}

// Nome da propriedade acessada, quando dá para saber sem executar o código.
function nomeEstatico(member) {
  const prop = member.property
  if (!member.computed) return prop.type === 'Identifier' ? prop.name : null
  if (prop.type === 'Literal' && typeof prop.value === 'string') return prop.value
  if (prop.type === 'TemplateLiteral' && prop.expressions.length === 0) return prop.quasis[0].value.cooked
  return null
}

function ehReferencia(node) {
  const pai = node.parent
  if (!pai) return false
  if (pai.type === 'MemberExpression' && pai.property === node && !pai.computed) return false
  if (pai.type === 'Property' && pai.key === node && !pai.computed && !pai.shorthand) return false
  if (['MethodDefinition', 'PropertyDefinition', 'TSPropertySignature', 'TSMethodSignature'].includes(pai.type) && pai.key === node) {
    return false
  }
  if (['ImportSpecifier', 'ImportDefaultSpecifier', 'ImportNamespaceSpecifier', 'ExportSpecifier'].includes(pai.type)) return false
  if (['TSTypeQuery', 'TSQualifiedName', 'LabeledStatement', 'BreakStatement', 'ContinueStatement'].includes(pai.type)) return false
  return true
}

const envForaDaConfig = {
  meta: {
    type: 'problem',
    docs: { description: 'Variável de ambiente só é lida na pasta config/' },
    schema: [],
    messages: {
      env: 'Leitura de ambiente fora de config/: use o módulo de configuração ({{ alvo }}).',
      solto: '`{{ alvo }}` só pode ser usado com uma propriedade fixa que não seja `env`; ambiente se lê em config/.',
      modulo: 'Não importe o módulo `{{ alvo }}` fora de config/: é outro caminho para ler o ambiente.',
    },
  },
  create(context) {
    // `alvo` é o nó que representa `process` ou `import.meta`.
    function conferirUso(alvo, nome) {
      const externo = desembrulhar(alvo)
      const pai = externo.parent
      if (pai && pai.type === 'MemberExpression' && pai.object === externo) {
        const prop = nomeEstatico(pai)
        if (prop === 'env') context.report({ node: pai, messageId: 'env', data: { alvo: `${nome}.env` } })
        else if (prop === null) context.report({ node: pai, messageId: 'solto', data: { alvo: nome } })
        return
      }
      if (pai && pai.type === 'UnaryExpression' && pai.operator === 'typeof') return
      context.report({ node: alvo, messageId: 'solto', data: { alvo: nome } })
    }

    return {
      Identifier(node) {
        if (node.name !== 'process' || !ehReferencia(node)) return
        conferirUso(node, 'process')
      },
      MemberExpression(node) {
        // globalThis.process, global.process...
        if (node.object.type === 'Identifier' && GLOBAIS.has(node.object.name) && nomeEstatico(node) === 'process') {
          conferirUso(node, 'process')
        }
      },
      MetaProperty(node) {
        if (node.meta.name === 'import' && node.property.name === 'meta') conferirUso(node, 'import.meta')
      },
      ImportDeclaration(node) {
        if (MODULOS_PROCESS.has(node.source.value)) {
          context.report({ node, messageId: 'modulo', data: { alvo: node.source.value } })
        }
      },
      ImportExpression(node) {
        if (node.source.type === 'Literal' && MODULOS_PROCESS.has(node.source.value)) {
          context.report({ node, messageId: 'modulo', data: { alvo: node.source.value } })
        }
      },
      CallExpression(node) {
        const [arg] = node.arguments
        if (node.callee.type === 'Identifier' && node.callee.name === 'require' && arg?.type === 'Literal' && MODULOS_PROCESS.has(arg.value)) {
          context.report({ node, messageId: 'modulo', data: { alvo: arg.value } })
        }
      },
    }
  },
}

const ENDERECO_FIXO = /\blocalhost\b|\b127\.0\.0\.1\b|\b0\.0\.0\.0\b|\[::1\]|(^|[^\w.])\/tmp(\/|$|[^\w])/i

const semEnderecoFixo = {
  meta: {
    type: 'problem',
    docs: { description: 'Host, porta local e pasta temporária não ficam escritos no código' },
    schema: [],
    messages: {
      fixo: 'Endereço fixo ("{{ trecho }}"): cada cópia do Balcão tem as suas portas e pastas. Leia de config/.',
    },
  },
  create(context) {
    function conferir(node, texto) {
      if (typeof texto !== 'string') return
      const achado = ENDERECO_FIXO.exec(texto)
      if (achado) context.report({ node, messageId: 'fixo', data: { trecho: achado[0].trim() } })
    }
    return {
      Literal(node) {
        conferir(node, node.value)
      },
      TemplateElement(node) {
        conferir(node, node.value.cooked)
      },
      JSXText(node) {
        conferir(node, node.value)
      },
    }
  },
}

export default {
  meta: { name: 'eslint-plugin-balcao' },
  rules: {
    'env-fora-da-config': envForaDaConfig,
    'sem-endereco-fixo': semEnderecoFixo,
  },
}
