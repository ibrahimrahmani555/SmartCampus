import { beforeEach, describe, expect, it, vi } from 'vitest'

const sessions = vi.hoisted(() => ({ findWithUser: vi.fn(), extend: vi.fn(), remove: vi.fn() }))
vi.mock('../auth/sessionRepository.js', () => sessions)

import app from '../index.js'

const id = '00000000-0000-4000-8000-000000000043'
const protectedAdminRoutes = [
  ['GET', '/api/admin/requests'],
  ['GET', '/api/admin/requests/count'],
  ['GET', '/api/admin/requests/traitees'],
  ['PATCH', `/api/admin/requests/${id}/approve`],
  ['PATCH', `/api/admin/requests/${id}/reject`],
  ['GET', '/api/admin/rooms'],
  ['POST', '/api/admin/rooms'],
  ['POST', '/api/admin/rooms/photos'],
  ['PATCH', `/api/admin/rooms/${id}`],
  ['PATCH', `/api/admin/rooms/${id}/activation`],
  ['GET', `/api/admin/rooms/${id}/closures`],
  ['POST', `/api/admin/rooms/${id}/closures`],
  ['DELETE', `/api/admin/rooms/${id}/closures/${id}`],
  ['GET', '/api/admin/rooms/csv/template'],
  ['POST', '/api/admin/rooms/csv/import'],
  ['GET', '/api/admin/journal-securite'],
  ['GET', '/api/admin/users'],
  ['POST', '/api/admin/users'],
  ['PATCH', `/api/admin/users/${id}/status`],
  ['PATCH', `/api/admin/users/${id}/role`],
  ['GET', '/api/admin/users/csv/template'],
  ['POST', '/api/admin/users/csv/import'],
] as const

function request(method: string, path: string, role?: 'student' | 'staff') {
  if (role) {
    sessions.findWithUser.mockResolvedValueOnce({
      session: { id: 'session-1', roleAtLogin: role, expiresAt: new Date(Date.now() + 60_000) },
      user: { id: `${role}-id`, email: `${role}@campus.test`, role, status: 'active' },
    })
  }
  return app.request(path, { method, headers: role ? { cookie: 'smartcampus_session=session-1' } : {} })
}

describe('guard administrateur sur chaque route /api/admin/*', () => {
  beforeEach(() => {
    sessions.findWithUser.mockReset()
    sessions.extend.mockReset().mockResolvedValue(undefined)
    sessions.remove.mockReset().mockResolvedValue(undefined)
  })

  it.each(protectedAdminRoutes)('%s %s refuse les comptes non administrateurs', async (method, path) => {
    expect((await request(method, path)).status).toBe(401)
    expect((await request(method, path, 'student')).status).toBe(403)
    expect((await request(method, path, 'staff')).status).toBe(403)
  })
})
