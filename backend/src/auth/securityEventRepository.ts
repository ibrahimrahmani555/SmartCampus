import { and, count, desc, gte, lt } from 'drizzle-orm'
import { db } from '../db/index.js'
import { securityEvents } from '../db/schema.js'

export interface SecurityEventFilters {
  from?: Date
  toExclusive?: Date
  page: number
  pageSize: number
}

export async function recordRepeatedLoginFailures(email: string, consecutiveFailures: number) {
  const [event] = await db.insert(securityEvents).values({
    email: email.trim().toLowerCase(),
    consecutiveFailures,
  }).returning()
  return event
}

export async function findSecurityEvents(filters: SecurityEventFilters) {
  const conditions = [
    filters.from ? gte(securityEvents.createdAt, filters.from) : undefined,
    filters.toExclusive ? lt(securityEvents.createdAt, filters.toExclusive) : undefined,
  ].filter((condition) => condition !== undefined)
  const where = conditions.length ? and(...conditions) : undefined
  const [items, totals] = await Promise.all([
    db.select({
      id: securityEvents.id,
      createdAt: securityEvents.createdAt,
      email: securityEvents.email,
      consecutiveFailures: securityEvents.consecutiveFailures,
    }).from(securityEvents)
      .where(where)
      .orderBy(desc(securityEvents.createdAt), desc(securityEvents.id))
      .limit(filters.pageSize)
      .offset((filters.page - 1) * filters.pageSize),
    db.select({ total: count() }).from(securityEvents).where(where),
  ])
  return { items, total: totals[0]?.total ?? 0 }
}
