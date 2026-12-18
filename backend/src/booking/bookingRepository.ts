import { randomUUID } from 'node:crypto'
import { and, asc, count, desc, eq, gt, inArray, lt, ne } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '../db/index.js'
import { bookings, roomClosures, rooms } from '../db/schema.js'

export type NewBooking = typeof bookings.$inferInsert
export type BookingEdit = Pick<NewBooking, 'roomId' | 'debut' | 'fin' | 'motif'>
export type NewBookingOccurrence = Pick<NewBooking, 'userId' | 'roomId' | 'debut' | 'fin' | 'motif'>

export class BookingSeriesConflictError extends Error {
  constructor(
    readonly conflicts: Array<{ debut: Date; fin: Date; reason: 'BOOKING_CONFLICT' | 'ROOM_CLOSED' | 'BOOKING_CONFLICT_AND_ROOM_CLOSED' }>,
  ) {
    super('Une ou plusieurs occurrences sont en conflit ou concernent une salle fermée.')
    this.name = 'BookingSeriesConflictError'
  }
}

export class BookingSeriesNotFoundError extends Error {
  constructor() {
    super('La série de réservations est introuvable.')
    this.name = 'BookingSeriesNotFoundError'
  }
}

export class BookingConflictError extends Error {
  constructor() {
    super('Une réservation approuvée existe déjà pour cette salle et cette période.')
    this.name = 'BookingConflictError'
  }
}

export class BookingRoomUnavailableError extends Error {
  constructor() {
    super('La salle est introuvable ou inactive.')
    this.name = 'BookingRoomUnavailableError'
  }
}

export class BookingCancellationNotFoundError extends Error {
  constructor() {
    super('La réservation est introuvable.')
    this.name = 'BookingCancellationNotFoundError'
  }
}

export class BookingCancellationNotAllowedError extends Error {
  constructor() {
    super('Cette réservation ne peut plus être annulée.')
    this.name = 'BookingCancellationNotAllowedError'
  }
}

export class BookingAlreadyStartedError extends Error {
  constructor() {
    super('Cette réservation a déjà commencé et ne peut plus être annulée.')
    this.name = 'BookingAlreadyStartedError'
  }
}

export class BookingEditNotFoundError extends Error {
  constructor() {
    super('La réservation est introuvable.')
    this.name = 'BookingEditNotFoundError'
  }
}

export class BookingEditNotAllowedError extends Error {
  constructor() {
    super('Cette réservation ne peut pas être modifiée.')
    this.name = 'BookingEditNotAllowedError'
  }
}

export class BookingEditAlreadyStartedError extends Error {
  constructor() {
    super('Le créneau a déjà commencé, la réservation ne peut plus être modifiée.')
    this.name = 'BookingEditAlreadyStartedError'
  }
}

function conflictCondition(roomId: string, debut: Date, fin: Date, excludeBookingId?: string) {
  return and(
    eq(bookings.roomId, roomId),
    eq(bookings.statut, 'APPROUVEE'),
    lt(bookings.debut, fin),
    gt(bookings.fin, debut),
    excludeBookingId ? ne(bookings.id, excludeBookingId) : undefined,
  )
}

export async function create(booking: NewBooking) {
  const [createdBooking] = await db.insert(bookings).values(booking).returning()
  return createdBooking
}

export async function createPendingBooking(booking: Omit<NewBooking, 'statut'>) {
  return db.transaction(async (tx) => {
    const [room] = await tx
      .select({ id: rooms.id, isActive: rooms.isActive })
      .from(rooms)
      .where(eq(rooms.id, booking.roomId))
      .for('update')
      .limit(1)

    if (!room?.isActive) throw new BookingRoomUnavailableError()

    const [conflict] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(conflictCondition(booking.roomId, booking.debut, booking.fin))
      .limit(1)

    if (conflict) throw new BookingConflictError()

    const [createdBooking] = await tx
      .insert(bookings)
      .values({ ...booking, statut: 'EN_ATTENTE' })
      .returning()

    return createdBooking
  })
}

