import { afterEach, describe, expect, it, vi } from 'vitest'
import { getPendingRequestCount, getPendingRequests } from './adminRequests'

const pendingRequest = {
  id: 'request-1',
  requesterName: 'Samira',
  requesterRole: 'student' as const,
  roomId: 'room-1',
  roomName: 'Salle Atlas',
  building: 'Bâtiment A',
  debut: '2027-01-20T10:00:00.000Z',
  fin: '2027-01-20T11:00:00.000Z',
  motif: 'Révision',
  submittedAt: '2026-12-18T10:00:00.000Z',
  isModification: false,
  occurrenceCount: 1,
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('adminRequests service', () => {
  it('sends combined filters and validates the paginated response', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      items: [pendingRequest],
      pagination: { page: 2, pageSize: 10, total: 11, totalPages: 2 },
    })))
    vi.stubGlobal('fetch', fetchMock)

    const result = await getPendingRequests({
      roomId: 'room-1',
      date: '2027-01-20',
      role: 'student',
    }, 2)

    const firstCall = fetchMock.mock.calls[0]
    if (!firstCall) throw new Error('Pending requests fetch was not called.')
    const url = new URL(firstCall[0] as string, 'http://localhost')
    expect(url.pathname).toBe('/api/admin/requests')
    expect(url.searchParams.get('statut')).toBe('EN_ATTENTE')
    expect(url.searchParams.get('salle')).toBe('room-1')
    expect(url.searchParams.get('date')).toBe('2027-01-20')
    expect(url.searchParams.get('role')).toBe('student')
    expect(url.searchParams.get('page')).toBe('2')
    expect(result.items).toEqual([pendingRequest])
    expect(result.pagination.totalPages).toBe(2)
  })

  it('returns the pending request count', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ pendingCount: 4 }))))

    await expect(getPendingRequestCount()).resolves.toBe(4)
  })
})
