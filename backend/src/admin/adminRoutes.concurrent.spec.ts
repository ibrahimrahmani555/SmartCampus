import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { requestEvents, REQUEST_APPROVED_EVENT } from '../booking/requestEvents.js'
import { db } from '../db/index.js'
import { bookings, rooms, sessions, users } from '../db/schema.js'
import app from '../index.js'

describe('concurrent PATCH /api/admin/requests/:id/approve', () => {
  let adminId: string
  let requesterId: string
  let roomId: string
  let sessionId: string
  let bookingId: string

  beforeEach(async () => {
    const [admin] = await db.insert(users).values({
      displayName: 'SC-75 Admin',
      email: `${randomUUID()}@smartcampus.test`,
      passwordHash: 'test-hash',
      role: 'admin',
    }).returning({ id: users.id })
    const [requester] = await db.insert(users).values({
      displayName: 'SC-75 Requester',
      email: `${randomUUID()}@smartcampus.test`,
      passwordHash: 'test-hash',
    }).returning({ id: users.id })
    const [room] = await db.insert(rooms).values({
      name: 'SC-75 Room',
      building: `SC-75-${randomUUID()}`,
      capacity: 10,
      equipment: [],
    }).returning({ id: rooms.id })
    const [session] = await db.insert(sessions).values({
      userId: admin.id,
      roleAtLogin: 'admin',
      expiresAt: new Date(Date.now() + 60_000),
    }).returning({ id: sessions.id })
    const [booking] = await db.insert(bookings).values({
      userId: requester.id,
      roomId: room.id,
      debut: new Date('2027-01-20T10:00:00.000Z'),
      fin: new Date('2027-01-20T11:00:00.000Z'),
      motif: 'SC-75 simultaneous approval test',
    }).returning({ id: bookings.id })

    adminId = admin.id
    requesterId = requester.id
    roomId = room.id
    sessionId = session.id
    bookingId = booking.id
  })

  afterEach(async () => {
    if (bookingId) await db.delete(bookings).where(eq(bookings.id, bookingId))
    if (sessionId) await db.delete(sessions).where(eq(sessions.id, sessionId))
    if (roomId) await db.delete(rooms).where(eq(rooms.id, roomId))
    if (adminId) await db.delete(users).where(eq(users.id, adminId))
    if (requesterId) await db.delete(users).where(eq(users.id, requesterId))
  })

  it('approves once, rejects the second call with 409, and emits one event', async () => {
    let emittedEvents = 0
    const onApproved = () => {
      emittedEvents += 1
    }
    requestEvents.on(REQUEST_APPROVED_EVENT, onApproved)

    try {
      const responses = await Promise.all([
        app.request(`/api/admin/requests/${bookingId}/approve`, {
          method: 'PATCH',
          headers: { cookie: `smartcampus_session=${sessionId}` },
        }),
        app.request(`/api/admin/requests/${bookingId}/approve`, {
          method: 'PATCH',
          headers: { cookie: `smartcampus_session=${sessionId}` },
        }),
      ])
      const statuses = responses.map((response) => response.status).sort()
      const conflict = responses.find((response) => response.status === 409)

      expect(statuses).toEqual([200, 409])
      expect(conflict).toBeDefined()
      expect(await conflict!.json()).toMatchObject({
        code: 'REQUEST_ALREADY_PROCESSED',
        message: 'Cette demande a déjà été traitée.',
      })

      const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId))
      expect(booking).toMatchObject({ statut: 'APPROUVEE', decidedBy: adminId })
      expect(booking?.decidedAt).toBeInstanceOf(Date)
      expect(emittedEvents).toBe(1)
    } finally {
      requestEvents.off(REQUEST_APPROVED_EVENT, onApproved)
    }
  })
})
