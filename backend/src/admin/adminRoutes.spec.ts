import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  findWithUser: vi.fn(),
  extend: vi.fn(),
  remove: vi.fn(),
  findPendingRequests: vi.fn(),
  countPendingRequests: vi.fn(),
  findTreatedRequests: vi.fn(),
  approve: vi.fn(),
  reject: vi.fn(),
  RequestAdministratorRequiredError: class RequestAdministratorRequiredError extends Error {},
  RequestAlreadyProcessedError: class RequestAlreadyProcessedError extends Error {},
  RequestNotFoundError: class RequestNotFoundError extends Error {},
  RequestRejectionReasonRequiredError: class RequestRejectionReasonRequiredError extends Error {},
}))

vi.mock('../auth/sessionRepository.js', () => ({
  findWithUser: mocks.findWithUser,
  extend: mocks.extend,
  remove: mocks.remove,
}))
vi.mock('./adminRequestRepository.js', () => ({
  findPendingRequests: mocks.findPendingRequests,
  findTreatedRequests: mocks.findTreatedRequests,
  countPendingRequests: mocks.countPendingRequests,
}))
vi.mock('../booking/requestService.js', () => ({
  approve: mocks.approve,
  RequestAdministratorRequiredError: mocks.RequestAdministratorRequiredError,
  RequestAlreadyProcessedError: mocks.RequestAlreadyProcessedError,
  RequestNotFoundError: mocks.RequestNotFoundError,
  RequestRejectionReasonRequiredError: mocks.RequestRejectionReasonRequiredError,
  reject: mocks.reject,
}))

import app from '../index.js'

const roomId = '00000000-0000-4000-8000-000000000201'

function request(path: string, authenticated = true) {
  return app.request(path, {
    headers: authenticated ? { cookie: 'smartcampus_session=session-1' } : {},
  })
}

