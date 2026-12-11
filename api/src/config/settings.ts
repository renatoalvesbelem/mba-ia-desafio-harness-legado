// Configuração tolerante: valores com padrão, sem exigir nada no ambiente.
// (O que é obrigatório — DATABASE_URL — fica em env.ts, só carregado pelo banco.)
export const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret'
export const AI_MODE = process.env.AI_MODE
export const OPENAI_API_KEY = process.env.OPENAI_API_KEY
export const UPLOAD_DIR = process.env.UPLOAD_DIR || '/tmp/balcao/uploads'
export const PORT = Number(process.env.PORT || 4000)
export const TRIAGE_INTERVAL_MS = Number(process.env.TRIAGE_INTERVAL_MS || 2000)
export const CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:5173'
