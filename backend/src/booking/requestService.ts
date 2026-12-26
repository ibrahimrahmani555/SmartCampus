import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm'
import { db } from '../db/index.js'
import { bookings, rooms, users } from '../db/schema.js'
import * as bookingRepository from './bookingRepository.js'
import { REQUEST_APPROVED_EVENT, requestEvents, type RequestApprovedEvent } from './requestEvents.js'
import { enqueueBookingEmails } from './bookingEmailJobs.js'

const alreadyProcessedMessage = 'Cette demande a déjà été traitée.'

export class RequestAlreadyProcessedError extends Error {
  constructor() {
    super(alreadyProcessedMessage)
    this.name = 'RequestAlreadyProcessedError'
  }
}

export class RequestNotFoundError extends Error {
  constructor() {
    super('Cette demande est introuvable.')
    this.name = 'RequestNotFoundError'
  }
}

export class RequestAdministratorRequiredError extends Error {
  constructor() {
    super('Accès refusé.')
    this.name = 'RequestAdministratorRequiredError'
  }
}

export class RequestRejectionReasonRequiredError extends Error {
  constructor() {
    super('Le motif du refus doit contenir au moins 5 caractères.')
    this.name = 'RequestRejectionReasonRequiredError'
  }
}

type Booking = typeof bookings.$inferSelect

function isPendingProposal(booking: Booking) {
  return booking.statut === 'APPROUVEE' && booking.proposedRoomId !== null
}

function isActionable(booking: Booking) {
  return booking.statut === 'EN_ATTENTE' || isPendingProposal(booking)
}

async function assertAdministrator(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], adminId: string) {
  const [admin] = await tx
    .select({ role: users.role, status: users.status })
    .from(users)
    .where(eq(users.id, adminId))
    .limit(1)

  if (!admin || admin.role !== 'admin' || admin.status !== 'active') {
    throw new RequestAdministratorRequiredError()
  }
}

async function lockRequestRows(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], bookingId: string) {
  const [target] = await tx
    .select({ id: bookings.id, serieId: bookings.serieId })
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1)

  if (!target) throw new RequestNotFoundError()

  const rows = await tx
    .select()
    .from(bookings)
    .where(target.serieId ? eq(bookings.serieId, target.serieId) : eq(bookings.id, target.id))
    .orderBy(asc(bookings.id))
    .for('update')

  const lockedTarget = rows.find((booking) => booking.id === target.id)
  if (!lockedTarget) throw new RequestNotFoundError()
  if (!isActionable(lockedTarget)) throw new RequestAlreadyProcessedError()

  return rows.filter(isActionable)
}

async function lockRooms(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  rows: Booking[],
) {
  const roomIds = [...new Set(rows.map((booking) => (
    isPendingProposal(booking) ? booking.proposedRoomId! : booking.roomId
  )))].sort()

  await tx
    .select({ id: rooms.id })
    .from(rooms)
    .where(inArray(rooms.id, roomIds))
    .orderBy(asc(rooms.id))
    .for('update')
}

export async function approve(bookingId: string, adminId: string) {
  const approved = await db.transaction(async (tx) => {
    await assertAdministrator(tx, adminId)
    const rows = await lockRequestRows(tx, bookingId)
    await lockRooms(tx, rows)

    for (const booking of rows) {
      const roomId = isPendingProposal(booking) ? booking.proposedRoomId! : booking.roomId
      const debut = isPendingProposal(booking) ? booking.proposedDebut! : booking.debut
      const fin = isPendingProposal(booking) ? booking.proposedFin! : booking.fin
      if (await bookingRepository.hasConflict(roomId, debut, fin, booking.id, tx)) {
        throw new bookingRepository.BookingConflictError()
      }
    }

    const decidedAt = new Date()
    const approvedBookings: Booking[] = []

    for (const booking of rows) {
      const proposal = isPendingProposal(booking)
      const [updated] = await tx
        .update(bookings)
        .set(proposal
          ? {
              roomId: booking.proposedRoomId!,
              debut: booking.proposedDebut!,
              fin: booking.proposedFin!,
              motif: booking.proposedMotif!,
              proposedRoomId: null,
              proposedDebut: null,
              proposedFin: null,
              proposedMotif: null,
              confirmationEnvoyeeAt: null,
              rappelEnvoyeAt: null,
              motifRefus: null,
              decidedBy: adminId,
              decidedAt,
              updatedAt: decidedAt,
            }
          : {
              statut: 'APPROUVEE',
              motifRefus: null,
              decidedBy: adminId,
              decidedAt,
              updatedAt: decidedAt,
            })
        .where(proposal
          ? and(
              eq(bookings.id, booking.id),
              eq(bookings.statut, 'APPROUVEE'),
              isNotNull(bookings.proposedRoomId),
            )
          : and(eq(bookings.id, booking.id), eq(bookings.statut, 'EN_ATTENTE')))
        .returning()

      if (!updated) throw new RequestAlreadyProcessedError()
      approvedBookings.push(updated)
      await enqueueBookingEmails(tx, { id: updated.id, debut: updated.debut }, decidedAt)
    }

    return { bookings: approvedBookings, decidedAt }
  })

  for (const booking of approved.bookings) {
    const event: RequestApprovedEvent = {
      bookingId: booking.id,
      requesterId: booking.userId,
      adminId,
      decidedAt: approved.decidedAt,
    }
    requestEvents.emit(REQUEST_APPROVED_EVENT, event)
  }

  return approved.bookings.find((booking) => booking.id === bookingId)!
}

export async function reject(bookingId: string, adminId: string, motif: string) {
  const normalizedMotif = motif.trim()
  if (normalizedMotif.length < 5) throw new RequestRejectionReasonRequiredError()

  return db.transaction(async (tx) => {
    await assertAdministrator(tx, adminId)
    const rows = await lockRequestRows(tx, bookingId)

    const decidedAt = new Date()
    let rejectedBooking: Booking | undefined

    for (const booking of rows) {
      const proposal = isPendingProposal(booking)
      const [updated] = await tx
        .update(bookings)
        .set({
          statut: proposal ? 'APPROUVEE' : 'REFUSEE',
          motifRefus: normalizedMotif,
          proposedRoomId: null,
          proposedDebut: null,
          proposedFin: null,
          proposedMotif: null,
          decidedBy: adminId,
          decidedAt,
          updatedAt: decidedAt,
        })
        .where(proposal
          ? and(
              eq(bookings.id, booking.id),
              eq(bookings.statut, 'APPROUVEE'),
              isNotNull(bookings.proposedRoomId),
            )
          : and(eq(bookings.id, booking.id), eq(bookings.statut, 'EN_ATTENTE')))
        .returning()

      if (!updated) throw new RequestAlreadyProcessedError()
      if (updated.id === bookingId) rejectedBooking = updated
    }

    if (!rejectedBooking) throw new RequestNotFoundError()
    return rejectedBooking
  })
}
