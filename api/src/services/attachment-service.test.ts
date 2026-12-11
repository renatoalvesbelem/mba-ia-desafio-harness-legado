import { describe, expect, it } from 'vitest'
import { AttachmentService } from './attachment-service'
import { TicketService } from './ticket-service'
import { DomainError } from '../domain/errors'
import { CurrentUser, Ticket } from '../domain/ticket'
import { UploadedFile } from '../domain/upload'
import { AttachmentRepository } from '../repositories/attachment-repository'

type TicketOwner = Pick<Ticket, 'id' | 'customerId'>

function fakeTicketService(ticket: TicketOwner) {
  return {
    getById: async (user: CurrentUser, id: string) => {
      if (id !== ticket.id || (user.role === 'customer' && user.id !== ticket.customerId)) {
        throw new DomainError('not_found', 'not_found', 'Chamado não encontrado')
      }
      return ticket
    },
  } as unknown as TicketService
}

const fakeAttachments: AttachmentRepository = {
  create: async (data) => ({ id: 'att1', createdAt: new Date(), ...data }),
  findById: async () => null,
}

const ticket = { id: 't1', customerId: 'c1' }
const owner: CurrentUser = { id: 'c1', role: 'customer' }
const stranger: CurrentUser = { id: 'c2', role: 'customer' }

function file(overrides: Partial<UploadedFile>): UploadedFile {
  return { size: 10, mimeType: 'text/plain', originalName: 'a.txt', buffer: Buffer.from(''), ...overrides }
}

describe('AttachmentService', () => {
  const service = new AttachmentService(fakeAttachments, fakeTicketService(ticket))

  it('exige arquivo', async () => {
    await expect(service.upload(owner, 't1', undefined)).rejects.toMatchObject({ kind: 'validation', code: 'validation_error' })
  })

  it('recusa arquivo maior que 5 MB', async () => {
    await expect(service.upload(owner, 't1', file({ size: 5 * 1024 * 1024 + 1 }))).rejects.toMatchObject({
      kind: 'payload_too_large',
      code: 'file_too_large',
    })
  })

  it('recusa tipo não suportado', async () => {
    await expect(service.upload(owner, 't1', file({ mimeType: 'image/gif', originalName: 'a.gif' }))).rejects.toMatchObject({
      kind: 'unsupported_media_type',
      code: 'unsupported_type',
    })
  })

  it('não deixa outro cliente enviar', async () => {
    await expect(service.upload(stranger, 't1', undefined)).rejects.toMatchObject({ kind: 'not_found' })
  })
})
