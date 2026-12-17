import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findWithUser: vi.fn(),
  extend: vi.fn(),
  remove: vi.fn(),
  getRoom: vi.fn(),
  availability: vi.fn(),
  createPendingBooking: vi.fn(),
  BookingConflictError: class BookingConflictError extends Error {},
  BookingRoomUnavailableError: class BookingRoomUnavailableError extends Error {},
}))

vi.mock('../auth/sessionRepository.js', () => ({
  findWithUser: mocks.findWithUser,
  extend: mocks.extend,
  remove: mocks.remove,
}))
vi.mock('../room/roomService.js', () => ({ getRoom: mocks.getRoom }))
vi.mock('../room/roomAvailabilityService.js', () => ({
  campusDateTimeToUtc: (date: string, time: string) => new Date(`${date}T${time}:00.000Z`),
  roomAvailabilityService: { availability: mocks.availability },
}))
vi.mock('./bookingRepository.js', () => ({
  BookingConflictError: mocks.BookingConflictError,
  BookingRoomUnavailableError: mocks.BookingRoomUnavailableError,
  createPendingBooking: mocks.createPendingBooking,
}))

import app from '../index.js'

const userId = '00000000-0000-4000-8000-000000000101'
const roomId = '00000000-0000-4000-8000-000000000201'

function futureDate() {
  const date = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000)
  return date.toISOString().slice(0, 10)
}

function request(body: unknown) {
  return app.request('/api/bookings', {
    method: 'POST',
    headers: {
      cookie: 'smartcampus_session=session-1',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

function validBody() {
  return { roomId, date: futureDate(), start: '10:00', end: '11:00', motif: 'Révision' }
}

describe('POST /api/bookings', () => {
  beforeEach(() => {
    mocks.findWithUser.mockReset().mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: userId, email: 'student@campus.test', role: 'student', status: 'active' },
    })
    mocks.extend.mockReset().mockResolvedValue(undefined)
    mocks.remove.mockReset().mockResolvedValue(undefined)
    mocks.getRoom.mockReset().mockResolvedValue({ id: roomId })
    mocks.availability.mockReset().mockResolvedValue([{ roomId, status: 'free' }])
    mocks.createPendingBooking.mockReset().mockResolvedValue({ id: 'booking-1', statut: 'EN_ATTENTE' })
  })

  it('creates a pending request using the session user', async () => {
    const body = validBody()
    const response = await request(body)
    const result = await response.json()

    expect(response.status).toBe(201)
    expect(result).toEqual({ id: 'booking-1', statut: 'EN_ATTENTE' })
    expect(mocks.createPendingBooking).toHaveBeenCalledWith(expect.objectContaining({
      userId,
      roomId,
      motif: 'Révision',
      debut: new Date(`${body.date}T10:00:00.000Z`),
      fin: new Date(`${body.date}T11:00:00.000Z`),
    }))
  })

  it('requires an authenticated session', async () => {
    mocks.findWithUser.mockResolvedValue(undefined)

    const response = await app.request('/api/bookings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validBody()),
    })

    expect(response.status).toBe(401)
    expect(mocks.createPendingBooking).not.toHaveBeenCalled()
  })

  it('rejects client-supplied user and status fields', async () => {
    const response = await request({ ...validBody(), userId: 'attacker', statut: 'APPROUVEE' })

    expect(response.status).toBe(400)
    expect(mocks.createPendingBooking).not.toHaveBeenCalled()
  })

  it('returns field errors for invalid data', async () => {
    const response = await request({ ...validBody(), motif: '   ', start: '25:00' })
    const result = await response.json()

    expect(response.status).toBe(400)
    expect(result.fieldErrors).toMatchObject({ motif: 'REQUIRED', start: 'INVALID_TIME' })
    expect(mocks.createPendingBooking).not.toHaveBeenCalled()
  })

  it('rejects past, reversed and overlong periods', async () => {
    const past = await request({ ...validBody(), date: '2000-01-01' })
    expect(past.status).toBe(422)

    const reversed = await request({ ...validBody(), start: '11:00', end: '10:00' })
    expect(reversed.status).toBe(422)

    const tooLong = await request({ ...validBody(), start: '10:00', end: '14:01' })
    expect(tooLong.status).toBe(422)
    expect(mocks.createPendingBooking).not.toHaveBeenCalled()
  })

  it('allows a request lasting exactly four hours', async () => {
    const response = await request({ ...validBody(), start: '10:00', end: '14:00' })

    expect(response.status).toBe(201)
    expect(mocks.createPendingBooking).toHaveBeenCalledOnce()
  })

  it('returns 404 for an unknown or inactive room', async () => {
    mocks.getRoom.mockResolvedValue(undefined)

    const response = await request(validBody())

    expect(response.status).toBe(404)
    expect(mocks.createPendingBooking).not.toHaveBeenCalled()
  })

  it('rejects a room marked closed by the availability service', async () => {
    mocks.availability.mockResolvedValue([{ roomId, status: 'closed' }])

    const response = await request(validBody())
    const result = await response.json()

    expect(response.status).toBe(409)
    expect(result.code).toBe('ROOM_CLOSED')
    expect(mocks.createPendingBooking).not.toHaveBeenCalled()
  })

  it('returns 409 when an approved booking overlaps', async () => {
    mocks.createPendingBooking.mockRejectedValue(new mocks.BookingConflictError())

    const response = await request(validBody())

    expect(response.status).toBe(409)
    expect((await response.json()).code).toBe('BOOKING_CONFLICT')
  })
})
