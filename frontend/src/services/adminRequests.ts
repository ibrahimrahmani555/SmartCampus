export type RequesterRole = 'student' | 'staff' | 'admin'

export interface PendingRequest {
  id: string
  requesterName: string
  requesterRole: RequesterRole
  roomId: string
  roomName: string
  building: string
  debut: string
  fin: string
  motif: string
  submittedAt: string
  isModification: boolean
  occurrenceCount: number
}

export interface PendingRequestsPage {
  items: PendingRequest[]
  pagination: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}

export interface PendingRequestFilters {
  roomId?: string
  date?: string
  role?: RequesterRole
}

export class AdminRequestsError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'AdminRequestsError'
  }
}

const requestsErrorMessage = 'Les demandes en attente ne peuvent pas être chargées pour le moment.'

function isPendingRequest(value: unknown): value is PendingRequest {
  if (!value || typeof value !== 'object') return false
  const request = value as Record<string, unknown>
  return typeof request.id === 'string'
    && typeof request.requesterName === 'string'
    && (request.requesterRole === 'student' || request.requesterRole === 'staff' || request.requesterRole === 'admin')
    && typeof request.roomId === 'string'
    && typeof request.roomName === 'string'
    && typeof request.building === 'string'
    && typeof request.debut === 'string'
    && typeof request.fin === 'string'
    && typeof request.motif === 'string'
    && typeof request.submittedAt === 'string'
    && typeof request.isModification === 'boolean'
    && typeof request.occurrenceCount === 'number'
}

export async function getPendingRequests(
  filters: PendingRequestFilters = {},
  page = 1,
  pageSize = 10,
): Promise<PendingRequestsPage> {
  const params = new URLSearchParams({
    statut: 'EN_ATTENTE',
    page: String(page),
    pageSize: String(pageSize),
  })
  if (filters.roomId) params.set('salle', filters.roomId)
  if (filters.date) params.set('date', filters.date)
  if (filters.role) params.set('role', filters.role)

  const response = await fetch(`/api/admin/requests?${params.toString()}`, { credentials: 'include' })
  const data = (await response.json()) as {
    items?: unknown[]
    pagination?: PendingRequestsPage['pagination']
    message?: string
  }

  if (!response.ok) {
    const message = response.status === 401
      ? 'Votre session a expiré. Connectez-vous de nouveau.'
      : response.status === 403
        ? 'Accès refusé.'
        : data.message ?? requestsErrorMessage
    throw new AdminRequestsError(message, response.status)
  }

  if (
    !Array.isArray(data.items)
    || !data.items.every(isPendingRequest)
    || !data.pagination
    || !Number.isInteger(data.pagination.page)
    || !Number.isInteger(data.pagination.pageSize)
    || !Number.isInteger(data.pagination.total)
    || !Number.isInteger(data.pagination.totalPages)
  ) {
    throw new AdminRequestsError('La liste des demandes reçue est invalide.', response.status)
  }

  return { items: data.items, pagination: data.pagination }
}

export async function getPendingRequestCount(): Promise<number> {
  const response = await fetch('/api/admin/requests/count', { credentials: 'include' })
  const data = (await response.json()) as { pendingCount?: number; message?: string }

  if (!response.ok) {
    const message = response.status === 401
      ? 'Votre session a expiré. Connectez-vous de nouveau.'
      : response.status === 403
        ? 'Accès refusé.'
        : data.message ?? 'Le nombre de demandes en attente est indisponible.'
    throw new AdminRequestsError(message, response.status)
  }
  if (!Number.isInteger(data.pendingCount) || data.pendingCount! < 0) {
    throw new AdminRequestsError('Le nombre de demandes en attente est invalide.', response.status)
  }

  return data.pendingCount!
}
