import { and, count, eq, ilike, or } from 'drizzle-orm'
import { db } from '../db/index.js'
import { sessions, users, type userRoleEnum, type userStatusEnum } from '../db/schema.js'

export type UserRole = (typeof userRoleEnum.enumValues)[number]
export type UserStatus = (typeof userStatusEnum.enumValues)[number]

export interface UserListFilters {
  role?: UserRole
  status?: UserStatus
  search?: string
  page: number
  pageSize: number
}

export function wouldRemoveLastActiveAdministrator(targetIsActiveAdministrator: boolean, willRemainAdministrator: boolean, activeAdministratorCount: number) {
  return targetIsActiveAdministrator && !willRemainAdministrator && activeAdministratorCount <= 1
}

function listWhere(filters: UserListFilters) {
  return and(
    filters.role ? eq(users.role, filters.role) : undefined,
    filters.status ? eq(users.status, filters.status) : undefined,
    filters.search ? or(ilike(users.displayName, `%${filters.search}%`), ilike(users.email, `%${filters.search}%`)) : undefined,
  )
}

export async function listUsers(filters: UserListFilters) {
  const where = listWhere(filters)
  const [items, totals] = await Promise.all([
    db.select({ id: users.id, nom: users.displayName, email: users.email, role: users.role, statut: users.status })
      .from(users).where(where).orderBy(users.displayName, users.email)
      .limit(filters.pageSize).offset((filters.page - 1) * filters.pageSize),
    db.select({ total: count() }).from(users).where(where),
  ])
  return { items, total: totals[0]?.total ?? 0 }
}

export async function createUser(input: { nom: string; email: string; role: UserRole; passwordHash: string }) {
  const [user] = await db.insert(users).values({
    displayName: input.nom.trim(), email: input.email.trim().toLowerCase(), role: input.role, passwordHash: input.passwordHash,
  }).returning({ id: users.id, nom: users.displayName, email: users.email, role: users.role, statut: users.status })
  return user
}

export async function changeUserStatus(userId: string, status: UserStatus) {
  return db.transaction(async (tx) => {
    const activeAdmins = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.role, 'admin'), eq(users.status, 'active'))).for('update')
    const [target] = await tx.select({ id: users.id, role: users.role, status: users.status }).from(users)
      .where(eq(users.id, userId)).for('update')
    if (!target) return { outcome: 'not_found' as const }
    if (target.status === status) return { outcome: 'unchanged' as const }
    if (status === 'disabled' && wouldRemoveLastActiveAdministrator(target.role === 'admin' && target.status === 'active', false, activeAdmins.length)) {
      return { outcome: 'last_administrator' as const }
    }
    await tx.update(users).set({ status }).where(eq(users.id, userId))
    if (status === 'disabled') await tx.delete(sessions).where(eq(sessions.userId, userId))
    return { outcome: 'updated' as const }
  })
}

export async function changeUserRole(userId: string, role: UserRole) {
  return db.transaction(async (tx) => {
    const activeAdmins = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.role, 'admin'), eq(users.status, 'active'))).for('update')
    const [target] = await tx.select({ id: users.id, role: users.role, status: users.status }).from(users)
      .where(eq(users.id, userId)).for('update')
    if (!target) return { outcome: 'not_found' as const }
    if (target.role === role) return { outcome: 'unchanged' as const }
    if (wouldRemoveLastActiveAdministrator(target.role === 'admin' && target.status === 'active', role === 'admin', activeAdmins.length)) {
      return { outcome: 'last_administrator' as const }
    }
    await tx.update(users).set({ role }).where(eq(users.id, userId))
    return { outcome: 'updated' as const }
  })
}
