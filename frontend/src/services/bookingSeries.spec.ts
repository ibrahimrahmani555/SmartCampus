import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cancelWeeklySeries,
  createWeeklySeries,
  previewWeeklySeries,
  type WeeklySeriesRequest,
} from './bookingSeries'

const request: WeeklySeriesRequest = {
  roomId: 'room-1',
  dayOfWeek: 1,
  start: '09:00',
  end: '10:00',
  dateDebut: '2027-01-04',
  dateFin: '2027-02-01',
  motif: 'Cours',
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('booking series service', () => {
  it('previews weekly occurrences through the authenticated endpoint', async () => {
    const occurrences = [{
      debut: '2027-01-04T09:00:00.000Z',
      fin: '2027-01-04T10:00:00.000Z',
      enConflit: false,
      raison: null,
    }]
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ occurrences }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(previewWeeklySeries(request)).resolves.toEqual(occurrences)
    expect(fetchMock).toHaveBeenCalledWith('/api/bookings/series/preview', expect.objectContaining({
      method: 'POST',
      credentials: 'include',
      body: JSON.stringify(request),
    }))
  })

  it('sends only selected generated starts when creating the series', async () => {
    const data = {
      serieId: 'series-1',
      items: [{
        id: 'booking-1',
        debut: '2027-01-04T09:00:00.000Z',
        fin: '2027-01-04T10:00:00.000Z',
        statut: 'EN_ATTENTE',
        serieId: 'series-1',
      }],
    }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(data), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(createWeeklySeries(request, ['2027-01-04T09:00:00.000Z'])).resolves.toEqual(data)
    expect(JSON.parse(fetchMock.mock.calls[0]![1]!.body as string)).toEqual({
      ...request,
      selectedDebuts: ['2027-01-04T09:00:00.000Z'],
    })
  })

  it('posts the series identifier to the cancellation endpoint', async () => {
    const data = { serieId: 'series-1', cancelledCount: 2, startedCount: 1 }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(data), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(cancelWeeklySeries('series-1')).resolves.toEqual(data)
    expect(fetchMock).toHaveBeenCalledWith('/api/bookings/series/series-1/cancel', {
      method: 'PATCH',
      credentials: 'include',
    })
  })
})
