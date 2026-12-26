import { randomUUID } from 'node:crypto'
import { eq, inArray } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/index.js'
import { bookings, emailJobs, rooms, users } from '../db/schema.js'
import { BookingConflictError, hasConflict } from './bookingRepository.js'
import {
  BOOKING_APPROVED_EVENT,
  REQUEST_APPROVED_EVENT,
  requestEvents,
  type RequestApprovedEvent,
} from './requestEvents.js'
import {
  approve,
  reject,
  RequestAdministratorRequiredError,
  RequestAlreadyProcessedError,
  RequestRejectionReasonRequiredError,
} from './requestService.js'

describe('requestService', () => {
  const building = `SC73-${randomUUID()}`
  const start = new Date('2027-01-18T10:00:00.000Z')
  const end = new Date('2027-01-18T11:00:00.000Z')
  let requesterId: string
  let staffId: string
  let adminId: string
  let roomId: string

  beforeEach(async () => {
    const [requester] = await db
      .insert(users)
      .values({ email: `${randomUUID()}@smartcampus.test`, passwordHash: 'test-hash' })
      .returning({ id: users.id })
    const [admin] = await db
      .insert(users)
      .values({ email: `${randomUUID()}@smartcampus.test`, passwordHash: 'test-hash', role: 'admin' })
      .returning({ id: users.id })
    const [staff] = await db
      .insert(users)
      .values({ email: `${randomUUID()}@smartcampus.test`, passwordHash: 'test-hash', role: 'staff' })
      .returning({ id: users.id })
    const [room] = await db
      .insert(rooms)
      .values({ name: 'Request test room', building, capacity: 20, equipment: [] })
      .returning({ id: rooms.id })

    requesterId = requester.id
    staffId = staff.id
    adminId = admin.id
    roomId = room.id
  })

  afterEach(async () => {
    await db.delete(bookings).where(eq(bookings.userId, requesterId))
    await db.delete(rooms).where(eq(rooms.id, roomId))
    await db.delete(users).where(eq(users.id, adminId))
    await db.delete(users).where(eq(users.id, staffId))
    await db.delete(users).where(eq(users.id, requesterId))
  })

  async function createBooking(overrides: Partial<typeof bookings.$inferInsert> = {}) {
    const [booking] = await db
      .insert(bookings)
      .values({
        userId: requesterId,
        roomId,
        debut: start,
        fin: end,
        motif: 'Test request',
        ...overrides,
      })
      .returning()
    return booking
  }

  it('approves a pending request and records the administrator and decision time', async () => {
    const request = await createBooking()
    expect(BOOKING_APPROVED_EVENT).toBe('BookingApproved')
    expect(REQUEST_APPROVED_EVENT).toBe(BOOKING_APPROVED_EVENT)
    const events: RequestApprovedEvent[] = []
    const onApproved = (event: RequestApprovedEvent) => events.push(event)
    requestEvents.on(REQUEST_APPROVED_EVENT, onApproved)

    try {
      const approved = await approve(request.id, adminId)

      expect(approved).toMatchObject({
        statut: 'APPROUVEE',
        decidedBy: adminId,
        decidedAt: expect.any(Date),
      })
      expect(await hasConflict(roomId, start, end)).toBe(true)
      expect(await db.select({ type: emailJobs.type }).from(emailJobs).where(eq(emailJobs.bookingId, request.id)))
        .toEqual(expect.arrayContaining([{ type: 'confirmation' }, { type: 'reminder' }]))
      expect(events).toEqual([{
        bookingId: request.id,
        requesterId,
        adminId,
        decidedAt: approved.decidedAt,
      }])
    } finally {
      requestEvents.off(REQUEST_APPROVED_EVENT, onApproved)
    }
  })

  it('requires at least five trimmed characters and records a valid refusal reason', async () => {
    const request = await createBooking()

    await expect(reject(request.id, adminId, '     ')).rejects.toBeInstanceOf(
      RequestRejectionReasonRequiredError,
    )
    await expect(reject(request.id, adminId, '  abcd  ')).rejects.toBeInstanceOf(
      RequestRejectionReasonRequiredError,
    )
    expect(await db.select().from(bookings).where(eq(bookings.id, request.id))).toMatchObject([
      { statut: 'EN_ATTENTE', motifRefus: null },
    ])

    const refused = await reject(request.id, adminId, '  Motif  ')
    expect(refused).toMatchObject({
      statut: 'REFUSEE',
      motifRefus: 'Motif',
      decidedBy: adminId,
      decidedAt: expect.any(Date),
    })
    await expect(reject(request.id, adminId, 'Autre motif')).rejects.toBeInstanceOf(RequestAlreadyProcessedError)
  })

  it('rejects repeated decisions and decisions on approved, refused, or cancelled requests', async () => {
    const approvedRequest = await createBooking()
    await approve(approvedRequest.id, adminId)
    await expect(approve(approvedRequest.id, adminId)).rejects.toBeInstanceOf(RequestAlreadyProcessedError)
    await expect(reject(approvedRequest.id, adminId, 'Motif')).rejects.toBeInstanceOf(RequestAlreadyProcessedError)

    const refusedRequest = await createBooking({
      debut: new Date('2027-01-19T10:00:00.000Z'),
      fin: new Date('2027-01-19T11:00:00.000Z'),
    })
    await reject(refusedRequest.id, adminId, 'Motif')
    await expect(approve(refusedRequest.id, adminId)).rejects.toBeInstanceOf(RequestAlreadyProcessedError)

    const cancelledRequest = await createBooking({
      statut: 'ANNULEE',
      debut: new Date('2027-01-20T10:00:00.000Z'),
      fin: new Date('2027-01-20T11:00:00.000Z'),
    })
    await expect(approve(cancelledRequest.id, adminId)).rejects.toBeInstanceOf(RequestAlreadyProcessedError)
    await expect(reject(cancelledRequest.id, adminId, 'Motif')).rejects.toBeInstanceOf(
      RequestAlreadyProcessedError,
    )
  })

  it('does not approve a pending request if an approved booking occupies its slot', async () => {
    await createBooking({ statut: 'APPROUVEE' })
    const request = await createBooking()
    const events: RequestApprovedEvent[] = []
    const onApproved = (event: RequestApprovedEvent) => events.push(event)
    requestEvents.on(REQUEST_APPROVED_EVENT, onApproved)

    try {
      await expect(approve(request.id, adminId)).rejects.toBeInstanceOf(BookingConflictError)
      expect(await db.select().from(bookings).where(eq(bookings.id, request.id))).toMatchObject([
        { statut: 'EN_ATTENTE', decidedAt: null },
      ])
      expect(events).toEqual([])
    } finally {
      requestEvents.off(REQUEST_APPROVED_EVENT, onApproved)
    }
  })

  it('applies an approved booking proposal without changing its original request status', async () => {
    const request = await createBooking({
      statut: 'APPROUVEE',
      proposedRoomId: roomId,
      proposedDebut: new Date('2027-01-18T12:00:00.000Z'),
      proposedFin: new Date('2027-01-18T13:00:00.000Z'),
      proposedMotif: 'Motif modifié',
    })

    const approved = await approve(request.id, adminId)

    expect(approved).toMatchObject({
      statut: 'APPROUVEE',
      debut: new Date('2027-01-18T12:00:00.000Z'),
      fin: new Date('2027-01-18T13:00:00.000Z'),
      motif: 'Motif modifié',
      proposedRoomId: null,
      proposedDebut: null,
      proposedFin: null,
      proposedMotif: null,
      decidedBy: adminId,
    })
    expect(await hasConflict(roomId, start, end)).toBe(false)
    expect(await hasConflict(roomId, approved.debut, approved.fin)).toBe(true)
  })

  it('rejects a booking proposal while keeping the approved original booking intact', async () => {
    const proposedStart = new Date('2027-01-18T12:00:00.000Z')
    const proposedEnd = new Date('2027-01-18T13:00:00.000Z')
    const request = await createBooking({
      statut: 'APPROUVEE',
      proposedRoomId: roomId,
      proposedDebut: proposedStart,
      proposedFin: proposedEnd,
      proposedMotif: 'Motif modifié',
    })

    const refused = await reject(request.id, adminId, 'Créneau non disponible')

    expect(refused).toMatchObject({
      statut: 'APPROUVEE',
      debut: start,
      fin: end,
      motif: 'Test request',
      motifRefus: 'Créneau non disponible',
      proposedRoomId: null,
      proposedDebut: null,
      proposedFin: null,
      proposedMotif: null,
      decidedBy: adminId,
    })
    expect(await hasConflict(roomId, start, end)).toBe(true)
    expect(await hasConflict(roomId, proposedStart, proposedEnd)).toBe(false)
  })

  it('decides all actionable occurrences of a series atomically', async () => {
    const serieId = randomUUID()
    const first = await createBooking({ serieId })
    const second = await createBooking({
      serieId,
      debut: new Date('2027-01-25T10:00:00.000Z'),
      fin: new Date('2027-01-25T11:00:00.000Z'),
    })

    const approved = await approve(first.id, adminId)

    expect(approved.statut).toBe('APPROUVEE')
    const occurrences = await db.select().from(bookings).where(eq(bookings.serieId, serieId))
    expect(occurrences).toHaveLength(2)
    expect(occurrences.every((occurrence) => (
      occurrence.statut === 'APPROUVEE' && occurrence.decidedBy === adminId && occurrence.decidedAt
    ))).toBe(true)
    for (const occurrence of occurrences) {
      expect(await db.select({ type: emailJobs.type }).from(emailJobs).where(eq(emailJobs.bookingId, occurrence.id)))
        .toEqual(expect.arrayContaining([{ type: 'confirmation' }, { type: 'reminder' }]))
    }
    await expect(approve(second.id, adminId)).rejects.toBeInstanceOf(RequestAlreadyProcessedError)
  })

  it('rejects all actionable occurrences of a series atomically', async () => {
    const serieId = randomUUID()
    const first = await createBooking({ serieId })
    await createBooking({
      serieId,
      debut: new Date('2027-01-25T10:00:00.000Z'),
      fin: new Date('2027-01-25T11:00:00.000Z'),
    })

    await reject(first.id, adminId, 'Série non retenue')

    const occurrences = await db.select().from(bookings).where(eq(bookings.serieId, serieId))
    expect(occurrences).toHaveLength(2)
    expect(occurrences.every((occurrence) => (
      occurrence.statut === 'REFUSEE'
      && occurrence.motifRefus === 'Série non retenue'
      && occurrence.decidedBy === adminId
      && occurrence.decidedAt
    ))).toBe(true)
  })

  it('rolls back every occurrence if one series occurrence conflicts', async () => {
    const serieId = randomUUID()
    const first = await createBooking({ serieId })
    await createBooking({
      serieId,
      debut: new Date('2027-01-25T10:00:00.000Z'),
      fin: new Date('2027-01-25T11:00:00.000Z'),
    })
    await createBooking({
      statut: 'APPROUVEE',
      debut: new Date('2027-01-25T10:30:00.000Z'),
      fin: new Date('2027-01-25T11:30:00.000Z'),
    })

    await expect(approve(first.id, adminId)).rejects.toBeInstanceOf(BookingConflictError)

    const occurrences = await db.select().from(bookings).where(eq(bookings.serieId, serieId))
    expect(occurrences.map((occurrence) => occurrence.statut)).toEqual(['EN_ATTENTE', 'EN_ATTENTE'])
    expect(occurrences.every((occurrence) => occurrence.decidedAt === null)).toBe(true)
  })

  it('allows only one of two simultaneous overlapping approvals', async () => {
    const first = await createBooking()
    const second = await createBooking({
      debut: new Date('2027-01-18T10:30:00.000Z'),
      fin: new Date('2027-01-18T11:30:00.000Z'),
    })

    const events: RequestApprovedEvent[] = []
    const onApproved = (event: RequestApprovedEvent) => events.push(event)
    requestEvents.on(REQUEST_APPROVED_EVENT, onApproved)

    try {
      const results = await Promise.allSettled([
        approve(first.id, adminId),
        approve(second.id, adminId),
      ])

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
      const failed = results.find((result) => result.status === 'rejected')
      expect(failed).toMatchObject({
        status: 'rejected',
        reason: expect.any(BookingConflictError),
      })
      expect(events).toHaveLength(1)
      const [firstResult, secondResult] = await Promise.all([
        db.select().from(bookings).where(eq(bookings.id, first.id)),
        db.select().from(bookings).where(eq(bookings.id, second.id)),
      ])
      expect([firstResult[0]?.statut, secondResult[0]?.statut].filter((status) => status === 'APPROUVEE'))
        .toHaveLength(1)
      const queuedJobs = await db.select().from(emailJobs)
        .where(inArray(emailJobs.bookingId, [first.id, second.id]))
      expect(queuedJobs).toHaveLength(2)
    } finally {
      requestEvents.off(REQUEST_APPROVED_EVENT, onApproved)
    }
  })

  it('allows only one of two simultaneous decisions on the same request', async () => {
    const request = await createBooking()

    const events: RequestApprovedEvent[] = []
    const onApproved = (event: RequestApprovedEvent) => events.push(event)
    requestEvents.on(REQUEST_APPROVED_EVENT, onApproved)

    try {
      const results = await Promise.allSettled([
        approve(request.id, adminId),
        approve(request.id, adminId),
      ])

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
      const failed = results.find((result) => result.status === 'rejected')
      expect(failed).toMatchObject({
        status: 'rejected',
        reason: expect.any(RequestAlreadyProcessedError),
      })
      expect(events).toHaveLength(1)
      expect(await db.select().from(bookings).where(eq(bookings.id, request.id))).toMatchObject([
        { statut: 'APPROUVEE', decidedBy: adminId, decidedAt: expect.any(Date) },
      ])
    } finally {
      requestEvents.off(REQUEST_APPROVED_EVENT, onApproved)
    }
  })

  it('requires an active administrator for either decision', async () => {
    const request = await createBooking()

    await expect(approve(request.id, requesterId)).rejects.toBeInstanceOf(RequestAdministratorRequiredError)
    await expect(reject(request.id, requesterId, 'Motif')).rejects.toBeInstanceOf(RequestAdministratorRequiredError)
    await expect(approve(request.id, staffId)).rejects.toBeInstanceOf(RequestAdministratorRequiredError)
    await expect(reject(request.id, staffId, 'Motif')).rejects.toBeInstanceOf(RequestAdministratorRequiredError)
    expect(await db.select().from(bookings).where(eq(bookings.id, request.id))).toMatchObject([
      { statut: 'EN_ATTENTE', decidedBy: null, decidedAt: null },
    ])
  })
})
