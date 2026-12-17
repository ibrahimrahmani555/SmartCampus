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
