export class DomainError extends Error {
  constructor(
    public kind:
      | 'validation'
      | 'unauthorized'
      | 'forbidden'
      | 'not_found'
      | 'conflict'
      | 'payload_too_large'
      | 'unsupported_media_type',
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
