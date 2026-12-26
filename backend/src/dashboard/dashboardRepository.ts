import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt, sql } from 'drizzle-orm'
import { db } from '../db/index.js'
import { bookingDecisionViews, bookings, roomClosures, rooms, securityEvents, users, userFavorites } from '../db/schema.js'
import { occupancyPercent, weeklyOpeningHours } from './dashboardMetrics.js'

export async function findUserSummary(userId: string, now: Date, weekEnd: Date) {
  const conditions = eq(bookings.userId, userId)
  const [profile] = await db.select({ name: sql<string>`coalesce(nullif(${users.displayName}, ''), ${users.email})` }).from(users).where(eq(users.id, userId)).limit(1)
  const [pending] = await db.select({ value: count() }).from(bookings).where(and(conditions, eq(bookings.statut, 'EN_ATTENTE')))
  const [approved] = await db.select({ value: count() }).from(bookings).where(and(conditions, eq(bookings.statut, 'APPROUVEE'), gte(bookings.debut, now)))
  const [refused] = await db.select({ value: count() }).from(bookings).where(and(conditions, eq(bookings.statut, 'REFUSEE')))
  const next = await db.select({ id: bookings.id, roomName: rooms.name, building: rooms.building, debut: bookings.debut, fin: bookings.fin })
    .from(bookings).innerJoin(rooms, eq(bookings.roomId, rooms.id))
    .where(and(conditions, eq(bookings.statut, 'APPROUVEE'), gte(bookings.debut, now)))
    .orderBy(asc(bookings.debut)).limit(1)
  const decisions = await db.select({ id: bookings.id, roomName: rooms.name, statut: bookings.statut, motifRefus: bookings.motifRefus, decidedAt: bookings.decidedAt })
    .from(bookings).innerJoin(rooms, eq(bookings.roomId, rooms.id))
    .where(and(conditions, inArray(bookings.statut, ['APPROUVEE', 'REFUSEE'])))
    .orderBy(desc(bookings.decidedAt)).limit(5)
  const viewed = decisions.length ? await db.select({ bookingId: bookingDecisionViews.bookingId }).from(bookingDecisionViews)
    .where(and(eq(bookingDecisionViews.userId, userId), inArray(bookingDecisionViews.bookingId, decisions.map((item) => item.id)))) : []
  const viewedIds = new Set(viewed.map((item) => item.bookingId))
  if (decisions.length) await db.insert(bookingDecisionViews).values(decisions.filter((item) => !viewedIds.has(item.id)).map((item) => ({ userId, bookingId: item.id }))).onConflictDoNothing()
  const favorites = await db.select({ id: rooms.id, name: rooms.name, building: rooms.building }).from(userFavorites)
    .innerJoin(rooms, eq(userFavorites.roomId, rooms.id)).where(eq(userFavorites.userId, userId)).orderBy(asc(userFavorites.createdAt)).limit(3)
  const base = { name: profile?.name ?? '', counters: { pending: pending.value, upcomingApproved: approved.value, refused: refused.value }, nextBooking: next[0] ?? null,
    decisions: decisions.map((item) => ({ ...item, isNew: !viewedIds.has(item.id) })), favorites }
  if (weekEnd <= now) return base
  const [series] = await db.select({ value: sql<number>`count(distinct ${bookings.serieId})`.mapWith(Number) }).from(bookings)
    .where(and(conditions, isNull(bookings.proposedRoomId), eq(bookings.statut, 'APPROUVEE'), gte(bookings.debut, now), sql`${bookings.serieId} is not null`))
  const recurringNext = await db.select({ serieId: bookings.serieId, debut: bookings.debut, fin: bookings.fin, roomName: rooms.name, building: rooms.building })
    .from(bookings).innerJoin(rooms, eq(bookings.roomId, rooms.id)).where(and(conditions, eq(bookings.statut, 'APPROUVEE'), gte(bookings.debut, now), sql`${bookings.serieId} is not null`))
    .orderBy(asc(bookings.debut)).limit(100)
  const week = await db.select({ id: bookings.id, roomName: rooms.name, building: rooms.building, debut: bookings.debut, fin: bookings.fin })
    .from(bookings).innerJoin(rooms, eq(bookings.roomId, rooms.id)).where(and(conditions, eq(bookings.statut, 'APPROUVEE'), gte(bookings.debut, now), lt(bookings.debut, weekEnd)))
    .orderBy(asc(bookings.debut))
  return { ...base, recurring: { seriesCount: series.value, next: recurringNext[0] ?? null }, week }
}

