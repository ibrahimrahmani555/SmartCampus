import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findWithUser: vi.fn(),
  extend: vi.fn(),
  remove: vi.fn(),
  getRoom: vi.fn(),
  availability: vi.fn(),
  createPendingBooking: vi.fn(),
  createWeeklyBookingSeries: vi.fn(),
  updateBooking: vi.fn(),
  cancelBooking: vi.fn(),
  cancelBookingSeries: vi.fn(),
  findPageByUserId: vi.fn(),
  BookingConflictError: class BookingConflictError extends Error {},
  BookingRoomUnavailableError: class BookingRoomUnavailableError extends Error {},
  BookingCancellationNotFoundError: class BookingCancellationNotFoundError extends Error {},
  BookingCancellationNotAllowedError: class BookingCancellationNotAllowedError extends Error {},
  BookingAlreadyStartedError: class BookingAlreadyStartedError extends Error {},
  BookingEditNotFoundError: class BookingEditNotFoundError extends Error {},
  BookingEditNotAllowedError: class BookingEditNotAllowedError extends Error {},
  BookingEditAlreadyStartedError: class BookingEditAlreadyStartedError extends Error {},
  BookingSeriesConflictError: class BookingSeriesConflictError extends Error {
    conflicts: Array<{ debut: Date; fin: Date; reason: string }>
    constructor(conflicts: Array<{ debut: Date; fin: Date; reason: string }>) {
      super('Series conflict')
      this.conflicts = conflicts
    }
  },
  BookingSeriesNotFoundError: class BookingSeriesNotFoundError extends Error {},
  previewWeeklySeries: vi.fn(),
  selectWeeklyOccurrences: vi.fn(),
  WeeklySeriesInputError: class WeeklySeriesInputError extends Error {
    field: string
    code: string
    constructor(field: string, code: string, message: string) {
      super(message)
      this.field = field
      this.code = code
    }
  },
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
  BookingCancellationNotFoundError: mocks.BookingCancellationNotFoundError,
  BookingCancellationNotAllowedError: mocks.BookingCancellationNotAllowedError,
  BookingAlreadyStartedError: mocks.BookingAlreadyStartedError,
  BookingEditNotFoundError: mocks.BookingEditNotFoundError,
  BookingEditNotAllowedError: mocks.BookingEditNotAllowedError,
  BookingEditAlreadyStartedError: mocks.BookingEditAlreadyStartedError,
  createPendingBooking: mocks.createPendingBooking,
  updateBooking: mocks.updateBooking,
  createWeeklyBookingSeries: mocks.createWeeklyBookingSeries,
  BookingSeriesConflictError: mocks.BookingSeriesConflictError,
  BookingSeriesNotFoundError: mocks.BookingSeriesNotFoundError,
  cancelBooking: mocks.cancelBooking,
  cancelBookingSeries: mocks.cancelBookingSeries,
  findPageByUserId: mocks.findPageByUserId,
}))
vi.mock('./bookingSeriesService.js', () => ({
  previewWeeklySeries: mocks.previewWeeklySeries,
  selectWeeklyOccurrences: mocks.selectWeeklyOccurrences,
  WeeklySeriesInputError: mocks.WeeklySeriesInputError,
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

describe('PATCH /api/bookings/:id/cancel', () => {
  const bookingId = '00000000-0000-4000-8000-000000000301'

  beforeEach(() => {
    mocks.findWithUser.mockReset().mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: userId, email: 'student@campus.test', role: 'student', status: 'active' },
    })
    mocks.extend.mockReset().mockResolvedValue(undefined)
    mocks.remove.mockReset().mockResolvedValue(undefined)
    mocks.cancelBooking.mockReset().mockResolvedValue({ id: 'booking-1', statut: 'ANNULEE' })
  })

  function cancelRequest(id = bookingId, authenticated = true) {
    return app.request(`/api/bookings/${id}/cancel`, {
      method: 'PATCH',
      headers: authenticated ? { cookie: 'smartcampus_session=session-1' } : {},
    })
  }

  it('cancels a booking for the authenticated session user', async () => {
    const response = await cancelRequest()

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ id: 'booking-1', statut: 'ANNULEE' })
    expect(mocks.cancelBooking).toHaveBeenCalledWith(bookingId, userId)
  })

  it('requires an authenticated session', async () => {
    const response = await cancelRequest(bookingId, false)

    expect(response.status).toBe(401)
    expect(mocks.cancelBooking).not.toHaveBeenCalled()
  })

  it('returns not found when the booking is missing or belongs to another user', async () => {
    mocks.cancelBooking.mockRejectedValue(new mocks.BookingCancellationNotFoundError())

    const response = await cancelRequest()

    expect(response.status).toBe(404)
    expect((await response.json()).code).toBe('BOOKING_NOT_FOUND')
  })

  it('rejects bookings that have started or cannot be cancelled by status', async () => {
    mocks.cancelBooking.mockRejectedValue(new mocks.BookingCancellationNotAllowedError())

    const response = await cancelRequest()

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      code: 'BOOKING_NOT_CANCELLABLE',
      message: 'Cette réservation ne peut plus être annulée.',
    })
  })

  it('returns the exact message for a booking that has already started', async () => {
    mocks.cancelBooking.mockRejectedValue(new mocks.BookingAlreadyStartedError())

    const response = await cancelRequest()

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      code: 'BOOKING_ALREADY_STARTED',
      message: 'Cette réservation a déjà commencé et ne peut plus être annulée.',
    })
  })

  it('rejects malformed booking ids', async () => {
    const response = await cancelRequest('invalid-id')

    expect(response.status).toBe(404)
    expect(mocks.cancelBooking).not.toHaveBeenCalled()
  })
})

