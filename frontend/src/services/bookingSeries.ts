import { BookingRequestError } from './bookings'

export interface WeeklySeriesRequest {
  roomId: string
  dayOfWeek: number
  start: string
  end: string
  dateDebut: string
  dateFin: string
  motif: string
}

export interface WeeklySeriesOccurrence {
  debut: string
  fin: string
  enConflit: boolean
  raison: 'BOOKING_CONFLICT' | 'ROOM_CLOSED' | 'BOOKING_CONFLICT_AND_ROOM_CLOSED' | null
}

export interface CreatedWeeklySeries {
  serieId: string
  items: Array<{
    id: string
    debut: string
    fin: string
    statut: 'EN_ATTENTE'
    serieId: string
  }>
}

async function responseError(response: Response, fallback: string) {
  const data = (await response.json()) as {
    message?: string
    code?: string
    fieldErrors?: Record<string, string>
  }
  return new BookingRequestError(
    data.message ?? fallback,
    response.status,
    data.code,
    data.fieldErrors,
  )
}

export async function previewWeeklySeries(request: WeeklySeriesRequest) {
  const response = await fetch('/api/bookings/series/preview', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })

  if (!response.ok) throw await responseError(response, 'Impossible de prévisualiser la série.')

  const data = (await response.json()) as { occurrences?: WeeklySeriesOccurrence[] }
  if (!Array.isArray(data.occurrences)) {
    throw new BookingRequestError('La réponse de prévisualisation est invalide.', response.status, 'INVALID_RESPONSE')
  }
  return data.occurrences
}

export async function createWeeklySeries(
  request: WeeklySeriesRequest,
  selectedDebuts: string[],
): Promise<CreatedWeeklySeries> {
  const response = await fetch('/api/bookings/series', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...request, selectedDebuts }),
  })

  if (!response.ok) throw await responseError(response, 'La création de la série a échoué.')

  const data = (await response.json()) as CreatedWeeklySeries
  if (
    typeof data.serieId !== 'string'
    || !Array.isArray(data.items)
    || data.items.length === 0
    || data.items.some((item) => item.serieId !== data.serieId || item.statut !== 'EN_ATTENTE')
  ) {
    throw new BookingRequestError('La réponse de création est invalide.', response.status, 'INVALID_RESPONSE')
  }
  return data
}

export interface CancelledWeeklySeries {
  serieId: string
  cancelledCount: number
  startedCount: number
}

export async function cancelWeeklySeries(serieId: string): Promise<CancelledWeeklySeries> {
  const response = await fetch(`/api/bookings/series/${encodeURIComponent(serieId)}/cancel`, {
    method: 'PATCH',
    credentials: 'include',
  })
  if (!response.ok) throw await responseError(response, 'L’annulation de la série a échoué.')

  const data = (await response.json()) as Partial<CancelledWeeklySeries>
  if (
    data.serieId !== serieId
    || typeof data.cancelledCount !== 'number'
    || typeof data.startedCount !== 'number'
  ) {
    throw new BookingRequestError('La réponse d’annulation de série est invalide.', response.status, 'INVALID_RESPONSE')
  }
  return {
    serieId: data.serieId,
    cancelledCount: data.cancelledCount,
    startedCount: data.startedCount,
  }
}
