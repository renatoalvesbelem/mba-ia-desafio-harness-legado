// Regras de dependência entre pastas (G4, G6, G7, G8, G9 e P2).
// O nome de cada regra é o ID que sai na lista final de `node scripts/gates.mjs`.

// Casa o pacote instalado (node_modules/x, node_modules/@types/x) e também o
// nome cru, que é como o dependency-cruiser mostra um pacote que não resolveu.
const pacote = (nomes) => `(^|/node_modules/(@types/)?)(${nomes})(/|$)`

const PRISMA = `${pacote('@prisma/client|@prisma/client/.*')}|(^|/)\\.prisma/client(/|$)`

module.exports = {
  forbidden: [
    {
      name: 'G4',
      severity: 'error',
      comment: 'http/ não fala com o banco: nada de @prisma/client nem de repositories/. Passe por um service.',
      from: { path: '^api/src/http/' },
      to: { path: `${PRISMA}|^api/src/repositories/` },
    },
    {
      name: 'G6',
      severity: 'error',
      comment: 'services/ não conhece o Express: nada de express, multer ou http/ (nem import de tipo).',
      from: { path: '^api/src/services/' },
      to: { path: `${pacote('express|express-serve-static-core|multer')}|^api/src/http/` },
    },
    {
      name: 'G7',
      severity: 'error',
      comment: 'O pacote openai só é importado em api/src/integrations/.',
      from: { pathNot: '^api/src/integrations/' },
      to: { path: pacote('openai') },
    },
    {
      name: 'G8',
      severity: 'error',
      comment: 'web/ não importa arquivos de api/ (nem tipo). Declare o tipo no front.',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9',
      severity: 'error',
      comment: 'Import circular. Extraia o que é comum para um terceiro módulo.',
      from: {},
      to: { circular: true },
    },
    {
      name: 'P2',
      severity: 'error',
      comment: 'Só repositories/ importa @prisma/client. (Em http/ a mesma coisa já é a G4.)',
      from: { path: '^api/src/', pathNot: '^api/src/(repositories|http)/' },
      to: { path: PRISMA },
    },
  ],
  options: {
    // Conta também `import type`, que some depois da compilação.
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
    moduleSystems: ['es6', 'cjs', 'tsd'],
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
      extensions: ['.ts', '.tsx', '.mts', '.cts', '.d.ts', '.js', '.jsx', '.mjs', '.cjs', '.json'],
    },
  },
}
