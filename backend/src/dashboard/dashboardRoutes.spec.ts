import { beforeEach, describe, expect, it, vi } from 'vitest'

const repository = vi.hoisted(() => ({ findUserSummary: vi.fn(), findAdminSummary: vi.fn(), findDisplayName: vi.fn() }))
vi.mock('./dashboardRepository.js', () => repository)
vi.mock('../auth/sessionMiddleware.js', () => ({
  requireSession: async (c: { req: { header: (name: string) => string | undefined }; set: (key: string, value: unknown) => void }, next: () => Promise<void>) => {
    const role = c.req.header('x-role')
    if (!role) return (c as unknown as { json: (value: unknown, status: number) => Response }).json({ message: 'Authentification requise.' }, 401)
    c.set('user', { id: c.req.header('x-user') ?? 'u1', email: 'personne@campus.test', role })
    await next()
  },
}))

import { Hono } from 'hono'
import { dashboardRoutes } from './dashboardRoutes.js'

const app = new Hono().route('/api/dashboard', dashboardRoutes)
describe('GET /api/dashboard', () => {
  beforeEach(() => { vi.clearAllMocks(); repository.findUserSummary.mockResolvedValue({ name: 'Amina', counters: { pending: 0, upcomingApproved: 0, refused: 0 }, nextBooking: null, decisions: [], favorites: [] }); repository.findAdminSummary.mockResolvedValue({ privateAdminData: true }); repository.findDisplayName.mockResolvedValue('Admin') })
  it('requires a session', async () => { expect((await app.request('/api/dashboard')).status).toBe(401) })
  it.each(['student', 'staff'] as const)('returns only the %s dashboard', async (role) => {
    const response = await app.request('/api/dashboard', { headers: { 'x-role': role, 'x-user': role } })
    const body = await response.json()
    expect(response.status).toBe(200)
    expect(body.role).toBe(role)
    expect(body.data).toBeUndefined()
    expect(repository.findUserSummary).toHaveBeenCalledWith(role, expect.any(Date), expect.any(Date))
  })
  it('does not return administrator data to a student', async () => {
    const response = await app.request('/api/dashboard', { headers: { 'x-role': 'student' } })
    expect(JSON.stringify(await response.json())).not.toContain('privateAdminData')
    expect(repository.findAdminSummary).not.toHaveBeenCalled()
  })
  it('returns aggregate blocks only to an administrator', async () => {
    const response = await app.request('/api/dashboard', { headers: { 'x-role': 'admin' } })
    expect(await response.json()).toMatchObject({ role: 'admin', data: { privateAdminData: true } })
    expect(repository.findUserSummary).not.toHaveBeenCalled()
  })
})
