import { defineConfig } from 'vitest/config'

try {
  process.loadEnvFile('.env')
} catch {
  // sem api/.env (a subida ainda não rodou): DATABASE_URL_TEST fica vazio e os testes avisam
}

export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.DATABASE_URL_TEST || '',
    },
  },
})