export async function findDisplayName(userId: string) {
  const [profile] = await db.select({ name: sql<string>`coalesce(nullif(${users.displayName}, ''), ${users.email})` }).from(users).where(eq(users.id, userId)).limit(1)
  return profile?.name ?? ''
}

export async function findAdminSummary(now: Date, dayStart: Date, dayEnd: Date, weekStart: Date, weekEnd: Date, monthStart: Date) {
  const [pending, pendingTotal, activeRooms, disabledRooms, disabledUsers, userCounts, decisions, conflicts, closures, topRooms, occupancy, events, recentEvents] = await Promise.all([
    db.select({ id: bookings.id, roomName: rooms.name, building: rooms.building, debut: bookings.debut, fin: bookings.fin, createdAt: bookings.createdAt }).from(bookings).innerJoin(rooms, eq(bookings.roomId, rooms.id)).where(eq(bookings.statut, 'EN_ATTENTE')).orderBy(asc(bookings.createdAt)).limit(5),
    db.select({ value: count() }).from(bookings).where(eq(bookings.statut, 'EN_ATTENTE')),
    db.select({ value: count() }).from(rooms).where(eq(rooms.isActive, true)),
    db.select({ value: count() }).from(rooms).where(eq(rooms.isActive, false)),
    db.select({ value: count() }).from(users).where(eq(users.status, 'disabled')),
    db.select({ role: users.role, value: count() }).from(users).groupBy(users.role),
    db.select({ approved: sql<number>`count(*) filter (where ${bookings.statut} = 'APPROUVEE')`.mapWith(Number), refused: sql<number>`count(*) filter (where ${bookings.statut} = 'REFUSEE')`.mapWith(Number) }).from(bookings).where(and(gte(bookings.decidedAt, dayStart), lt(bookings.decidedAt, dayEnd))),
    db.select({ value: sql<number>`count(distinct ${bookings.id})`.mapWith(Number) }).from(bookings).innerJoin(rooms, eq(bookings.roomId, rooms.id)).where(and(eq(bookings.statut, 'EN_ATTENTE'), sql`exists (select 1 from bookings b2 where b2.id <> ${bookings.id} and b2.room_id = ${bookings.roomId} and b2.statut = 'EN_ATTENTE' and b2.debut < ${bookings.fin} and b2.fin > ${bookings.debut})`)),
    db.select({ roomName: rooms.name, building: rooms.building }).from(roomClosures).innerJoin(rooms, eq(roomClosures.roomId, rooms.id)).where(and(lt(roomClosures.debut, now), gt(roomClosures.fin, now))),
    db.select({ roomId: rooms.id, roomName: rooms.name, building: rooms.building, value: count() }).from(bookings).innerJoin(rooms, eq(bookings.roomId, rooms.id)).where(and(gte(bookings.debut, monthStart), eq(bookings.statut, 'APPROUVEE'))).groupBy(rooms.id).orderBy(desc(count())).limit(5),
    db.select({ approved: sql<number>`coalesce(sum(extract(epoch from (least(${bookings.fin}, ${weekEnd}) - greatest(${bookings.debut}, ${weekStart}))) / 3600), 0)`.mapWith(Number) }).from(bookings).where(and(eq(bookings.statut, 'APPROUVEE'), lt(bookings.debut, weekEnd), gt(bookings.fin, weekStart))),
    db.select({ value: count() }).from(securityEvents).where(gte(securityEvents.createdAt, new Date(now.getTime() - 24 * 60 * 60_000))),
    db.select({ id: securityEvents.id, email: securityEvents.email, consecutiveFailures: securityEvents.consecutiveFailures, createdAt: securityEvents.createdAt }).from(securityEvents).orderBy(desc(securityEvents.createdAt)).limit(5),
  ])
  const openHours = weeklyOpeningHours((await db.select({ openingHours: rooms.openingHours }).from(rooms).where(eq(rooms.isActive, true))).map((row) => row.openingHours))
  return { pending: { count: pendingTotal[0].value, oldest: pending }, conflicts: conflicts[0]?.value ?? 0, decisionsToday: decisions[0] ?? { approved: 0, refused: 0 },
    campus: { activeRooms: activeRooms[0].value, occupancyPercent: occupancyPercent(occupancy[0].approved, openHours), topRooms },
    rooms: { closedNow: closures, disabled: disabledRooms[0].value }, accounts: { total: userCounts.reduce((sum, item) => sum + item.value, 0), byRole: Object.fromEntries(userCounts.map((item) => [item.role, item.value])), disabled: disabledUsers[0].value },
    security: { last24Hours: events[0].value, recent: recentEvents } }
}
