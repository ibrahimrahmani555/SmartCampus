export interface CreateBookingRequest {
  roomId: string
  date: string
  start: string
  end: string
  motif: string
}

export interface CreatedBooking {
  id: string
  statut: 'EN_ATTENTE'
}

export interface CancelledBooking {
  id: string
  statut: 'ANNULEE'
}

export interface UpdatedBooking {
  id: string
  statut: BookingStatus
  modificationEnAttente: boolean
}

export type BookingStatus = 'EN_ATTENTE' | 'APPROUVEE' | 'REFUSEE' | 'ANNULEE'

export interface MyBooking {
  id: string
  roomId: string
  roomName: string
  building: string
  debut: string
  fin: string
  motif: string
  statut: BookingStatus
  motifRefus: string | null
  serieId: string | null
  proposedRoomId: string | null
  proposedRoomName: string | null
  proposedBuilding: string | null
  proposedDebut: string | null
  proposedFin: string | null
  proposedMotif: string | null
  createdAt: string
}

export interface MyBookingsPage {
  items: MyBooking[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}

export class BookingRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message)
    this.name = 'BookingRequestError'
  }
}

export async function getMyBookings(page = 1, pageSize = 10): Promise<MyBookingsPage> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  const response = await fetch(`/api/bookings/me?${params.toString()}`, { credentials: 'include' })
  const data = (await response.json()) as {
    items?: MyBooking[]
    pagination?: MyBookingsPage['pagination']
    message?: string
    code?: string
    fieldErrors?: Record<string, string>
  }

  if (!response.ok) {
    throw new BookingRequestError(
      data.message ?? 'Impossible de charger vos réservations.',
      response.status,
      data.code,
      data.fieldErrors,
    )
  }

  if (!Array.isArray(data.items) || !data.pagination) {
    throw new BookingRequestError('La réponse des réservations est invalide.', response.status, 'INVALID_RESPONSE')
  }

  return { items: data.items, pagination: data.pagination }
}

export async function createBooking(request: CreateBookingRequest): Promise<CreatedBooking> {
  const response = await fetch('/api/bookings', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  const data = (await response.json()) as {
    id?: string
    statut?: 'EN_ATTENTE'
    message?: string
    code?: string
    fieldErrors?: Record<string, string>
  }

  if (!response.ok) {
    throw new BookingRequestError(
      data.message ?? 'La demande de réservation a échoué.',
      response.status,
      data.code,
      data.fieldErrors,
    )
  }

  if (typeof data.id !== 'string' || data.statut !== 'EN_ATTENTE') {
    throw new BookingRequestError('La réponse de réservation est invalide.', response.status, 'INVALID_RESPONSE')
  }

  return { id: data.id, statut: data.statut }
}

export async function updateBooking(
  bookingId: string,
  request: CreateBookingRequest,
): Promise<UpdatedBooking> {
  const response = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  const data = (await response.json()) as {
    id?: string
    statut?: BookingStatus
    modificationEnAttente?: boolean
    message?: string
    code?: string
    fieldErrors?: Record<string, string>
  }

  if (!response.ok) {
    throw new BookingRequestError(
      data.message ?? 'La modification de la réservation a échoué.',
      response.status,
      data.code,
      data.fieldErrors,
    )
  }

  if (
    data.id !== bookingId
    || (data.statut !== 'EN_ATTENTE' && data.statut !== 'APPROUVEE')
    || typeof data.modificationEnAttente !== 'boolean'
  ) {
    throw new BookingRequestError('La réponse de modification est invalide.', response.status, 'INVALID_RESPONSE')
  }

  return {
    id: data.id,
    statut: data.statut,
    modificationEnAttente: data.modificationEnAttente,
  }
}

export async function cancelBooking(bookingId: string): Promise<CancelledBooking> {
  const response = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: 'PATCH',
    credentials: 'include',
  })
  const data = (await response.json()) as {
    id?: string
    statut?: BookingStatus
    message?: string
    code?: string
  }

  if (!response.ok) {
    throw new BookingRequestError(
      data.message ?? 'L’annulation de la réservation a échoué.',
      response.status,
      data.code,
    )
  }

  if (data.id !== bookingId || data.statut !== 'ANNULEE') {
    throw new BookingRequestError('La réponse d’annulation est invalide.', response.status, 'INVALID_RESPONSE')
  }

  return { id: data.id, statut: data.statut }
}
