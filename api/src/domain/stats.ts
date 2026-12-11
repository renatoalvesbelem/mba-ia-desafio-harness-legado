import { TicketCategory, TicketPriority, TicketStatus } from './ticket'

export interface TicketCounts {
  byStatus: { key: TicketStatus; count: number }[]
  byCategory: { key: TicketCategory | null; count: number }[]
  byPriority: { key: TicketPriority | null; count: number }[]
}

export interface TicketStats {
  byStatus: Record<TicketStatus, number>
  byCategory: Record<TicketCategory | 'untriaged', number>
  byPriority: Record<TicketPriority | 'untriaged', number>
}
