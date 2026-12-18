import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db/index.js'
import { bookings, roomClosures, rooms, users } from '../db/schema.js'
import * as bookingRepository from './bookingRepository.js'
import type { NewBooking } from './bookingRepository.js'

describe('bookingRepository', () => {
  const building = `SC34-${randomUUID()}`
  const periodStart = new Date('2026-12-18T10:00:00.000Z')
  const periodEnd = new Date('2026-12-18T12:00:00.000Z')
  let userId: string
  let otherUserId: string
  let roomId: string
  let otherRoomId: string

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T19:00:00.000Z'))
    const [user] = await db
      .insert(users)
      .values({ email: `${randomUUID()}@smartcampus.test`, passwordHash: 'test-hash' })
      .returning({ id: users.id })
    const [room] = await db
      .insert(rooms)
      .values({ name: 'Test room', building, capacity: 20, equipment: [] })
      .returning({ id: rooms.id })
    const [otherRoom] = await db
      .insert(rooms)
      .values({ name: 'Other test room', building, capacity: 20, equipment: [] })
      .returning({ id: rooms.id })
    const [otherUser] = await db
      .insert(users)
      .values({ email: `${randomUUID()}@smartcampus.test`, passwordHash: 'test-hash' })
      .returning({ id: users.id })

    userId = user.id
    otherUserId = otherUser.id
    roomId = room.id
    otherRoomId = otherRoom.id
  })

  afterEach(async () => {
    await db.delete(bookings).where(eq(bookings.userId, userId))
    await db.delete(bookings).where(eq(bookings.userId, otherUserId))
    await db.delete(roomClosures).where(eq(roomClosures.roomId, roomId))
    await db.delete(roomClosures).where(eq(roomClosures.roomId, otherRoomId))
    await db.delete(rooms).where(eq(rooms.id, otherRoomId))
    await db.delete(rooms).where(eq(rooms.id, roomId))
    await db.delete(users).where(eq(users.id, otherUserId))
    await db.delete(users).where(eq(users.id, userId))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  async function createBooking(overrides: Partial<NewBooking> = {}) {
    return bookingRepository.create({
      userId,
      roomId,
      debut: periodStart,
      fin: periodEnd,
      motif: 'Test booking',
      ...overrides,
    })
  }

  it('creates a pending booking and finds it by id and user', async () => {
    const created = await createBooking({ motif: 'Révision' })

    expect(created).toMatchObject({ userId, roomId, debut: periodStart, fin: periodEnd, statut: 'EN_ATTENTE' })
    expect(await bookingRepository.findById(created.id)).toMatchObject({ id: created.id })
    expect(await bookingRepository.findByUserId(userId)).toEqual([expect.objectContaining({ id: created.id })])
  })

  it('paginates only the selected user bookings in descending date order', async () => {
    const oldest = await createBooking({
      debut: new Date('2026-12-18T10:00:00.000Z'),
      fin: new Date('2026-12-18T11:00:00.000Z'),
    })
    const newest = await createBooking({
      debut: new Date('2026-12-20T10:00:00.000Z'),
      fin: new Date('2026-12-20T11:00:00.000Z'),
    })
    const middle = await createBooking({
      debut: new Date('2026-12-19T10:00:00.000Z'),
      fin: new Date('2026-12-19T11:00:00.000Z'),
    })
    const otherUserBooking = await bookingRepository.create({
      userId: otherUserId,
      roomId,
      debut: new Date('2026-12-21T10:00:00.000Z'),
      fin: new Date('2026-12-21T11:00:00.000Z'),
      motif: 'Réservation privée',
    })

    const firstPage = await bookingRepository.findPageByUserId(userId, 1, 2)
    const secondPage = await bookingRepository.findPageByUserId(userId, 2, 2)

    expect(firstPage.total).toBe(3)
    expect(firstPage.items.map((booking) => booking.id)).toEqual([newest.id, middle.id])
    expect(secondPage.items.map((booking) => booking.id)).toEqual([oldest.id])
    expect([...firstPage.items, ...secondPage.items].some((booking) => booking.id === otherUserBooking.id)).toBe(false)
  })

  it.each([
    { debut: '11:00', fin: '13:00', expected: true },
    { debut: '09:00', fin: '11:00', expected: true },
    { debut: '10:30', fin: '11:30', expected: true },
    { debut: '09:00', fin: '13:00', expected: true },
    { debut: '12:00', fin: '14:00', expected: false },
    { debut: '08:00', fin: '10:00', expected: false },
  ])('detects overlap from $debut to $fin', async ({ debut, fin, expected }) => {
    await createBooking({ statut: 'APPROUVEE' })

    const asDate = (time: string) => new Date(`2026-12-18T${time}:00.000Z`)
    expect(await bookingRepository.hasConflict(roomId, asDate(debut), asDate(fin))).toBe(expected)
  })

  it('ignores approved bookings in another room', async () => {
    await createBooking({ statut: 'APPROUVEE' })

    expect(await bookingRepository.hasConflict(otherRoomId, periodStart, periodEnd)).toBe(false)
  })

  it.each(['EN_ATTENTE', 'ANNULEE'] as const)('ignores bookings with status %s', async (statut) => {
    await createBooking({ statut })

    expect(await bookingRepository.hasConflict(roomId, periodStart, periodEnd)).toBe(false)
  })

  it('excludes the booking id supplied for modification', async () => {
    const approved = await createBooking({ statut: 'APPROUVEE' })

    expect(await bookingRepository.hasConflict(roomId, periodStart, periodEnd)).toBe(true)
    expect(await bookingRepository.hasConflict(roomId, periodStart, periodEnd, approved.id)).toBe(false)
  })

  it('still finds another conflict when excluding a different booking', async () => {
    const excluded = await createBooking({ statut: 'APPROUVEE' })
    await createBooking({ statut: 'APPROUVEE' })

    expect(await bookingRepository.hasConflict(roomId, periodStart, periodEnd, excluded.id)).toBe(true)
  })

  it('finds bookings overlapping a room period, excluding touching boundaries', async () => {
    const overlapping = await createBooking({ motif: 'Révision' })
    await createBooking({
      debut: new Date('2026-12-18T12:00:00.000Z'),
      fin: new Date('2026-12-18T13:00:00.000Z'),
      motif: 'Cours',
    })

    const found = await bookingRepository.findByRoomAndPeriod(
      roomId,
      new Date('2026-12-18T10:30:00.000Z'),
      new Date('2026-12-18T12:00:00.000Z'),
    )

    expect(found.map((booking) => booking.id)).toEqual([overlapping.id])
  })

  it('rejects bookings whose end is not after their start', async () => {
    await expect(
      createBooking({
        debut: new Date('2026-12-18T11:00:00.000Z'),
        fin: new Date('2026-12-18T11:00:00.000Z'),
        motif: 'Période invalide',
      }),
    ).rejects.toThrow()
  })

  it('creates overlapping requests as pending when there is no approved booking', async () => {
    const first = await bookingRepository.createPendingBooking({
      userId,
      roomId,
      debut: periodStart,
      fin: periodEnd,
      motif: 'Première demande',
    })
    const second = await bookingRepository.createPendingBooking({
      userId,
      roomId,
      debut: new Date('2026-12-18T10:30:00.000Z'),
      fin: new Date('2026-12-18T11:30:00.000Z'),
      motif: 'Deuxième demande',
    })

    expect(first.statut).toBe('EN_ATTENTE')
    expect(second.statut).toBe('EN_ATTENTE')
  })

  it('rejects a pending request when an approved booking overlaps', async () => {
    await createBooking({ statut: 'APPROUVEE' })

    await expect(
      bookingRepository.createPendingBooking({
        userId,
        roomId,
        debut: new Date('2026-12-18T10:30:00.000Z'),
        fin: new Date('2026-12-18T11:30:00.000Z'),
        motif: 'Nouvelle demande',
      }),
    ).rejects.toBeInstanceOf(bookingRepository.BookingConflictError)
  })

  it('creates a weekly series atomically with a shared series id', async () => {
    const firstStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const firstEnd = new Date(firstStart.getTime() + 60 * 60 * 1000)
    const secondStart = new Date(firstStart.getTime() + 7 * 24 * 60 * 60 * 1000)
    const secondEnd = new Date(secondStart.getTime() + 60 * 60 * 1000)

    const created = await bookingRepository.createWeeklyBookingSeries([
      { userId, roomId, debut: firstStart, fin: firstEnd, motif: 'Hebdomadaire' },
      { userId, roomId, debut: secondStart, fin: secondEnd, motif: 'Hebdomadaire' },
    ])

    expect(created).toHaveLength(2)
    expect(created.every((booking) => booking.statut === 'EN_ATTENTE')).toBe(true)
    expect(created[0].serieId).toBeTruthy()
    expect(created[0].serieId).toBe(created[1].serieId)
  })

  it('does not create any series occurrence when a middle booking conflicts', async () => {
    const firstStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const secondStart = new Date(firstStart.getTime() + 7 * 24 * 60 * 60 * 1000)
    const thirdStart = new Date(firstStart.getTime() + 14 * 24 * 60 * 60 * 1000)
    await bookingRepository.create({
      userId: otherUserId,
      roomId,
      debut: secondStart,
      fin: new Date(secondStart.getTime() + 60 * 60 * 1000),
      motif: 'Conflit au milieu',
      statut: 'APPROUVEE',
    })

    await expect(bookingRepository.createWeeklyBookingSeries([
      { userId, roomId, debut: firstStart, fin: new Date(firstStart.getTime() + 60 * 60 * 1000), motif: 'Hebdomadaire' },
      { userId, roomId, debut: secondStart, fin: new Date(secondStart.getTime() + 60 * 60 * 1000), motif: 'Hebdomadaire' },
      { userId, roomId, debut: thirdStart, fin: new Date(thirdStart.getTime() + 60 * 60 * 1000), motif: 'Hebdomadaire' },
    ])).rejects.toMatchObject({
      conflicts: [{ reason: 'BOOKING_CONFLICT' }],
    })

    expect(await bookingRepository.findByUserId(userId)).toEqual([])
  })

  it('does not create any occurrence when a series overlaps a room closure', async () => {
    const firstStart = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const secondStart = new Date(firstStart.getTime() + 7 * 24 * 60 * 60 * 1000)
    await db.insert(roomClosures).values({
      roomId,
      debut: secondStart,
      fin: new Date(secondStart.getTime() + 60 * 60 * 1000),
      motif: 'Fermeture de test',
    })

    await expect(bookingRepository.createWeeklyBookingSeries([
      { userId, roomId, debut: firstStart, fin: new Date(firstStart.getTime() + 60 * 60 * 1000), motif: 'Hebdomadaire' },
      { userId, roomId, debut: secondStart, fin: new Date(secondStart.getTime() + 60 * 60 * 1000), motif: 'Hebdomadaire' },
    ])).rejects.toMatchObject({
      conflicts: [{ reason: 'ROOM_CLOSED' }],
    })

    expect(await bookingRepository.findByUserId(userId)).toEqual([])
  })

  it('cancels only future active occurrences and leaves started and terminal rows untouched', async () => {
    const serieId = randomUUID()
    const now = new Date()
    const started = await createBooking({
      serieId,
      statut: 'APPROUVEE',
      debut: new Date(now.getTime() - 60 * 60 * 1000),
      fin: new Date(now.getTime() + 60 * 60 * 1000),
    })
    const futurePending = await createBooking({
      serieId,
      statut: 'EN_ATTENTE',
      debut: new Date(now.getTime() + 60 * 60 * 1000),
      fin: new Date(now.getTime() + 2 * 60 * 60 * 1000),
    })
    const futureApproved = await createBooking({
      serieId,
      statut: 'APPROUVEE',
      debut: new Date(now.getTime() + 3 * 60 * 60 * 1000),
      fin: new Date(now.getTime() + 4 * 60 * 60 * 1000),
    })
    const refused = await createBooking({
      serieId,
      statut: 'REFUSEE',
      debut: new Date(now.getTime() + 5 * 60 * 60 * 1000),
      fin: new Date(now.getTime() + 6 * 60 * 60 * 1000),
    })

    const result = await bookingRepository.cancelBookingSeries(serieId, userId, now)

    expect(result).toEqual({ cancelledCount: 2, startedCount: 1 })
    expect(await bookingRepository.findById(started.id)).toMatchObject({ statut: 'APPROUVEE' })
    expect(await bookingRepository.findById(futurePending.id)).toMatchObject({ statut: 'ANNULEE' })
    expect(await bookingRepository.findById(futureApproved.id)).toMatchObject({ statut: 'ANNULEE' })
    expect(await bookingRepository.findById(refused.id)).toMatchObject({ statut: 'REFUSEE' })
  })

  it('allows only one of two simultaneous overlapping approvals', async () => {
    const first = await createBooking()
    const second = await createBooking({
      debut: new Date('2026-12-18T10:30:00.000Z'),
      fin: new Date('2026-12-18T11:30:00.000Z'),
    })

    const results = await Promise.allSettled([
      bookingRepository.approveBooking(first.id),
      bookingRepository.approveBooking(second.id),
    ])
    const succeeded = results.filter((result) => result.status === 'fulfilled')
    const failed = results.filter((result) => result.status === 'rejected')

    expect(succeeded).toHaveLength(1)
    expect(failed).toHaveLength(1)
    if (failed[0].status === 'rejected') {
      expect(failed[0].reason).toBeInstanceOf(bookingRepository.BookingConflictError)
    }

    const userBookings = await bookingRepository.findByUserId(userId)
    expect(userBookings.filter((booking) => booking.statut === 'APPROUVEE')).toHaveLength(1)
    expect(userBookings.filter((booking) => booking.statut === 'EN_ATTENTE')).toHaveLength(1)
  })

  it.each(['EN_ATTENTE', 'APPROUVEE'] as const)('cancels a future %s booking without deleting it', async (statut) => {
    const debut = new Date(Date.now() + 60 * 60 * 1000)
    const fin = new Date(debut.getTime() + 60 * 60 * 1000)
    const booking = await createBooking({ statut, debut, fin })

    const cancelled = await bookingRepository.cancelBooking(booking.id, userId)

    expect(cancelled).toMatchObject({ id: booking.id, statut: 'ANNULEE' })
    expect(await bookingRepository.findById(booking.id)).toMatchObject({ statut: 'ANNULEE' })
  })

  it('cancels one series occurrence without changing its siblings', async () => {
    const serieId = randomUUID()
    const firstStart = new Date(Date.now() + 60 * 60 * 1000)
    const first = await createBooking({
      serieId,
      debut: firstStart,
      fin: new Date(firstStart.getTime() + 60 * 60 * 1000),
    })
    const siblingStart = new Date(firstStart.getTime() + 7 * 24 * 60 * 60 * 1000)
    const sibling = await createBooking({
      serieId,
      debut: siblingStart,
      fin: new Date(siblingStart.getTime() + 60 * 60 * 1000),
    })

    await bookingRepository.cancelBooking(first.id, userId)

    expect(await bookingRepository.findById(first.id)).toMatchObject({ statut: 'ANNULEE' })
    expect(await bookingRepository.findById(sibling.id)).toMatchObject({
      statut: 'EN_ATTENTE',
      serieId,
      debut: siblingStart,
    })
  })

  it('updates a pending booking directly and keeps it pending', async () => {
    const originalStart = new Date(Date.now() + 60 * 60 * 1000)
    const originalEnd = new Date(originalStart.getTime() + 60 * 60 * 1000)
    const booking = await createBooking({ debut: originalStart, fin: originalEnd })
    const proposedStart = new Date(Date.now() + 4 * 60 * 60 * 1000)
    const proposedEnd = new Date(proposedStart.getTime() + 90 * 60 * 1000)

    const updated = await bookingRepository.updateBooking(booking.id, userId, {
      roomId: otherRoomId,
      debut: proposedStart,
      fin: proposedEnd,
      motif: 'Atelier modifié',
    })

    expect(updated).toMatchObject({
      statut: 'EN_ATTENTE',
      roomId: otherRoomId,
      debut: proposedStart,
      fin: proposedEnd,
      motif: 'Atelier modifié',
      proposedRoomId: null,
    })
  })

  it('keeps an approved booking intact while storing a pending proposal', async () => {
    const originalStart = new Date(Date.now() + 60 * 60 * 1000)
    const originalEnd = new Date(originalStart.getTime() + 60 * 60 * 1000)
    const booking = await createBooking({
      statut: 'APPROUVEE',
      debut: originalStart,
      fin: originalEnd,
    })
    const proposedStart = new Date(Date.now() + 4 * 60 * 60 * 1000)
    const proposedEnd = new Date(proposedStart.getTime() + 60 * 60 * 1000)

    const updated = await bookingRepository.updateBooking(booking.id, userId, {
      roomId: otherRoomId,
      debut: proposedStart,
      fin: proposedEnd,
      motif: 'Nouveau motif',
    })

    expect(updated).toMatchObject({
      statut: 'APPROUVEE',
      roomId,
      debut: originalStart,
      fin: originalEnd,
      proposedRoomId: otherRoomId,
      proposedDebut: proposedStart,
      proposedFin: proposedEnd,
      proposedMotif: 'Nouveau motif',
    })
    expect(await bookingRepository.hasConflict(roomId, originalStart, originalEnd)).toBe(true)
    expect(await bookingRepository.hasConflict(otherRoomId, proposedStart, proposedEnd)).toBe(false)
  })

  it('excludes the approved booking itself when checking its proposed slot', async () => {
    const debut = new Date(Date.now() + 60 * 60 * 1000)
    const fin = new Date(debut.getTime() + 60 * 60 * 1000)
    const booking = await createBooking({ statut: 'APPROUVEE', debut, fin })

    const updated = await bookingRepository.updateBooking(booking.id, userId, {
      roomId,
      debut,
      fin,
      motif: 'Même créneau, nouveau motif',
    })

    expect(updated).toMatchObject({
      statut: 'APPROUVEE',
      proposedRoomId: roomId,
      proposedDebut: debut,
    })
  })

  it('rejects a proposed slot conflicting with another approved booking', async () => {
    const debut = new Date(Date.now() + 3 * 60 * 60 * 1000)
    const fin = new Date(debut.getTime() + 60 * 60 * 1000)
    const booking = await createBooking({
      roomId: otherRoomId,
      statut: 'APPROUVEE',
      debut: new Date(Date.now() + 60 * 60 * 1000),
      fin: new Date(Date.now() + 2 * 60 * 60 * 1000),
    })
    await bookingRepository.create({
      userId: otherUserId,
      roomId,
      debut,
      fin,
      motif: 'Réservation approuvée concurrente',
      statut: 'APPROUVEE',
    })

    await expect(bookingRepository.updateBooking(booking.id, userId, {
      roomId,
      debut,
      fin,
      motif: 'Créneau en conflit',
    })).rejects.toBeInstanceOf(bookingRepository.BookingConflictError)
  })

  it('cancels an approved booking and clears its pending proposal', async () => {
    const debut = new Date(Date.now() + 60 * 60 * 1000)
    const fin = new Date(debut.getTime() + 60 * 60 * 1000)
    const proposedDebut = new Date(Date.now() + 3 * 60 * 60 * 1000)
    const booking = await createBooking({
      statut: 'APPROUVEE',
      debut,
      fin,
      proposedRoomId: otherRoomId,
      proposedDebut,
      proposedFin: new Date(proposedDebut.getTime() + 60 * 60 * 1000),
      proposedMotif: 'Proposition abandonnée',
    })

    const cancelled = await bookingRepository.cancelBooking(booking.id, userId)

    expect(cancelled).toMatchObject({
      statut: 'ANNULEE',
      proposedRoomId: null,
      proposedDebut: null,
      proposedFin: null,
      proposedMotif: null,
    })
  })

  it('does not allow a different user to cancel the booking', async () => {
    const booking = await createBooking({
      debut: new Date(Date.now() + 60 * 60 * 1000),
      fin: new Date(Date.now() + 2 * 60 * 60 * 1000),
    })

    await expect(bookingRepository.cancelBooking(booking.id, otherUserId))
      .rejects.toBeInstanceOf(bookingRepository.BookingCancellationNotFoundError)
    expect(await bookingRepository.findById(booking.id)).toMatchObject({ statut: 'EN_ATTENTE' })
  })

  it.each(['REFUSEE', 'ANNULEE'] as const)('does not allow cancelling a %s booking', async (statut) => {
    const booking = await createBooking({
      statut,
      debut: new Date(Date.now() + 60 * 60 * 1000),
      fin: new Date(Date.now() + 2 * 60 * 60 * 1000),
    })

    await expect(bookingRepository.cancelBooking(booking.id, userId))
      .rejects.toBeInstanceOf(bookingRepository.BookingCancellationNotAllowedError)
    expect(await bookingRepository.findById(booking.id)).toMatchObject({ statut })
  })

  it.each(['EN_ATTENTE', 'APPROUVEE'] as const)('does not allow cancelling a started %s booking', async (statut) => {
    const debut = new Date(Date.now() - 60 * 60 * 1000)
    const booking = await createBooking({
      statut,
      debut,
      fin: new Date(debut.getTime() + 2 * 60 * 60 * 1000),
    })

    await expect(bookingRepository.cancelBooking(booking.id, userId))
      .rejects.toBeInstanceOf(bookingRepository.BookingAlreadyStartedError)
    expect(await bookingRepository.findById(booking.id)).toMatchObject({ statut })
  })

  it.each([
    { name: 'one minute before the start', startOffset: 60_000, endOffset: 3_660_000, allowed: true },
    { name: 'at the exact start time', startOffset: 0, endOffset: 3_600_000, allowed: false },
    { name: 'during the booking', startOffset: -1_800_000, endOffset: 1_800_000, allowed: false },
    { name: 'after the booking ends', startOffset: -3_600_000, endOffset: -60_000, allowed: false },
  ])('cancellation boundary: $name', async ({ startOffset, endOffset, allowed }) => {
    const serverNow = new Date('2026-12-17T19:00:00.000Z')
    const booking = await createBooking({
      debut: new Date(serverNow.getTime() + startOffset),
      fin: new Date(serverNow.getTime() + endOffset),
    })

    if (allowed) {
      await expect(bookingRepository.cancelBooking(booking.id, userId)).resolves.toMatchObject({
        statut: 'ANNULEE',
      })
    } else {
      await expect(bookingRepository.cancelBooking(booking.id, userId))
        .rejects.toBeInstanceOf(bookingRepository.BookingAlreadyStartedError)
      expect(await bookingRepository.findById(booking.id)).toMatchObject({ statut: 'EN_ATTENTE' })
    }
  })

  it('removes a cancelled approved booking from room availability immediately', async () => {
    const debut = new Date(Date.now() + 60 * 60 * 1000)
    const fin = new Date(debut.getTime() + 60 * 60 * 1000)
    const booking = await createBooking({ statut: 'APPROUVEE', debut, fin })

    expect(await bookingRepository.findApprovedOverlapping([roomId], debut, fin)).toEqual([
      { roomId, from: debut, to: fin },
    ])

    await bookingRepository.cancelBooking(booking.id, userId)

    expect(await bookingRepository.findApprovedOverlapping([roomId], debut, fin)).toEqual([])
  })
})
