import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/index.js'
import { bookings, rooms, users } from '../db/schema.js'
import * as bookingRepository from './bookingRepository.js'

describe('bookingRepository', () => {
  const building = `SC34-${randomUUID()}`
  let userId: string
  let roomId: string

  beforeEach(async () => {
    const [user] = await db
      .insert(users)
      .values({ email: `${randomUUID()}@smartcampus.test`, passwordHash: 'test-hash' })
      .returning({ id: users.id })
    const [room] = await db
      .insert(rooms)
      .values({ name: 'Test room', building, capacity: 20, equipment: [] })
      .returning({ id: rooms.id })

    userId = user.id
    roomId = room.id
  })

  afterEach(async () => {
    await db.delete(bookings).where(eq(bookings.userId, userId))
    await db.delete(rooms).where(eq(rooms.id, roomId))
    await db.delete(users).where(eq(users.id, userId))
  })

  it('creates a pending booking and finds it by id and user', async () => {
    const debut = new Date('2026-12-18T10:00:00.000Z')
    const fin = new Date('2026-12-18T11:00:00.000Z')
    const created = await bookingRepository.create({ userId, roomId, debut, fin, motif: 'Révision' })

    expect(created).toMatchObject({ userId, roomId, debut, fin, statut: 'EN_ATTENTE' })
    expect(await bookingRepository.findById(created.id)).toMatchObject({ id: created.id })
    expect(await bookingRepository.findByUserId(userId)).toEqual([expect.objectContaining({ id: created.id })])
  })

  it('finds bookings overlapping a room period, excluding touching boundaries', async () => {
    const overlapping = await bookingRepository.create({
      userId,
      roomId,
      debut: new Date('2026-12-18T10:00:00.000Z'),
      fin: new Date('2026-12-18T11:00:00.000Z'),
      motif: 'Révision',
    })
    await bookingRepository.create({
      userId,
      roomId,
      debut: new Date('2026-12-18T11:00:00.000Z'),
      fin: new Date('2026-12-18T12:00:00.000Z'),
      motif: 'Cours',
    })

    const found = await bookingRepository.findByRoomAndPeriod(
      roomId,
      new Date('2026-12-18T10:30:00.000Z'),
      new Date('2026-12-18T11:00:00.000Z'),
    )

    expect(found.map((booking) => booking.id)).toEqual([overlapping.id])
  })

  it('rejects bookings whose end is not after their start', async () => {
    await expect(
      bookingRepository.create({
        userId,
        roomId,
        debut: new Date('2026-12-18T11:00:00.000Z'),
        fin: new Date('2026-12-18T11:00:00.000Z'),
        motif: 'Période invalide',
      }),
    ).rejects.toThrow()
  })
})
