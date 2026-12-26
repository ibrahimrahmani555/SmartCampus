import { randomUUID } from 'node:crypto'
import { db } from '../db/index.js'
import { sessions, users } from '../db/schema.js'

export async function createTestIdentity(role: 'student' | 'staff' | 'admin', options: { email?: string; passwordHash?: string } = {}) {
  const email = options.email ?? `${randomUUID()}@smartcampus.test`
  const [user] = await db.insert(users).values({
    displayName: `SC-43 ${role}`,
    email,
    passwordHash: options.passwordHash ?? 'test-password-hash',
    role,
  }).returning({ id: users.id, email: users.email })
  const [session] = await db.insert(sessions).values({
    userId: user.id,
    roleAtLogin: role,
    expiresAt: new Date(Date.now() + 60 * 60_000),
  }).returning({ id: sessions.id })
  return { ...user, sessionId: session.id, role }
}