describe('GET /api/admin/requests', () => {
  beforeEach(() => {
    mocks.findWithUser.mockReset().mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: 'admin-id', email: 'admin@campus.test', role: 'admin', status: 'active' },
    })
    mocks.extend.mockReset().mockResolvedValue(undefined)
    mocks.remove.mockReset().mockResolvedValue(undefined)
    mocks.findPendingRequests.mockReset().mockResolvedValue({
      items: [{ id: 'request-1', requesterName: 'Samira', occurrenceCount: 1 }],
      total: 1,
    })
    mocks.countPendingRequests.mockReset().mockResolvedValue(1)
    mocks.findTreatedRequests.mockReset().mockResolvedValue({ items: [{ id: 'treated-1', statut: 'REFUSEE' }], total: 1 })
    mocks.approve.mockReset().mockResolvedValue({ id: roomId, statut: 'APPROUVEE' })
    mocks.reject.mockReset().mockResolvedValue({
      id: roomId,
      statut: 'REFUSEE',
      motifRefus: 'Salle indisponible',
    })
  })

  it('returns 401 when no user is authenticated', async () => {
    mocks.findWithUser.mockResolvedValue(undefined)

    const response = await request('/api/admin/requests', false)

    expect(response.status).toBe(401)
    expect(mocks.findPendingRequests).not.toHaveBeenCalled()
  })

  it('returns 403 to a student who calls the API directly', async () => {
    mocks.findWithUser.mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: 'student-id', email: 'student@campus.test', role: 'student', status: 'active' },
    })

    const response = await request('/api/admin/requests')

    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ message: 'Accès refusé.' })
    expect(mocks.findPendingRequests).not.toHaveBeenCalled()
  })

  it('returns pending requests with pagination and all combined filters', async () => {
    const response = await request(
      `/api/admin/requests?statut=EN_ATTENTE&salle=${roomId}&date=2027-01-20&role=student&page=2&pageSize=5`,
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      items: [{ id: 'request-1' }],
      pagination: { page: 2, pageSize: 5, total: 1, totalPages: 1 },
    })
    expect(mocks.findPendingRequests).toHaveBeenCalledWith({
      roomId,
      date: '2027-01-20',
      role: 'student',
      page: 2,
      pageSize: 5,
    })
  })

  it('protects treated requests and forwards combined filters with pagination', async () => {
    const response = await request(`/api/admin/requests/traitees?statut=REFUSEE&salle=${roomId}&date=2027-01-20&role=student&administrateur=Samira&page=2&pageSize=5`)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ items: [{ id: 'treated-1' }], pagination: { page: 2, pageSize: 5, total: 1 } })
    expect(mocks.findTreatedRequests).toHaveBeenCalledWith({ status: 'REFUSEE', roomId, date: '2027-01-20', role: 'student', administrator: 'Samira', page: 2, pageSize: 5 })

    mocks.findWithUser.mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: 'student-id', email: 'student@campus.test', role: 'student', status: 'active' },
    })
    const forbidden = await request('/api/admin/requests/traitees')
    expect(forbidden.status).toBe(403)
    expect(mocks.findTreatedRequests).toHaveBeenCalledOnce()

    mocks.findWithUser.mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: 'staff-id', email: 'staff@campus.test', role: 'staff', status: 'active' },
    })
    expect((await request('/api/admin/requests/traitees')).status).toBe(403)

    mocks.findWithUser.mockResolvedValue(undefined)
    const unauthenticated = await request('/api/admin/requests/traitees', false)
    expect(unauthenticated.status).toBe(401)
  })

  it('rejects invalid filters and pagination', async () => {
    const invalidStatus = await request('/api/admin/requests?statut=APPROUVEE')
    const invalidPage = await request('/api/admin/requests?page=0')

    expect(invalidStatus.status).toBe(400)
    expect(invalidPage.status).toBe(400)
    expect(mocks.findPendingRequests).not.toHaveBeenCalled()
  })

  it('returns the pending request count for the sidebar badge', async () => {
    const response = await request('/api/admin/requests/count')

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ pendingCount: 1 })
    expect(mocks.countPendingRequests).toHaveBeenCalledOnce()
  })

  it('approves a request using the authenticated administrator', async () => {
    const response = await app.request(`/api/admin/requests/${roomId}/approve`, {
      method: 'PATCH',
      headers: { cookie: 'smartcampus_session=session-1' },
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ id: roomId, statut: 'APPROUVEE' })
    expect(mocks.approve).toHaveBeenCalledWith(roomId, 'admin-id')
  })

  it('requires an authenticated administrator to approve requests', async () => {
    mocks.findWithUser.mockResolvedValue(undefined)
    const unauthenticated = await app.request(`/api/admin/requests/${roomId}/approve`, { method: 'PATCH' })
    expect(unauthenticated.status).toBe(401)
    expect(mocks.approve).not.toHaveBeenCalled()

    mocks.findWithUser.mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: 'student-id', email: 'student@campus.test', role: 'student', status: 'active' },
    })
    const forbidden = await app.request(`/api/admin/requests/${roomId}/approve`, {
      method: 'PATCH',
      headers: { cookie: 'smartcampus_session=session-1' },
    })
    expect(forbidden.status).toBe(403)
    expect(mocks.approve).not.toHaveBeenCalled()

    mocks.findWithUser.mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: 'staff-id', email: 'staff@campus.test', role: 'staff', status: 'active' },
    })
    const staffForbidden = await app.request(`/api/admin/requests/${roomId}/approve`, {
      method: 'PATCH',
      headers: { cookie: 'smartcampus_session=session-1' },
    })
    expect(staffForbidden.status).toBe(403)
    expect(mocks.approve).not.toHaveBeenCalled()
  })

  it('returns a clear conflict when the slot is already approved', async () => {
    const { BookingConflictError } = await import('../booking/bookingRepository.js')
    mocks.approve.mockRejectedValue(new BookingConflictError())

    const response = await app.request(`/api/admin/requests/${roomId}/approve`, {
      method: 'PATCH',
      headers: { cookie: 'smartcampus_session=session-1' },
    })

    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({
      code: 'BOOKING_CONFLICT',
      message: 'Ce créneau est déjà réservé par une réservation approuvée.',
    })
  })

  it('returns a conflict when the request was already handled', async () => {
    mocks.approve.mockRejectedValue(new mocks.RequestAlreadyProcessedError('Cette demande a déjà été traitée.'))

    const response = await app.request(`/api/admin/requests/${roomId}/approve`, {
      method: 'PATCH',
      headers: { cookie: 'smartcampus_session=session-1' },
    })

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      code: 'REQUEST_ALREADY_PROCESSED',
      message: 'Cette demande a déjà été traitée.',
    })
  })

  it('rejects a request using the authenticated administrator and trimmed reason', async () => {
    const response = await app.request(`/api/admin/requests/${roomId}/reject`, {
      method: 'PATCH',
      headers: {
        cookie: 'smartcampus_session=session-1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ motif: '  Salle indisponible  ' }),
    })

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ id: roomId, statut: 'REFUSEE' })
    expect(mocks.reject).toHaveBeenCalledWith(roomId, 'admin-id', 'Salle indisponible')
  })

  it.each([
    ['missing reason', {}],
    ['blank reason', { motif: '     ' }],
    ['reason shorter than five trimmed characters', { motif: ' ab  ' }],
  ])('returns 422 for a %s', async (_label, body) => {
    const response = await app.request(`/api/admin/requests/${roomId}/reject`, {
      method: 'PATCH',
      headers: {
        cookie: 'smartcampus_session=session-1',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    })

    expect(response.status).toBe(422)
    expect(await response.json()).toMatchObject({
      code: 'INVALID_REJECTION_REASON',
      message: 'Le motif du refus doit contenir au moins 5 caractères.',
    })
    expect(mocks.reject).not.toHaveBeenCalled()
  })

  it('returns 409 when the request was already treated', async () => {
    mocks.reject.mockRejectedValue(new mocks.RequestAlreadyProcessedError('Cette demande a déjà été traitée.'))
    const response = await app.request(`/api/admin/requests/${roomId}/reject`, {
      method: 'PATCH',
      headers: {
        cookie: 'smartcampus_session=session-1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ motif: 'Salle indisponible' }),
    })

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      code: 'REQUEST_ALREADY_PROCESSED',
      message: 'Cette demande a déjà été traitée.',
    })
  })

  it('requires an authenticated administrator to reject requests', async () => {
    mocks.findWithUser.mockResolvedValue(undefined)
    const unauthenticated = await app.request(`/api/admin/requests/${roomId}/reject`, { method: 'PATCH' })
    expect(unauthenticated.status).toBe(401)
    expect(mocks.reject).not.toHaveBeenCalled()

    mocks.findWithUser.mockResolvedValue({
      session: { id: 'session-1', expiresAt: new Date(Date.now() + 60_000) },
      user: { id: 'student-id', email: 'student@campus.test', role: 'student', status: 'active' },
    })
    const forbidden = await app.request(`/api/admin/requests/${roomId}/reject`, {
      method: 'PATCH',
      headers: {
        cookie: 'smartcampus_session=session-1',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ motif: 'Salle indisponible' }),
    })
    expect(forbidden.status).toBe(403)
    expect(mocks.reject).not.toHaveBeenCalled()
  })
})
