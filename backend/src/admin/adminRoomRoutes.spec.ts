import { randomUUID } from 'node:crypto'
import { eq, inArray } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db/index.js'
import { bookings, loginAttempts, roomClosures, rooms, users } from '../db/schema.js'
import app from '../index.js'
import { createTestIdentity } from './adminTestSupport.js'

describe('routes administrateur des salles', () => {
  let admin: Awaited<ReturnType<typeof createTestIdentity>>
  let member: Awaited<ReturnType<typeof createTestIdentity>>
  const roomIds: string[] = []
  const userIds: string[] = []
  const emails: string[] = []

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T19:00:00.000Z'))
    admin = await createTestIdentity('admin')
    member = await createTestIdentity('student')
    userIds.push(admin.id, member.id)
    emails.push(admin.email, member.email)
  })

  afterEach(async () => {
    try {
      if (roomIds.length) {
        await db.delete(bookings).where(inArray(bookings.roomId, roomIds))
        await db.delete(roomClosures).where(inArray(roomClosures.roomId, roomIds))
        await db.delete(rooms).where(inArray(rooms.id, roomIds))
      }
      if (emails.length) await db.delete(loginAttempts).where(inArray(loginAttempts.email, emails))
      if (userIds.length) await db.delete(users).where(inArray(users.id, userIds))
    } finally {
      roomIds.length = 0; userIds.length = 0; emails.length = 0
      vi.useRealTimers()
    }
  })

  function adminRequest(method: string, path: string, body?: unknown) {
    return app.request(path, {
      method,
      headers: { cookie: `smartcampus_session=${admin.sessionId}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }

  function memberRequest(method: string, path: string, body?: unknown) {
    return app.request(path, {
      method,
      headers: { cookie: `smartcampus_session=${member.sessionId}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }

  async function createRoom(input: Partial<{ name: string; building: string }> = {}) {
    const response = await adminRequest('POST', '/api/admin/rooms', {
      name: input.name ?? `SC-43 ${randomUUID()}`,
      building: input.building ?? `Bâtiment-${randomUUID()}`,
      capacity: 20,
      equipment: ['wifi'],
    })
    const room = await response.json() as { id: string }
    if (response.status === 201) roomIds.push(room.id)
    return { response, room }
  }

  it('creates rooms, enforces uniqueness within a building and exposes edits publicly', async () => {
    const building = `SC-43-${randomUUID()}`
    const { response, room } = await createRoom({ name: 'Salle Réussite', building })
    expect(response.status).toBe(201)

    const duplicate = await adminRequest('POST', '/api/admin/rooms', { name: 'Salle Réussite', building, capacity: 20 })
    expect(duplicate.status).toBe(409)
    expect(await duplicate.json()).toMatchObject({ message: 'Ce nom existe déjà dans ce bâtiment.' })

    const sameNameOtherBuilding = await createRoom({ name: 'Salle Réussite', building: `SC-43-${randomUUID()}` })
    expect(sameNameOtherBuilding.response.status).toBe(201)

    const edited = await adminRequest('PATCH', `/api/admin/rooms/${room.id}`, { capacity: 35 })
    expect(edited.status).toBe(200)
    const list = await memberRequest('GET', '/api/rooms')
    const listedRooms = await list.json() as Array<{ id: string; capacity: number }>
    expect(listedRooms.find((item) => item.id === room.id)?.capacity).toBe(35)
  })

  it('keeps past bookings consultable after disabling a room and makes it unavailable and unrequestable', async () => {
    const { room } = await createRoom()
    const [pastBooking] = await db.insert(bookings).values({
      userId: member.id,
      roomId: room.id,
      debut: new Date('2026-12-16T10:00:00.000Z'),
      fin: new Date('2026-12-16T11:00:00.000Z'),
      motif: 'Cours passé conservé',
      statut: 'APPROUVEE',
    }).returning({ id: bookings.id })

    const deactivated = await adminRequest('PATCH', `/api/admin/rooms/${room.id}/activation`, { active: false })
    expect(deactivated.status).toBe(200)
    const list = await memberRequest('GET', '/api/rooms')
    expect((await list.json() as Array<{ id: string }>).some((item) => item.id === room.id)).toBe(false)
    const availability = await memberRequest('GET', '/api/rooms/availability?date=2026-12-20&start=10:00&end=11:00')
    expect((await availability.json() as Array<{ id: string }>).some((item) => item.id === room.id)).toBe(false)

    const request = await memberRequest('POST', '/api/bookings', { roomId: room.id, date: '2026-12-20', start: '10:00', end: '11:00', motif: 'Demande test' })
    expect(request.status).toBe(404)
    const pastBookings = await memberRequest('GET', '/api/bookings/me')
    expect((await pastBookings.json() as { items: Array<{ id: string }> }).items.some((item) => item.id === pastBooking.id)).toBe(true)
    const stored = await db.select({ id: bookings.id }).from(bookings).where(eq(bookings.id, pastBooking.id))
    expect(stored).toHaveLength(1)
  })

  it('closes rooms during the selected dates and allows requests after the end date', async () => {
    const { room } = await createRoom()
    const reversed = await adminRequest('POST', `/api/admin/rooms/${room.id}/closures`, { debut: '2026-12-22', fin: '2026-12-20', motif: 'Dates inversées' })
    expect(reversed.status).toBe(400)

    const closure = await adminRequest('POST', `/api/admin/rooms/${room.id}/closures`, { debut: '2026-12-20', fin: '2026-12-20', motif: 'Entretien' })
    expect(closure.status).toBe(201)
    const closedAvailability = await memberRequest('GET', '/api/rooms/availability?date=2026-12-20&start=10:00&end=11:00')
    const closedRooms = await closedAvailability.json() as Array<{ id: string; status: string }>
    expect(closedRooms.find((item) => item.id === room.id)?.status).toBe('closed')
    const closedRequest = await memberRequest('POST', '/api/bookings', { roomId: room.id, date: '2026-12-20', start: '10:00', end: '11:00', motif: 'Demande pendant fermeture' })
    expect(closedRequest.status).toBe(409)

    const availableAfterEnd = await memberRequest('GET', '/api/rooms/availability?date=2026-12-21&start=10:00&end=11:00')
    const availableRooms = await availableAfterEnd.json() as Array<{ id: string; status: string }>
    expect(availableRooms.find((item) => item.id === room.id)?.status).toBe('free')
    const accepted = await memberRequest('POST', '/api/bookings', { roomId: room.id, date: '2026-12-21', start: '10:00', end: '11:00', motif: 'Demande après fermeture' })
    expect(accepted.status).toBe(201)
  })

  it('imports valid rooms, reports invalid row numbers, missing columns and oversized files', async () => {
    async function importFile(file: File) {
      const form = new FormData()
      form.set('fichier', file)
      return app.request('/api/admin/rooms/csv/import', { method: 'POST', headers: { cookie: `smartcampus_session=${admin.sessionId}` }, body: form })
    }
    const csv = new File([
      'nom,bâtiment,étage,capacité,équipements\r\nSalle CSV,SC-43 CSV,1,20,wifi\r\n,SC-43 CSV,1,0,wifi\r\n',
    ], 'rooms.csv', { type: 'text/csv' })
    const result = await importFile(csv)
    expect(result.status).toBe(200)
    expect(await result.json()).toMatchObject({ nombreCree: 1, lignesRejetees: [{ ligne: 3, raison: expect.stringContaining('Renseignez') }] })
    const imported = await db.select({ id: rooms.id }).from(rooms).where(eq(rooms.name, 'Salle CSV'))
    roomIds.push(...imported.map((item) => item.id))

    const missingColumns = await importFile(new File(['nom,email\r\nTest,test@campus.test'], 'missing.csv', { type: 'text/csv' }))
    expect(missingColumns.status).toBe(400)
    expect(await missingColumns.json()).toMatchObject({ message: expect.stringContaining('équipements') })
    const oversized = await importFile(new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'large.csv', { type: 'text/csv' }))
    expect(oversized.status).toBe(413)
  })
})
