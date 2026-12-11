import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'
import balcao from './harness/eslint-plugin-balcao.mjs'

// Lint de api/ e web/ (G2) e as regras que dependem de ler o código: G5 e P1.
// Nenhum arquivo de api/src ou web/src fica de fora; as únicas exceções são as
// pastas config/, que são onde G5 e P1 mandam o ambiente e os endereços morarem.
export default defineConfig([
  globalIgnores(['**/node_modules/**', '**/dist/**', '.balcao/**', 'blackbox/**', 'kit-gates/**', 'regras-proprias/**']),
  {
    files: ['api/**/*.{ts,mts,cts,tsx,js,mjs,cjs}', 'web/**/*.{ts,mts,cts,tsx,js,mjs,cjs,jsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    linterOptions: {
      // Comentário de supressão não desliga regra nenhuma (e ainda vira aviso).
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'error',
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { args: 'after-used', argsIgnorePattern: '^_', caughtErrors: 'all', ignoreRestSiblings: false },
      ],
    },
  },
  {
    files: ['api/src/**', 'web/src/**'],
    ignores: ['api/src/config/**', 'web/src/config/**'],
    plugins: { balcao },
    rules: {
      'balcao/env-fora-da-config': 'error',
      'balcao/sem-endereco-fixo': 'error',
    },
  },
])
