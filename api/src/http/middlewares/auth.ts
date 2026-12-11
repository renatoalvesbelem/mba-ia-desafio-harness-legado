import { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { JWT_SECRET } from '../../config/settings'
import { CurrentUser, Role } from '../../domain/ticket'

const currentUsers = new WeakMap<Request, CurrentUser>()

function setCurrentUser(req: Request, user: CurrentUser) {
  currentUsers.set(req, user)
}

export function currentUser(req: Request): CurrentUser {
  const user = currentUsers.get(req)
  if (!user) throw new Error('requisição sem usuário autenticado')
  return user
}

export function signToken(user: { id: string; role: string }) {
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: '8h' })
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'unauthorized', message: 'Token ausente' })
  }
  try {
    const payload = jwt.verify(header.slice(7), JWT_SECRET)
    if (typeof payload === 'string') throw new Error('payload inesperado')
    setCurrentUser(req, { id: payload.sub as string, role: payload.role as Role })
    next()
  } catch {
    return res.status(401).json({ error: 'unauthorized', message: 'Token inválido' })
  }
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = currentUsers.get(req)
    if (!user || !roles.includes(user.role)) {
      return res.status(403).json({ error: 'forbidden', message: 'Sem permissão' })
    }
    next()
  }
}
