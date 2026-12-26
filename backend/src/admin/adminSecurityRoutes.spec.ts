import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findWithUser: vi.fn(),
  extend: vi.fn(),
  findSecurityEvents: vi.fn(),
}))

vi.mock('../auth/sessionRepository.js', () => ({
  findWithUser: mocks.findWithUser,
  extend: mocks.extend,
  remove: vi.fn(),
}))
vi.mock('../auth/securityEventRepository.js', () => ({
  findSecurityEvents: mocks.findSecurityEvents,
  recordRepeatedLoginFailures: vi.fn(),
}))

import app from '../index.js'

function request(path: string, authenticated = true) {
  return app.request(path, { headers: authenticated ? { cookie: 'smartcampus_session=session-1' } : {} })
}

describe('GET /api/admin/journal-securite', () => {
  beforeEach(() => {
    mocks.findWithUser.mockReset().mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: 'admin-id', email: 'admin@campus.test', role: 'admin', status: 'active' },
    })
    mocks.extend.mockReset().mockResolvedValue(undefined)
    mocks.findSecurityEvents.mockReset().mockResolvedValue({
      items: [{ id: 'event-1', createdAt: new Date('2026-01-15T12:00:00.000Z'), email: 'student@campus.test', consecutiveFailures: 3 }],
      total: 1,
    })
  })

  it('returns sanitized event fields, filtered dates and pagination', async () => {
    const response = await request('/api/admin/journal-securite?dateDebut=2026-01-15&dateFin=2026-01-16&page=2&pageSize=5')
    const payload = await response.json() as Record<string, unknown>

    expect(response.status).toBe(200)
    expect(mocks.findSecurityEvents).toHaveBeenCalledWith({
      from: new Date('2026-01-14T23:00:00.000Z'),
      toExclusive: new Date('2026-01-16T23:00:00.000Z'),
      page: 2,
      pageSize: 5,
    })
    expect(payload).toMatchObject({
      items: [{ id: 'event-1', dateHeure: '2026-01-15T12:00:00.000Z', email: 'student@campus.test', echecsConsecutifs: 3 }],
      pagination: { page: 2, pageSize: 5, total: 1, totalPages: 1 },
    })
    expect(JSON.stringify(payload)).not.toMatch(/password|motDePasse|token/i)
  })

  it('returns 401 for a missing session and 403 for a non-administrator', async () => {
    const anonymous = await request('/api/admin/journal-securite', false)
    expect(anonymous.status).toBe(401)

    mocks.findWithUser.mockResolvedValueOnce({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: 'student-id', email: 'student@campus.test', role: 'student', status: 'active' },
    })
    const denied = await request('/api/admin/journal-securite')
    expect(denied.status).toBe(403)
    expect(mocks.findSecurityEvents).not.toHaveBeenCalled()
  })

  it('rejects reversed date ranges', async () => {
    const response = await request('/api/admin/journal-securite?dateDebut=2026-01-16&dateFin=2026-01-15')
    expect(response.status).toBe(400)
    expect(mocks.findSecurityEvents).not.toHaveBeenCalled()
  })
})
