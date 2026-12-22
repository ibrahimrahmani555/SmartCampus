import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/index.js'
import { bookings, rooms, users } from '../db/schema.js'
import * as adminRequestRepository from './adminRequestRepository.js'

describe('adminRequestRepository', () => {
  const building = `SC70-${randomUUID()}`
  let studentId: string
  let staffId: string
  let roomAId: string
  let roomBId: string

  beforeEach(async () => {
    const [student] = await db
      .insert(users)
      .values({
        displayName: 'Samira Étudiante',
        email: `${randomUUID()}@smartcampus.test`,
        passwordHash: 'test-hash',
      })
      .returning({ id: users.id })
    const [staff] = await db
      .insert(users)
      .values({
        displayName: 'Youssef Enseignant',
        email: `${randomUUID()}@smartcampus.test`,
        passwordHash: 'test-hash',
        role: 'staff',
      })
      .returning({ id: users.id })
    const [roomA] = await db
      .insert(rooms)
      .values({ name: 'Room A', building, capacity: 20, equipment: [] })
      .returning({ id: rooms.id })
    const [roomB] = await db
      .insert(rooms)
      .values({ name: 'Room B', building, capacity: 20, equipment: [] })
      .returning({ id: rooms.id })

    studentId = student.id
    staffId = staff.id
    roomAId = roomA.id
    roomBId = roomB.id
  })

  afterEach(async () => {
    await db.delete(bookings).where(eq(bookings.userId, studentId))
    await db.delete(bookings).where(eq(bookings.userId, staffId))
    await db.delete(rooms).where(eq(rooms.id, roomAId))
    await db.delete(rooms).where(eq(rooms.id, roomBId))
    await db.delete(users).where(eq(users.id, studentId))
    await db.delete(users).where(eq(users.id, staffId))
  })

  async function createBooking(
    userId: string,
    roomId: string,
    overrides: Partial<typeof bookings.$inferInsert> = {},
  ) {
    const [booking] = await db
      .insert(bookings)
      .values({
        userId,
        roomId,
        debut: new Date('2027-01-20T10:00:00.000Z'),
        fin: new Date('2027-01-20T11:00:00.000Z'),
        motif: 'Réunion de travail',
        ...overrides,
      })
      .returning()
    return booking
  }

  const query = { page: 1, pageSize: 10 }

  it('sorts by submission date and shows a series once with its occurrence count', async () => {
    const serieId = randomUUID()
    await createBooking(studentId, roomAId, { createdAt: new Date('2026-12-02T10:00:00.000Z') })
    const firstOccurrence = await createBooking(studentId, roomAId, {
      serieId,
      debut: new Date('2027-01-21T10:00:00.000Z'),
      fin: new Date('2027-01-21T11:00:00.000Z'),
      createdAt: new Date('2026-12-03T10:00:00.000Z'),
    })
    const secondOccurrence = await createBooking(studentId, roomAId, {
      serieId,
      debut: new Date('2027-01-28T10:00:00.000Z'),
      fin: new Date('2027-01-28T11:00:00.000Z'),
      createdAt: new Date('2026-12-03T10:00:00.000Z'),
    })
    await createBooking(staffId, roomBId, {
      createdAt: new Date('2026-12-04T10:00:00.000Z'),
    })

    const result = await adminRequestRepository.findPendingRequests({ ...query, roomId: roomAId })

    expect(result.items).toHaveLength(2)
    expect(result.items.map((item) => item.submittedAt)).toEqual([
      new Date('2026-12-02T10:00:00.000Z'),
      new Date('2026-12-03T10:00:00.000Z'),
    ])
    const series = result.items.find((item) => item.id === firstOccurrence.id || item.id === secondOccurrence.id)
    expect(series).toMatchObject({
      requesterName: 'Samira Étudiante',
      requesterRole: 'student',
      occurrenceCount: 2,
    })
    expect([firstOccurrence.id, secondOccurrence.id]).toContain(series?.id)
    expect(await adminRequestRepository.countPendingRequests()).toBeGreaterThanOrEqual(3)
  })

  it('combines room, date, and requester role filters', async () => {
    const match = await createBooking(studentId, roomAId, {
      debut: new Date('2027-01-20T10:00:00.000Z'),
      fin: new Date('2027-01-20T11:00:00.000Z'),
    })
    const sameRoomOtherDate = await createBooking(staffId, roomAId, {
      debut: new Date('2027-01-21T10:00:00.000Z'),
      fin: new Date('2027-01-21T11:00:00.000Z'),
    })
    const sameDateOtherRoom = await createBooking(studentId, roomBId, {
      debut: new Date('2027-01-20T12:00:00.000Z'),
      fin: new Date('2027-01-20T13:00:00.000Z'),
    })

    const byRoom = await adminRequestRepository.findPendingRequests({ ...query, roomId: roomAId })
    expect(byRoom.items.map((item) => item.id)).toEqual(
      expect.arrayContaining([match.id, sameRoomOtherDate.id]),
    )

    const byDate = await adminRequestRepository.findPendingRequests({ ...query, date: '2027-01-20' })
    expect(byDate.items.map((item) => item.id)).toEqual(
      expect.arrayContaining([match.id, sameDateOtherRoom.id]),
    )

    const byRole = await adminRequestRepository.findPendingRequests({ ...query, role: 'student' })
    expect(byRole.items.map((item) => item.id)).toEqual(
      expect.arrayContaining([match.id, sameDateOtherRoom.id]),
    )

    const result = await adminRequestRepository.findPendingRequests({
      ...query,
      roomId: roomAId,
      date: '2027-01-20',
      role: 'student',
    })

    expect(result.total).toBe(1)
    expect(result.items.map((item) => item.id)).toEqual([match.id])
  })

  it('includes pending SC-33 proposals and displays the proposed details', async () => {
    const request = await createBooking(studentId, roomAId, {
      statut: 'APPROUVEE',
      proposedRoomId: roomBId,
      proposedDebut: new Date('2027-01-22T13:00:00.000Z'),
      proposedFin: new Date('2027-01-22T14:00:00.000Z'),
      proposedMotif: 'Créneau modifié',
      updatedAt: new Date('2026-12-05T10:00:00.000Z'),
    })

    const result = await adminRequestRepository.findPendingRequests({ ...query, roomId: roomBId })

    expect(result.items).toHaveLength(1)
    expect(result.items[0]).toMatchObject({
      id: request.id,
      roomId: roomBId,
      roomName: 'Room B',
      debut: new Date('2027-01-22T13:00:00.000Z'),
      fin: new Date('2027-01-22T14:00:00.000Z'),
      motif: 'Créneau modifié',
      isModification: true,
      occurrenceCount: 1,
    })
  })

  it('marks overlapping requests as conflicts but excludes adjacent and different-room slots', async () => {
    const first = await createBooking(studentId, roomAId)
    const overlapping = await createBooking(staffId, roomAId, {
      debut: new Date('2027-01-20T10:30:00.000Z'),
      fin: new Date('2027-01-20T11:30:00.000Z'),
    })
    const adjacent = await createBooking(studentId, roomAId, {
      debut: new Date('2027-01-20T11:30:00.000Z'),
      fin: new Date('2027-01-20T12:30:00.000Z'),
    })
    const differentRoom = await createBooking(staffId, roomBId)
    const proposedModification = await createBooking(studentId, roomBId, {
      statut: 'APPROUVEE',
      proposedRoomId: roomAId,
      proposedDebut: new Date('2027-01-20T10:15:00.000Z'),
      proposedFin: new Date('2027-01-20T10:45:00.000Z'),
      proposedMotif: 'Créneau modifié',
    })

    const result = await adminRequestRepository.findPendingRequests(query)
    const conflictsForFirst = result.items.find((item) => item.id === first.id)?.conflicts ?? []

    expect(conflictsForFirst.map((conflict) => conflict.requestKey)).toEqual(
      expect.arrayContaining([overlapping.id, proposedModification.id]),
    )
    expect(conflictsForFirst).toHaveLength(2)
    expect(result.items.find((item) => item.id === adjacent.id)?.conflicts).toEqual([])
    expect(result.items.find((item) => item.id === differentRoom.id)?.conflicts).toEqual([])
    expect(conflictsForFirst.find((conflict) => conflict.requestKey === proposedModification.id))
      .toMatchObject({ isModification: true, roomName: 'Room A' })
  })

  it('uses the requester email when no display name is available', async () => {
    const request = await createBooking(studentId, roomAId)
    const [student] = await db.select({ email: users.email }).from(users).where(eq(users.id, studentId))
    await db.update(users).set({ displayName: null }).where(eq(users.id, studentId))

    const result = await adminRequestRepository.findPendingRequests({ ...query, roomId: roomAId })

    expect(result.items.find((item) => item.id === request.id)?.requesterName).toBe(student.email)
  })
})
