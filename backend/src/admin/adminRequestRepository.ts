import { and, asc, count, eq, isNotNull, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '../db/index.js'
import { bookings, rooms, users } from '../db/schema.js'
import type { Role } from '../auth/permissions.js'

export interface PendingRequestsQuery {
  roomId?: string
  date?: string
  role?: Role
  page: number
  pageSize: number
}

function activeRequestRows() {
  const proposedRooms = alias(rooms, 'proposed_rooms')
  const requestId = sql<string>`coalesce(${bookings.serieId}, ${bookings.id})`
  const effectiveRoomId = sql<string>`coalesce(${proposedRooms.id}, ${rooms.id})`
  const effectiveDebut = sql<Date>`coalesce(${bookings.proposedDebut}, ${bookings.debut})`
    .mapWith((value) => new Date(String(value)))
  const effectiveFin = sql<Date>`coalesce(${bookings.proposedFin}, ${bookings.fin})`
    .mapWith((value) => new Date(String(value)))
  const effectiveMotif = sql<string>`coalesce(${bookings.proposedMotif}, ${bookings.motif})`
  const activeRequest = or(
    eq(bookings.statut, 'EN_ATTENTE'),
    and(eq(bookings.statut, 'APPROUVEE'), isNotNull(bookings.proposedRoomId)),
  )

  return db.$with('active_request_rows').as(
    db
      .select({
        requestId: requestId.as('request_id'),
        bookingId: sql<string>`${bookings.id}`.as('booking_id'),
        requesterName: sql<string>`coalesce(nullif(${users.displayName}, ''), ${users.email})`.as('requester_name'),
        requesterRole: users.role,
        roomId: effectiveRoomId.as('room_id'),
        roomName: sql<string>`coalesce(${proposedRooms.name}, ${rooms.name})`.as('room_name'),
        building: sql<string>`coalesce(${proposedRooms.building}, ${rooms.building})`.as('building'),
        debut: effectiveDebut.as('debut'),
        fin: effectiveFin.as('fin'),
        motif: effectiveMotif.as('motif'),
        submittedAt: sql<Date>`
          case
            when ${bookings.statut} = 'EN_ATTENTE' then ${bookings.createdAt}
            else ${bookings.updatedAt}
          end
        `.mapWith((value) => new Date(String(value))).as('submitted_at'),
        isModification: sql<boolean>`${bookings.proposedRoomId} is not null`.as('is_modification'),
        occurrenceCount: sql<number>`
          count(*) over (partition by ${requestId})
        `.mapWith(Number).as('occurrence_count'),
        representativeOrder: sql<number>`
          row_number() over (partition by ${requestId} order by ${effectiveDebut}, ${bookings.id})
        `.mapWith(Number).as('representative_order'),
      })
      .from(bookings)
      .innerJoin(users, eq(bookings.userId, users.id))
      .innerJoin(rooms, eq(bookings.roomId, rooms.id))
      .leftJoin(proposedRooms, eq(bookings.proposedRoomId, proposedRooms.id))
      .where(activeRequest),
  )
}

function requestFilters(
  rows: ReturnType<typeof activeRequestRows>,
  filters: Pick<PendingRequestsQuery, 'roomId' | 'date' | 'role'>,
) {
  return and(
    eq(rows.representativeOrder, 1),
    filters.roomId ? eq(rows.roomId, filters.roomId) : undefined,
    filters.date
      ? sql`to_char(${rows.debut} at time zone 'Africa/Casablanca', 'YYYY-MM-DD') = ${filters.date}`
      : undefined,
    filters.role ? eq(rows.requesterRole, filters.role) : undefined,
  )
}

export async function findPendingRequests(filters: PendingRequestsQuery) {
  const rows = activeRequestRows()
  const where = requestFilters(rows, filters)
  const [totalResult] = await db
    .with(rows)
    .select({ total: count() })
    .from(rows)
    .where(where)

  const items = await db
    .with(rows)
    .select({
      id: rows.bookingId,
      requesterName: rows.requesterName,
      requesterRole: rows.requesterRole,
      roomId: rows.roomId,
      roomName: rows.roomName,
      building: rows.building,
      debut: rows.debut,
      fin: rows.fin,
      motif: rows.motif,
      submittedAt: rows.submittedAt,
      isModification: rows.isModification,
      occurrenceCount: rows.occurrenceCount,
    })
    .from(rows)
    .where(where)
    .orderBy(asc(rows.submittedAt), asc(rows.requestId))
    .limit(filters.pageSize)
    .offset((filters.page - 1) * filters.pageSize)

  return { items, total: totalResult.total }
}

export async function countPendingRequests() {
  const rows = activeRequestRows()
  const [result] = await db
    .with(rows)
    .select({ total: count() })
    .from(rows)
    .where(eq(rows.representativeOrder, 1))

  return result.total
}
