import { and, asc, count, desc, eq, gt, inArray, isNotNull, lt, ne, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '../db/index.js'
import { bookings, rooms, users } from '../db/schema.js'
import type { Role } from '../auth/permissions.js'
import { CAMPUS_TIMEZONE } from '../room/roomAvailabilityService.js'

export interface PendingRequestConflict {
  id: string
  requestKey: string
  requesterName: string
  requesterRole: Role
  roomName: string
  building: string
  debut: Date
  fin: Date
  isModification: boolean
}

export interface PendingRequestsQuery {
  roomId?: string
  date?: string
  role?: Role
  page: number
  pageSize: number
}

export interface TreatedRequestsQuery {
  status?: 'APPROUVEE' | 'REFUSEE'
  roomId?: string
  date?: string
  role?: Role
  administrator?: string
  page: number
  pageSize: number
}

function treatedRequestRows() {
  const admins = alias(users, 'decision_administrators')
  const requestId = sql<string>`coalesce(${bookings.serieId}, ${bookings.id})`
  return db.$with('treated_request_rows').as(
    db.select({
      requestId: requestId.as('request_id'),
      id: sql<string>`${bookings.id}`.as('booking_id'),
      requesterName: sql<string>`coalesce(nullif(${users.displayName}, ''), ${users.email})`.as('requester_name'),
      requesterRole: users.role,
      roomId: rooms.id,
      roomName: rooms.name,
      building: rooms.building,
      debut: bookings.debut,
      fin: bookings.fin,
      motif: bookings.motif,
      statut: bookings.statut,
      motifRefus: bookings.motifRefus,
      decidedAt: bookings.decidedAt,
      administratorId: bookings.decidedBy,
      administratorName: sql<string | null>`coalesce(nullif(${admins.displayName}, ''), ${admins.email})`.as('administrator_name'),
      occurrenceCount: sql<number>`count(*) over (partition by ${requestId})`.mapWith(Number).as('occurrence_count'),
      representativeOrder: sql<number>`row_number() over (partition by ${requestId} order by ${bookings.debut}, ${bookings.id})`.mapWith(Number).as('representative_order'),
    }).from(bookings)
      .innerJoin(users, eq(bookings.userId, users.id))
      .innerJoin(rooms, eq(bookings.roomId, rooms.id))
      .leftJoin(admins, eq(bookings.decidedBy, admins.id))
      .where(inArray(bookings.statut, ['APPROUVEE', 'REFUSEE'])),
  )
}

export async function findTreatedRequests(filters: TreatedRequestsQuery) {
  const rows = treatedRequestRows()
  const where = and(
    eq(rows.representativeOrder, 1),
    filters.status ? eq(rows.statut, filters.status) : undefined,
    filters.roomId ? eq(rows.roomId, filters.roomId) : undefined,
    filters.date ? sql`to_char(${rows.debut} at time zone ${CAMPUS_TIMEZONE}, 'YYYY-MM-DD') = ${filters.date}` : undefined,
    filters.role ? eq(rows.requesterRole, filters.role) : undefined,
    filters.administrator ? sql`lower(${rows.administratorName}) like ${`%${filters.administrator.toLowerCase()}%`}` : undefined,
  )
  const [totalResult] = await db.with(rows).select({ total: count() }).from(rows).where(where)
  const items = await db.with(rows).select({
    id: rows.id, requestKey: rows.requestId, requesterName: rows.requesterName,
    requesterRole: rows.requesterRole, roomId: rows.roomId, roomName: rows.roomName,
    building: rows.building, debut: rows.debut, fin: rows.fin, motif: rows.motif,
    statut: rows.statut, motifRefus: rows.motifRefus, decidedAt: rows.decidedAt,
    administratorName: rows.administratorName, occurrenceCount: rows.occurrenceCount,
  }).from(rows).where(where)
    .orderBy(desc(rows.decidedAt), asc(rows.requestId))
    .limit(filters.pageSize).offset((filters.page - 1) * filters.pageSize)
  return { items, total: totalResult.total }
}

function findConflicts(requestKeys: string[]) {
  if (requestKeys.length === 0) return Promise.resolve([])

  const candidates = alias(bookings, 'request_candidates')
  const candidateRooms = alias(rooms, 'candidate_rooms')
  const candidateProposedRooms = alias(rooms, 'candidate_proposed_rooms')
  const competitors = alias(bookings, 'request_competitors')
  const competitorUsers = alias(users, 'competitor_users')
  const competitorRooms = alias(rooms, 'competitor_rooms')
  const competitorProposedRooms = alias(rooms, 'competitor_proposed_rooms')

  const candidateKey = sql<string>`coalesce(${candidates.serieId}, ${candidates.id})`
  const competitorKey = sql<string>`coalesce(${competitors.serieId}, ${competitors.id})`
  const candidateRoomId = sql<string>`coalesce(${candidateProposedRooms.id}, ${candidateRooms.id})`
  const competitorRoomId = sql<string>`coalesce(${competitorProposedRooms.id}, ${competitorRooms.id})`
  const candidateDebut = sql<Date>`coalesce(${candidates.proposedDebut}, ${candidates.debut})`
  const candidateFin = sql<Date>`coalesce(${candidates.proposedFin}, ${candidates.fin})`
  const competitorDebut = sql<Date>`coalesce(${competitors.proposedDebut}, ${competitors.debut})`
    .mapWith((value) => new Date(String(value)))
  const competitorFin = sql<Date>`coalesce(${competitors.proposedFin}, ${competitors.fin})`
    .mapWith((value) => new Date(String(value)))

  const conflicts = db
    .select({
      requestKey: candidateKey,
      competitorKey,
      id: competitors.id,
      requesterName: sql<string>`coalesce(nullif(${competitorUsers.displayName}, ''), ${competitorUsers.email})`,
      requesterRole: competitorUsers.role,
      roomName: sql<string>`coalesce(${competitorProposedRooms.name}, ${competitorRooms.name})`,
      building: sql<string>`coalesce(${competitorProposedRooms.building}, ${competitorRooms.building})`,
      debut: competitorDebut,
      fin: competitorFin,
      isModification: sql<boolean>`${competitors.proposedRoomId} is not null`,
    })
    .from(candidates)
    .innerJoin(candidateRooms, eq(candidates.roomId, candidateRooms.id))
    .leftJoin(candidateProposedRooms, eq(candidates.proposedRoomId, candidateProposedRooms.id))
    .innerJoin(competitors, and(
      lt(candidateDebut, competitorFin),
      gt(candidateFin, competitorDebut),
      ne(candidateKey, competitorKey),
      or(
        eq(competitors.statut, 'EN_ATTENTE'),
        and(eq(competitors.statut, 'APPROUVEE'), isNotNull(competitors.proposedRoomId)),
      ),
    ))
    .innerJoin(competitorUsers, eq(competitors.userId, competitorUsers.id))
    .innerJoin(competitorRooms, eq(competitors.roomId, competitorRooms.id))
    .leftJoin(competitorProposedRooms, eq(competitors.proposedRoomId, competitorProposedRooms.id))
    .where(and(
      inArray(candidateKey, requestKeys),
      eq(candidateRoomId, competitorRoomId),
      or(
        eq(candidates.statut, 'EN_ATTENTE'),
        and(eq(candidates.statut, 'APPROUVEE'), isNotNull(candidates.proposedRoomId)),
      ),
    ))
    .orderBy(asc(competitors.id))

  return conflicts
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
      ? sql`to_char(${rows.debut} at time zone ${CAMPUS_TIMEZONE}, 'YYYY-MM-DD') = ${filters.date}`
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
      requestKey: rows.requestId,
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

  const conflicts = await findConflicts([...new Set(items.map((item) => item.requestKey))])
  const conflictsByRequest = new Map<string, PendingRequestConflict[]>()
  const seenConflictGroups = new Set<string>()

  for (const conflict of conflicts) {
    const key = `${conflict.requestKey}:${conflict.competitorKey}`
    if (seenConflictGroups.has(key)) continue
    seenConflictGroups.add(key)
    const requestConflicts = conflictsByRequest.get(conflict.requestKey) ?? []
    requestConflicts.push({
      id: conflict.id,
      requestKey: conflict.competitorKey,
      requesterName: conflict.requesterName,
      requesterRole: conflict.requesterRole,
      roomName: conflict.roomName,
      building: conflict.building,
      debut: conflict.debut,
      fin: conflict.fin,
      isModification: conflict.isModification,
    })
    conflictsByRequest.set(conflict.requestKey, requestConflicts)
  }

  return {
    items: items.map((item) => ({
      ...item,
      conflicts: conflictsByRequest.get(item.requestKey) ?? [],
    })),
    total: totalResult.total,
  }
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
