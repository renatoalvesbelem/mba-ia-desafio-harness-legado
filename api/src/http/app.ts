import express from 'express'
import cors from 'cors'
import { CORS_ORIGIN } from '../config/settings'
import { AttachmentService } from '../services/attachment-service'
import { AuthService } from '../services/auth-service'
import { HealthService } from '../services/health-service'
import { StatsService } from '../services/stats-service'
import { SuggestionService } from '../services/suggestion-service'
import { TicketService } from '../services/ticket-service'
import { healthRoutes } from './routes/health'
import { authRoutes } from './routes/auth'
import { ticketRoutes } from './routes/tickets'
import { attachmentRoutes } from './routes/attachments'
import { statsRoutes } from './routes/stats'
import { errorHandler, notFoundHandler } from './errors'

export type AppDeps = {
  health: HealthService
  auth: AuthService
  tickets: TicketService
  attachments: AttachmentService
  suggestions: SuggestionService
  stats: StatsService
}

export function createApp(deps: AppDeps) {
  const app = express()

  app.use(cors({ origin: CORS_ORIGIN }))
  app.use(express.json())

  app.use('/api/health', healthRoutes(deps.health))
  app.use('/api/auth', authRoutes(deps.auth))
  app.use('/api/tickets', ticketRoutes(deps.tickets, deps.attachments, deps.suggestions))
  app.use('/api/attachments', attachmentRoutes(deps.attachments))
  app.use('/api/stats', statsRoutes(deps.stats))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
