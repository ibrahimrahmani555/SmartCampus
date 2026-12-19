import { eq } from 'drizzle-orm'
import { db } from '../db/index.js'
import { users, type userRoleEnum } from '../db/schema.js'

type UserRole = (typeof userRoleEnum.enumValues)[number]

export async function findByEmail(email: string) {
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1)

  return user
}

export async function setLockedUntil(userId: string, lockedUntil: Date | null) {
  const [user] = await db.update(users).set({ lockedUntil }).where(eq(users.id, userId)).returning()
  return user
}

export async function create({
  email,
  displayName,
  passwordHash,
  role,
}: {
  email: string
  displayName?: string | null
  passwordHash: string
  role: UserRole
}) {
  const [user] = await db
    .insert(users)
    .values({ email: email.trim().toLowerCase(), displayName: displayName?.trim() || null, passwordHash, role })
    .returning()

  return user
}
