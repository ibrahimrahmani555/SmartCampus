import { and, asc, count, desc, eq, gt, lt, ne } from 'drizzle-orm'
import { db } from '../db/index.js'
import { bookings, rooms } from '../db/schema.js'

export type NewBooking = typeof bookings.$inferInsert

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
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .innerJoin(rooms, eq(bookings.roomId, rooms.id))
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