export async function createWeeklyBookingSeries(occurrences: NewBookingOccurrence[]) {
  if (occurrences.length === 0) throw new Error('Une série doit contenir au moins une occurrence.')

  return db.transaction(async (tx) => {
    const roomId = occurrences[0].roomId
    const [room] = await tx
      .select({ id: rooms.id, isActive: rooms.isActive })
      .from(rooms)
      .where(eq(rooms.id, roomId))
      .for('update')
      .limit(1)

    if (!room?.isActive || occurrences.some((occurrence) => occurrence.roomId !== roomId)) {
      throw new BookingRoomUnavailableError()
    }

    const conflicts: BookingSeriesConflictError['conflicts'] = []
    for (const occurrence of occurrences) {
      const [bookingConflict] = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(conflictCondition(roomId, occurrence.debut, occurrence.fin))
        .limit(1)
      const [closureConflict] = await tx
        .select({ id: roomClosures.id })
        .from(roomClosures)
        .where(and(
          eq(roomClosures.roomId, roomId),
          lt(roomClosures.debut, occurrence.fin),
          gt(roomClosures.fin, occurrence.debut),
        ))
        .limit(1)

      if (bookingConflict || closureConflict) {
        conflicts.push({
          debut: occurrence.debut,
          fin: occurrence.fin,
          reason: bookingConflict && closureConflict
            ? 'BOOKING_CONFLICT_AND_ROOM_CLOSED'
            : bookingConflict
              ? 'BOOKING_CONFLICT'
              : 'ROOM_CLOSED',
        })
      }
    }

    if (conflicts.length > 0) throw new BookingSeriesConflictError(conflicts)

    const serieId = randomUUID()
    return tx
      .insert(bookings)
      .values(occurrences.map((occurrence) => ({
        ...occurrence,
        serieId,
        statut: 'EN_ATTENTE' as const,
      })))
      .returning()
  })
}

export async function cancelBookingSeries(serieId: string, userId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const seriesBookings = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.serieId, serieId), eq(bookings.userId, userId)))
      .orderBy(asc(bookings.id))
      .for('update')

    if (seriesBookings.length === 0) throw new BookingSeriesNotFoundError()

    const cancellable = seriesBookings.filter((booking) => (
      booking.debut > now && (booking.statut === 'EN_ATTENTE' || booking.statut === 'APPROUVEE')
    ))
    const startedCount = seriesBookings.filter((booking) => (
      booking.debut <= now && (booking.statut === 'EN_ATTENTE' || booking.statut === 'APPROUVEE')
    )).length
    const ids = cancellable.map((booking) => booking.id)

    if (ids.length > 0) {
      await tx
        .select({ id: rooms.id })
        .from(rooms)
        .where(inArray(rooms.id, [...new Set(cancellable.map((booking) => booking.roomId))]))
        .orderBy(asc(rooms.id))
        .for('update')

      await tx
        .update(bookings)
        .set({
          statut: 'ANNULEE',
          proposedRoomId: null,
          proposedDebut: null,
          proposedFin: null,
          proposedMotif: null,
          updatedAt: now,
        })
        .where(and(inArray(bookings.id, ids), eq(bookings.userId, userId)))
    }

    return { cancelledCount: ids.length, startedCount }
  })
}

export async function hasConflict(
  roomId: string,
  debut: Date,
  fin: Date,
  excludeBookingId?: string,
) {
  const [conflict] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(conflictCondition(roomId, debut, fin, excludeBookingId))
    .limit(1)

  return conflict !== undefined
}

export async function approveBooking(bookingId: string) {
  return db.transaction(async (tx) => {
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .for('update')
      .limit(1)

    if (!booking) throw new Error('Réservation introuvable.')
    if (booking.statut !== 'EN_ATTENTE') throw new Error('Seules les réservations en attente peuvent être approuvées.')

    await tx
      .select({ id: rooms.id })
      .from(rooms)
      .where(eq(rooms.id, booking.roomId))
      .for('update')

    const [conflict] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(conflictCondition(booking.roomId, booking.debut, booking.fin, booking.id))
      .limit(1)

    if (conflict) throw new BookingConflictError()

    const [approvedBooking] = await tx
      .update(bookings)
      .set({ statut: 'APPROUVEE', updatedAt: new Date() })
      .where(and(eq(bookings.id, bookingId), eq(bookings.statut, 'EN_ATTENTE')))
      .returning()

    if (!approvedBooking) throw new Error('La réservation n’est plus en attente.')
    return approvedBooking
  })
}