describe('PATCH /api/bookings/:id', () => {
  const bookingId = '00000000-0000-4000-8000-000000000301'

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T19:00:00.000Z'))
    mocks.findWithUser.mockReset().mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: userId, email: 'student@campus.test', role: 'student', status: 'active' },
    })
    mocks.extend.mockReset().mockResolvedValue(undefined)
    mocks.remove.mockReset().mockResolvedValue(undefined)
    mocks.getRoom.mockReset().mockResolvedValue({ id: roomId, openingHours: {}, maxDurationMinutes: 240 })
    mocks.availability.mockReset().mockResolvedValue([{ roomId, status: 'free' }])
    mocks.updateBooking.mockReset().mockResolvedValue({
      id: bookingId,
      statut: 'EN_ATTENTE',
      proposedDebut: null,
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function updateRequest(body: unknown, id = bookingId, authenticated = true) {
    return app.request(`/api/bookings/${id}`, {
      method: 'PATCH',
      headers: {
        ...(authenticated ? { cookie: 'smartcampus_session=session-1' } : {}),
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    })
  }

  it('updates pending booking fields using the session user', async () => {
    const body = validBody()
    const response = await updateRequest(body)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      id: bookingId,
      statut: 'EN_ATTENTE',
      modificationEnAttente: false,
    })
    expect(mocks.updateBooking).toHaveBeenCalledWith(
      bookingId,
      userId,
      expect.objectContaining({
        roomId,
        motif: 'Révision',
        debut: new Date(`${body.date}T10:00:00.000Z`),
        fin: new Date(`${body.date}T11:00:00.000Z`),
      }),
    )
  })

  it('reports an approved booking edit as a pending modification', async () => {
    mocks.updateBooking.mockResolvedValue({
      id: bookingId,
      statut: 'APPROUVEE',
      proposedDebut: new Date(),
    })

    const response = await updateRequest(validBody())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      id: bookingId,
      statut: 'APPROUVEE',
      modificationEnAttente: true,
    })
  })

  it('requires authentication and rejects client-supplied ownership', async () => {
    const unauthenticated = await updateRequest(validBody(), bookingId, false)
    expect(unauthenticated.status).toBe(401)
    expect(mocks.updateBooking).not.toHaveBeenCalled()

    const forged = await updateRequest({ ...validBody(), userId })
    expect(forged.status).toBe(400)
    expect(mocks.updateBooking).not.toHaveBeenCalled()
  })

  it('applies SC-30 field and period validations before updating', async () => {
    const invalid = await updateRequest({ ...validBody(), motif: ' ', start: '25:00' })
    expect(invalid.status).toBe(400)
    expect((await invalid.json()).fieldErrors).toMatchObject({
      motif: 'REQUIRED',
      start: 'INVALID_TIME',
    })

    const past = await updateRequest({ ...validBody(), date: '2000-01-01' })
    expect(past.status).toBe(422)

    const tooLong = await updateRequest({ ...validBody(), start: '10:00', end: '14:01' })
    expect(tooLong.status).toBe(422)
    expect(mocks.updateBooking).not.toHaveBeenCalled()
  })

  it('rejects closed rooms and reports conflicts', async () => {
    mocks.availability.mockResolvedValue([{ roomId, status: 'closed' }])
    const closed = await updateRequest(validBody())
    expect(closed.status).toBe(409)
    expect(mocks.updateBooking).not.toHaveBeenCalled()

    mocks.availability.mockResolvedValue([{ roomId, status: 'free' }])
    mocks.updateBooking.mockRejectedValue(new mocks.BookingConflictError())
    const conflict = await updateRequest(validBody())
    expect(conflict.status).toBe(409)
    expect((await conflict.json()).code).toBe('BOOKING_CONFLICT')
  })

  it('returns not found or conflict when the booking cannot be edited', async () => {
    mocks.updateBooking.mockRejectedValue(new mocks.BookingEditNotFoundError())
    expect((await updateRequest(validBody())).status).toBe(404)

    mocks.updateBooking.mockRejectedValue(new mocks.BookingEditAlreadyStartedError())
    expect((await updateRequest(validBody())).status).toBe(409)

    mocks.updateBooking.mockRejectedValue(new mocks.BookingEditNotAllowedError())
    expect((await updateRequest(validBody())).status).toBe(409)
  })
})

