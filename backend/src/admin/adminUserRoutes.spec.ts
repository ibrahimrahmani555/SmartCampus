import { randomUUID } from 'node:crypto'
import { eq, inArray } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { verifyPassword, hashPassword } from '../auth/passwordService.js'
import { db } from '../db/index.js'
import { loginAttempts, passwordResetTokens, sessions, users } from '../db/schema.js'
import app from '../index.js'
import { createTestIdentity } from './adminTestSupport.js'

const mailer = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('../auth/mailSender.js', () => ({ mailSender: mailer }))

describe('routes administrateur des comptes', () => {
  let admin: Awaited<ReturnType<typeof createTestIdentity>>
  const emails: string[] = []
  const originalAllowedDomains = process.env.ALLOWED_EMAIL_DOMAIN

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T19:00:00.000Z'))
    process.env.ALLOWED_EMAIL_DOMAIN = 'smartcampus.test'
    mailer.send.mockReset().mockResolvedValue(undefined)
    admin = await createTestIdentity('admin')
    emails.push(admin.email)
  })

  afterEach(async () => {
    try {
      if (emails.length) {
        await db.delete(loginAttempts).where(inArray(loginAttempts.email, emails))
        const accounts = await db.select({ id: users.id }).from(users).where(inArray(users.email, emails))
        if (accounts.length) await db.delete(passwordResetTokens).where(inArray(passwordResetTokens.userId, accounts.map(({ id }) => id)))
        await db.delete(users).where(inArray(users.email, emails))
      }
    } finally {
      emails.length = 0
      process.env.ALLOWED_EMAIL_DOMAIN = originalAllowedDomains
      vi.restoreAllMocks()
      vi.useRealTimers()
    }
  })

  function adminRequest(method: string, path: string, body?: unknown) {
    return app.request(path, {
      method,
      headers: { cookie: `smartcampus_session=${admin.sessionId}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }

  it('filters and searches accounts, paginates, and omits password hashes', async () => {
    const aliceEmail = `alice-${randomUUID()}@smartcampus.test`
    const bobEmail = `bob-${randomUUID()}@smartcampus.test`
    await createTestIdentity('student', { email: aliceEmail })
    await createTestIdentity('student', { email: bobEmail })
    emails.push(aliceEmail, bobEmail)

    const response = await adminRequest('GET', `/api/admin/users?role=student&statut=active&recherche=${encodeURIComponent(aliceEmail)}&page=1&pageSize=1`)
    const payload = await response.json() as { items: Array<Record<string, unknown>>; pagination: Record<string, number> }
    expect(response.status).toBe(200)
    expect(payload.items).toHaveLength(1)
    expect(payload.items[0]).toMatchObject({ email: aliceEmail, role: 'student', statut: 'active' })
    expect(payload.items[0]).not.toHaveProperty('passwordHash')
    expect(payload.pagination).toMatchObject({ page: 1, pageSize: 1, total: 1, totalPages: 1 })
  })

  it('blocks self-deactivation, revokes disabled sessions, and applies a new role on the next login', async () => {
    const password = 'Campus123'
    const targetEmail = `member-${randomUUID()}@smartcampus.test`
    const target = await createTestIdentity('student', { email: targetEmail, passwordHash: await hashPassword(password) })
    emails.push(targetEmail)

    const selfDisable = await adminRequest('PATCH', `/api/admin/users/${admin.id}/status`, { statut: 'disabled' })
    expect(selfDisable.status).toBe(403)
    const roleChange = await adminRequest('PATCH', `/api/admin/users/${target.id}/role`, { role: 'staff' })
    expect(roleChange.status).toBe(200)
    const currentSession = await app.request('/api/auth/me', { headers: { cookie: `smartcampus_session=${target.sessionId}` } })
    expect(await currentSession.json()).toMatchObject({ role: 'student' })

    const login = await app.request('/api/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: targetEmail, password }),
    })
    expect(login.status).toBe(200)
    expect(await login.json()).toMatchObject({ role: 'staff' })
    const setCookie = login.headers.get('set-cookie') ?? ''
    const nextSession = /smartcampus_session=([^;]+)/.exec(setCookie)?.[1]
    expect(nextSession).toBeTruthy()
    const nextSessionUser = await app.request('/api/auth/me', { headers: { cookie: `smartcampus_session=${nextSession}` } })
    expect(await nextSessionUser.json()).toMatchObject({ role: 'staff' })

    const disabled = await adminRequest('PATCH', `/api/admin/users/${target.id}/status`, { statut: 'disabled' })
    expect(disabled.status).toBe(200)
    expect((await app.request('/api/auth/me', { headers: { cookie: `smartcampus_session=${target.sessionId}` } })).status).toBe(401)
    const deniedLogin = await app.request('/api/auth/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: targetEmail, password }),
    })
    expect(deniedLogin.status).toBe(403)
    expect(await deniedLogin.json()).toMatchObject({ message: 'Compte désactivé, contactez l’administration.' })
  })

  it('rejects duplicate and out-of-domain addresses and consumes the setup link exactly once', async () => {
    const email = `new-${randomUUID()}@smartcampus.test`
    const created = await adminRequest('POST', '/api/admin/users', { nom: 'Nouvelle personne', email, role: 'student' })
    const payload = await created.json() as { user: { id: string; email: string; passwordHash?: string }; lienEnvoye: boolean }
    emails.push(email)
    expect(created.status).toBe(201)
    expect(payload.lienEnvoye).toBe(true)
    expect(payload.user).not.toHaveProperty('passwordHash')
    expect(mailer.send).toHaveBeenCalledOnce()
    const [sentTo, , text] = mailer.send.mock.calls[0] as [string, string, string, string]
    const link = text.match(/http:\/\/localhost:5173\/reset-password\?token=[^\s]+/)?.[0]
    expect(sentTo).toBe(email)
    const token = new URL(link).searchParams.get('token')
    expect(token).toBeTruthy()
    expect(link).not.toContain('Campus123')

    const [resetToken] = await db.select().from(passwordResetTokens).where(eq(passwordResetTokens.userId, payload.user.id))
    expect(resetToken?.expiresAt.getTime()).toBe(Date.now() + 60 * 60_000)
    expect(resetToken?.tokenHash).not.toBe(token)
    const setPassword = () => app.request('/api/auth/password-reset/confirm', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, newPassword: 'Campus123' }),
    })
    expect((await setPassword()).status).toBe(200)
    expect((await setPassword()).status).toBe(400)
    const [createdUser] = await db.select().from(users).where(eq(users.id, payload.user.id))
    expect(createdUser?.passwordHash).not.toBe('Campus123')
    await expect(verifyPassword('Campus123', createdUser!.passwordHash)).resolves.toBe(true)

    const duplicate = await adminRequest('POST', '/api/admin/users', { nom: 'Autre nom', email, role: 'student' })
    expect(duplicate.status).toBe(409)
    const outsideDomain = await adminRequest('POST', '/api/admin/users', { nom: 'Hors domaine', email: `user-${randomUUID()}@outside.test`, role: 'student' })
    expect(outsideDomain.status).toBe(400)
  }, 20_000)

  it('imports valid accounts and reports duplicates, invalid roles, and domains by line', async () => {
    const importedEmail = `csv-${randomUUID()}@smartcampus.test`
    const csv = [
      'nom,e-mail,rôle',
      `CSV valide,${importedEmail},étudiant`,
      `Doublon,${importedEmail},personnel`,
      'Rôle invalide,role-invalid@smartcampus.test,visiteur',
      'Hors domaine,user@outside.test,étudiant',
      `En base,${admin.email},étudiant`,
    ].join('\r\n')
    const form = new FormData()
    form.set('fichier', new File([csv], 'comptes.csv', { type: 'text/csv' }))
    const response = await app.request('/api/admin/users/csv/import', {
      method: 'POST', headers: { cookie: `smartcampus_session=${admin.sessionId}` }, body: form,
    })
    const report = await response.json() as { nombreCree: number; lignesRejetees: Array<{ ligne: number; raison: string }> }
    emails.push(importedEmail)
    expect(response.status).toBe(200)
    expect(report.nombreCree).toBe(1)
    expect(report.lignesRejetees.map((item) => item.ligne)).toEqual([3, 4, 5, 6])
    expect(report.lignesRejetees.map((item) => item.raison).join(' ')).toMatch(/déjà|rôle|domaine/i)
    expect(mailer.send).toHaveBeenCalledOnce()
  })
})
