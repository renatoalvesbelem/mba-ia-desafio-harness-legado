import { PORT } from './config/settings'
import { suggestReply } from './integrations/ai-client'
import { attachmentRepository } from './repositories/attachment-repository'
import { healthRepository } from './repositories/health-repository'
import { replyRepository } from './repositories/reply-repository'
import { statsRepository } from './repositories/stats-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { userRepository } from './repositories/user-repository'
import { AttachmentService } from './services/attachment-service'
import { AuthService } from './services/auth-service'
import { HealthService } from './services/health-service'
import { StatsService } from './services/stats-service'
import { SuggestionService } from './services/suggestion-service'
import { TicketService } from './services/ticket-service'
import { createApp } from './http/app'

const tickets = new TicketService(ticketRepository, replyRepository)

const app = createApp({
  health: new HealthService(healthRepository),
  auth: new AuthService(userRepository),
  tickets,
  attachments: new AttachmentService(attachmentRepository, tickets),
  suggestions: new SuggestionService(tickets, userRepository, suggestReply),
  stats: new StatsService(statsRepository),
})

app.listen(PORT, () => {
  console.log(`API rodando na porta ${PORT}`)
})