function validBody() {
  return { roomId, date: futureDate(), start: '10:00', end: '11:00', motif: 'Révision' }
}

function validSeriesBody() {
  const dateDebut = futureDate()
  const dayOfWeek = new Date(`${dateDebut}T00:00:00Z`).getUTCDay() || 7
  return {
    roomId,
    dayOfWeek,
    start: '10:00',
    end: '11:00',
    dateDebut,
    dateFin: dateDebut,
    motif: 'Cours hebdomadaire',
  }
}

function validSeriesCreateBody() {
  return {
    ...validSeriesBody(),
    selectedDebuts: ['2027-01-04T10:00:00.000Z'],
  }
}

describe('booking series routes', () => {
  beforeEach(() => {
    mocks.findWithUser.mockReset().mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: userId, email: 'staff@campus.test', role: 'staff', status: 'active' },
    })
    mocks.extend.mockReset().mockResolvedValue(undefined)
    mocks.remove.mockReset().mockResolvedValue(undefined)
    mocks.getRoom.mockReset().mockResolvedValue({ id: roomId, openingHours: {}, maxDurationMinutes: 240 })
    mocks.availability.mockReset().mockResolvedValue([{ roomId, status: 'free' }])
    mocks.createWeeklyBookingSeries.mockReset().mockResolvedValue([
      {
        id: 'booking-1',
        serieId: '00000000-0000-4000-8000-000000000399',
        debut: new Date('2027-01-04T10:00:00.000Z'),
        fin: new Date('2027-01-04T11:00:00.000Z'),
        statut: 'EN_ATTENTE',
      },
    ])
    mocks.cancelBookingSeries.mockReset().mockResolvedValue({ cancelledCount: 2, startedCount: 1 })
    mocks.selectWeeklyOccurrences.mockReset().mockReturnValue([
      {
        debut: new Date('2027-01-04T10:00:00.000Z'),
        fin: new Date('2027-01-04T11:00:00.000Z'),
      },
    ])
    mocks.previewWeeklySeries.mockReset().mockResolvedValue([
      {
        debut: new Date('2027-01-04T10:00:00.000Z'),
        fin: new Date('2027-01-04T11:00:00.000Z'),
        enConflit: false,
        raison: null,
      },
    ])
  })

  it('previews occurrences without inserting bookings', async () => {
    const response = await app.request('/api/bookings/series/preview', {
      method: 'POST',
      headers: { cookie: 'smartcampus_session=session-1', 'content-type': 'application/json' },
      body: JSON.stringify(validSeriesBody()),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      occurrences: [{ enConflit: false, raison: null }],
    })
    expect(mocks.previewWeeklySeries).toHaveBeenCalledOnce()
    expect(mocks.createWeeklyBookingSeries).not.toHaveBeenCalled()
  })

  it('previews a room closure as a conflict with its reason', async () => {
    mocks.previewWeeklySeries.mockResolvedValue([
      {
        debut: new Date('2027-01-04T10:00:00.000Z'),
        fin: new Date('2027-01-04T11:00:00.000Z'),
        enConflit: true,
        raison: 'ROOM_CLOSED',
      },
    ])
    const response = await app.request('/api/bookings/series/preview', {
      method: 'POST',
      headers: { cookie: 'smartcampus_session=session-1', 'content-type': 'application/json' },
      body: JSON.stringify(validSeriesBody()),
    })

    expect(await response.json()).toMatchObject({
      occurrences: [{ enConflit: true, raison: 'ROOM_CLOSED' }],
    })
  })

  it('requires a session for series preview and creation', async () => {
    mocks.findWithUser.mockResolvedValue(undefined)
    const body = JSON.stringify(validSeriesCreateBody())

    const preview = await app.request('/api/bookings/series/preview', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })
    const create = await app.request('/api/bookings/series', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    })

    expect(preview.status).toBe(401)
    expect(create.status).toBe(401)
    expect(mocks.createWeeklyBookingSeries).not.toHaveBeenCalled()
  })

  it.each(['student', 'admin'] as const)('returns 403 for the %s role on staff series endpoints', async (role) => {
    mocks.findWithUser.mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: userId, email: `${role}@campus.test`, role, status: 'active' },
    })
    const body = JSON.stringify(validSeriesCreateBody())

    const preview = await app.request('/api/bookings/series/preview', {
      method: 'POST',
      headers: { cookie: 'smartcampus_session=session-1', 'content-type': 'application/json' },
      body: JSON.stringify(validSeriesBody()),
    })
    const create = await app.request('/api/bookings/series', {
      method: 'POST',
      headers: { cookie: 'smartcampus_session=session-1', 'content-type': 'application/json' },
      body,
    })

    expect(preview.status).toBe(403)
    expect(create.status).toBe(403)
    expect(mocks.createWeeklyBookingSeries).not.toHaveBeenCalled()
  })

  it('creates pending occurrences for the session user with their shared serie id', async () => {
    const response = await app.request('/api/bookings/series', {
      method: 'POST',
      headers: { cookie: 'smartcampus_session=session-1', 'content-type': 'application/json' },
      body: JSON.stringify(validSeriesCreateBody()),
    })

    expect(response.status).toBe(201)
    expect(await response.json()).toMatchObject({
      serieId: '00000000-0000-4000-8000-000000000399',
      items: [{ statut: 'EN_ATTENTE', serieId: '00000000-0000-4000-8000-000000000399' }],
    })
    expect(mocks.createWeeklyBookingSeries).toHaveBeenCalledWith([
      expect.objectContaining({ userId, roomId, motif: 'Cours hebdomadaire' }),
    ])
    expect(mocks.selectWeeklyOccurrences).toHaveBeenCalledWith(
      expect.objectContaining({ motif: 'Cours hebdomadaire' }),
      ['2027-01-04T10:00:00.000Z'],
    )
  })

  it('rejects invalid series data and maps preview range errors', async () => {
    const invalid = await app.request('/api/bookings/series/preview', {
      method: 'POST',
      headers: { cookie: 'smartcampus_session=session-1', 'content-type': 'application/json' },
      body: JSON.stringify({ ...validSeriesBody(), dayOfWeek: 8 }),
    })
    expect(invalid.status).toBe(400)

    mocks.previewWeeklySeries.mockRejectedValue(
      new mocks.WeeklySeriesInputError('dateFin', 'SERIES_TOO_LONG', 'La série ne peut pas dépasser six mois.'),
    )
    const tooLong = await app.request('/api/bookings/series/preview', {
      method: 'POST',
      headers: { cookie: 'smartcampus_session=session-1', 'content-type': 'application/json' },
      body: JSON.stringify(validSeriesBody()),
    })
    expect(tooLong.status).toBe(422)
    expect((await tooLong.json()).fieldErrors.dateFin).toBe('SERIES_TOO_LONG')
  })

  it('rejects an empty selection', async () => {
    mocks.selectWeeklyOccurrences.mockImplementation(() => {
      throw new mocks.WeeklySeriesInputError(
        'selectedDebuts',
        'NO_VALID_OCCURRENCES',
        'Sélectionnez au moins une occurrence valide.',
      )
    })
    const response = await app.request('/api/bookings/series', {
      method: 'POST',
      headers: { cookie: 'smartcampus_session=session-1', 'content-type': 'application/json' },
      body: JSON.stringify({ ...validSeriesCreateBody(), selectedDebuts: [] }),
    })

    expect(response.status).toBe(422)
    expect(mocks.createWeeklyBookingSeries).not.toHaveBeenCalled()
  })

  it('returns conflict details and creates no partial series', async () => {
    mocks.createWeeklyBookingSeries.mockRejectedValue(new mocks.BookingSeriesConflictError([
      {
        debut: new Date('2027-01-11T10:00:00.000Z'),
        fin: new Date('2027-01-11T11:00:00.000Z'),
        reason: 'BOOKING_CONFLICT',
      },
    ]))

    const response = await app.request('/api/bookings/series', {
      method: 'POST',
      headers: { cookie: 'smartcampus_session=session-1', 'content-type': 'application/json' },
      body: JSON.stringify(validSeriesCreateBody()),
    })

    expect(response.status).toBe(409)
    expect((await response.json()).occurrences).toMatchObject([
      { enConflit: true, raison: 'BOOKING_CONFLICT' },
    ])
    expect(mocks.createWeeklyBookingSeries).toHaveBeenCalledOnce()
  })

  it('cancels the owned series and reports started occurrences left untouched', async () => {
    const serieId = '00000000-0000-4000-8000-000000000399'
    const response = await app.request(`/api/bookings/series/${serieId}/cancel`, {
      method: 'PATCH',
      headers: { cookie: 'smartcampus_session=session-1' },
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ serieId, cancelledCount: 2, startedCount: 1 })
    expect(mocks.cancelBookingSeries).toHaveBeenCalledWith(serieId, userId)
  })

  it('restricts series cancellation to staff and the series author', async () => {
    const serieId = '00000000-0000-4000-8000-000000000399'
    mocks.findWithUser.mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: userId, email: 'student@campus.test', role: 'student', status: 'active' },
    })
    const forbidden = await app.request(`/api/bookings/series/${serieId}/cancel`, {
      method: 'PATCH',
      headers: { cookie: 'smartcampus_session=session-1' },
    })
    expect(forbidden.status).toBe(403)
    expect(mocks.cancelBookingSeries).not.toHaveBeenCalled()

    mocks.findWithUser.mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: userId, email: 'staff@campus.test', role: 'staff', status: 'active' },
    })
    mocks.cancelBookingSeries.mockRejectedValue(new mocks.BookingSeriesNotFoundError())
    const notFound = await app.request(`/api/bookings/series/${serieId}/cancel`, {
      method: 'PATCH',
      headers: { cookie: 'smartcampus_session=session-1' },
    })
    expect(notFound.status).toBe(404)
  })
})