export async function updateBooking(bookingId: string, userId: string, edit: BookingEdit) {
  return db.transaction(async (tx) => {
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .for('update')
      .limit(1)

    if (!booking || booking.userId !== userId) throw new BookingEditNotFoundError()
    if (booking.statut !== 'EN_ATTENTE' && booking.statut !== 'APPROUVEE') {
      throw new BookingEditNotAllowedError()
    }

    const now = new Date()
    if (booking.debut <= now) throw new BookingEditAlreadyStartedError()

    const lockedRooms = await tx
      .select({ id: rooms.id, isActive: rooms.isActive })
      .from(rooms)
      .where(inArray(rooms.id, [...new Set([booking.roomId, edit.roomId])]))
      .orderBy(asc(rooms.id))
      .for('update')

    const targetRoom = lockedRooms.find((room) => room.id === edit.roomId)
    if (!targetRoom?.isActive) throw new BookingRoomUnavailableError()

    const [conflict] = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(conflictCondition(edit.roomId, edit.debut, edit.fin, booking.id))
      .limit(1)

    if (conflict) throw new BookingConflictError()

    const [updatedBooking] = await tx
      .update(bookings)
      .set(booking.statut === 'EN_ATTENTE'
        ? {
            roomId: edit.roomId,
            debut: edit.debut,
            fin: edit.fin,
            motif: edit.motif,
            proposedRoomId: null,
            proposedDebut: null,
            proposedFin: null,
            proposedMotif: null,
            updatedAt: now,
          }
        : {
            proposedRoomId: edit.roomId,
            proposedDebut: edit.debut,
            proposedFin: edit.fin,
            proposedMotif: edit.motif,
            updatedAt: now,
          })
      .where(eq(bookings.id, bookingId))
      .returning()

    return updatedBooking
  })
}

export async function cancelBooking(bookingId: string, userId: string) {
  return db.transaction(async (tx) => {
    const [booking] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .for('update')
      .limit(1)

    if (!booking || booking.userId !== userId) throw new BookingCancellationNotFoundError()
    if (booking.statut !== 'EN_ATTENTE' && booking.statut !== 'APPROUVEE') {
      throw new BookingCancellationNotAllowedError()
    }

    const now = new Date()
    if (booking.debut <= now) throw new BookingAlreadyStartedError()

    const [cancelledBooking] = await tx
      .update(bookings)
      .set({
        statut: 'ANNULEE',
        proposedRoomId: null,
        proposedDebut: null,
        proposedFin: null,
        proposedMotif: null,
        updatedAt: now,
      })
      .where(and(
        eq(bookings.id, bookingId),
        eq(bookings.userId, userId),
        inArray(bookings.statut, ['EN_ATTENTE', 'APPROUVEE']),
        gt(bookings.debut, now),
      ))
      .returning()

    if (!cancelledBooking) throw new BookingCancellationNotAllowedError()
    return cancelledBooking
  })
}

export async function findApprovedOverlapping(roomIds: string[], from: Date, to: Date) {
  if (roomIds.length === 0) return []

  return db
    .select({
      roomId: bookings.roomId,
      from: bookings.debut,
      to: bookings.fin,
    })
    .from(bookings)
    .where(and(
      inArray(bookings.roomId, roomIds),
      eq(bookings.statut, 'APPROUVEE'),
      lt(bookings.debut, to),
      gt(bookings.fin, from),
    ))
}

export async function findById(id: string) {
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1)
  return booking
}

export async function findByUserId(userId: string) {
  return db
    .select()
    .from(bookings)
    .where(eq(bookings.userId, userId))
    .orderBy(asc(bookings.debut))
}

export async function findPageByUserId(userId: string, page: number, pageSize: number) {
  const proposedRooms = alias(rooms, 'proposed_rooms')
  const [totalResult] = await db
    .select({ total: count() })
    .from(bookings)
    .where(eq(bookings.userId, userId))

  const items = await db
    .select({
      id: bookings.id,
      roomId: rooms.id,
      roomName: rooms.name,
      building: rooms.building,
      debut: bookings.debut,
      fin: bookings.fin,
      motif: bookings.motif,
      statut: bookings.statut,
      motifRefus: bookings.motifRefus,
      serieId: bookings.serieId,
      proposedRoomId: bookings.proposedRoomId,
      proposedRoomName: proposedRooms.name,
      proposedBuilding: proposedRooms.building,
      proposedDebut: bookings.proposedDebut,
      proposedFin: bookings.proposedFin,
      proposedMotif: bookings.proposedMotif,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .innerJoin(rooms, eq(bookings.roomId, rooms.id))
    .leftJoin(proposedRooms, eq(bookings.proposedRoomId, proposedRooms.id))
    .where(eq(bookings.userId, userId))
    .orderBy(desc(bookings.debut), desc(bookings.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize)

  return { items, total: totalResult.total }
}

export async function findByRoomAndPeriod(roomId: string, periodStart: Date, periodEnd: Date) {
  return db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.roomId, roomId),
        lt(bookings.debut, periodEnd),
        gt(bookings.fin, periodStart),
      ),
    )
    .orderBy(asc(bookings.debut))
}