describe('POST /api/bookings', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-17T19:00:00.000Z'))
    mocks.findWithUser.mockReset().mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: userId, email: 'student@campus.test', role: 'student', status: 'active' },
    })
    mocks.extend.mockReset().mockResolvedValue(undefined)
    mocks.remove.mockReset().mockResolvedValue(undefined)
    mocks.getRoom.mockReset().mockResolvedValue({ id: roomId, openingHours: {}, maxDurationMinutes: 240 })
    mocks.availability.mockReset().mockResolvedValue([{ roomId, status: 'free' }])
    mocks.createPendingBooking.mockReset().mockResolvedValue({ id: 'booking-1', statut: 'EN_ATTENTE' })
    mocks.updateBooking.mockReset()
    mocks.cancelBooking.mockReset().mockResolvedValue({ id: 'booking-1', statut: 'ANNULEE' })
    mocks.findPageByUserId.mockReset().mockResolvedValue({ items: [], total: 0 })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns only the current session user bookings with pagination', async () => {
    mocks.findPageByUserId.mockResolvedValue({
      items: [{ id: 'booking-a', roomName: 'Salle Atlas', statut: 'EN_ATTENTE' }],
      total: 1,
    })
    const response = await app.request(`/api/bookings/me?page=1&pageSize=10&userId=${roomId}`, {
      headers: { cookie: 'smartcampus_session=session-1' },
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      items: [{ id: 'booking-a' }],
      pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    })
    expect(mocks.findPageByUserId).toHaveBeenCalledWith(userId, 1, 10)
  })

  it('does not expose bookings without a session, even on a direct API request', async () => {
    mocks.findWithUser.mockResolvedValue(undefined)
    const response = await app.request('/api/bookings/me?page=1&pageSize=10')

    expect(response.status).toBe(401)
    expect(mocks.findPageByUserId).not.toHaveBeenCalled()
  })

  it('uses default pagination and rejects page sizes over 50', async () => {
    const defaultResponse = await app.request('/api/bookings/me', {
      headers: { cookie: 'smartcampus_session=session-1' },
    })
    expect(defaultResponse.status).toBe(200)
    expect(mocks.findPageByUserId).toHaveBeenCalledWith(userId, 1, 10)

    const invalidResponse = await app.request('/api/bookings/me?page=0&pageSize=51', {
      headers: { cookie: 'smartcampus_session=session-1' },
    })
    expect(invalidResponse.status).toBe(400)
    expect(mocks.findPageByUserId).toHaveBeenCalledOnce()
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

    const equal = await request({ ...validBody(), start: '10:00', end: '10:00' })
    expect(equal.status).toBe(422)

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
