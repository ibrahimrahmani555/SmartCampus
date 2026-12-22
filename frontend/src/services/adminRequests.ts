export type RequesterRole = 'student' | 'staff' | 'admin'

export interface PendingRequestConflict {
  requestKey: string
  requesterName: string
  requesterRole: RequesterRole
  roomName: string
  building: string
  debut: string
  fin: string
  isModification: boolean
}

export interface PendingRequest {
  id: string
  requestKey: string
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
  conflicts: PendingRequestConflict[]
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

export interface TreatedRequest {
  id: string
  requestKey: string
  requesterName: string
  requesterRole: RequesterRole
  roomId: string
  roomName: string
  building: string
  debut: string
  fin: string
  motif: string
  statut: 'APPROUVEE' | 'REFUSEE'
  motifRefus: string | null
  decidedAt: string
  administratorName: string | null
  occurrenceCount: number
}

export async function getTreatedRequests(filters: PendingRequestFilters & { status?: 'APPROUVEE' | 'REFUSEE'; administrator?: string } = {}, page = 1, pageSize = 10): Promise<{ items: TreatedRequest[]; pagination: PendingRequestsPage['pagination'] }> {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) })
  if (filters.status) params.set('statut', filters.status)
  if (filters.roomId) params.set('salle', filters.roomId)
  if (filters.date) params.set('date', filters.date)
  if (filters.role) params.set('role', filters.role)
  if (filters.administrator) params.set('administrateur', filters.administrator)
  const response = await fetch(`/api/admin/requests/traitees?${params}`, { credentials: 'include' })
  const data = await response.json() as { items?: unknown[]; pagination?: PendingRequestsPage['pagination']; message?: string }
  if (!response.ok) throw new AdminRequestsError(data.message ?? 'Les demandes traitées ne peuvent pas être chargées pour le moment.', response.status)
  if (!Array.isArray(data.items) || !data.pagination) throw new AdminRequestsError('La liste des demandes reçue est invalide.', response.status)
  return { items: data.items as TreatedRequest[], pagination: data.pagination }
}

export const PENDING_REQUESTS_UPDATED_EVENT = 'smartcampus:pending-requests-updated'

export function announcePendingRequestsUpdated() {
  window.dispatchEvent(new Event(PENDING_REQUESTS_UPDATED_EVENT))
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

function isPendingRequestConflict(value: unknown): value is PendingRequestConflict {
  if (!value || typeof value !== 'object') return false
  const conflict = value as Record<string, unknown>
  return typeof conflict.requestKey === 'string'
    && typeof conflict.requesterName === 'string'
    && (conflict.requesterRole === 'student' || conflict.requesterRole === 'staff' || conflict.requesterRole === 'admin')
    && typeof conflict.roomName === 'string'
    && typeof conflict.building === 'string'
    && typeof conflict.debut === 'string'
    && typeof conflict.fin === 'string'
    && typeof conflict.isModification === 'boolean'
}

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
    && Array.isArray(request.conflicts)
    && request.conflicts.every(isPendingRequestConflict)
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

export async function approvePendingRequest(requestId: string): Promise<void> {
  const response = await fetch(`/api/admin/requests/${encodeURIComponent(requestId)}/approve`, {
    method: 'PATCH',
    credentials: 'include',
  })
  const data = (await response.json()) as { message?: string }
  if (!response.ok) {
    const message = response.status === 401
      ? 'Votre session a expiré. Connectez-vous de nouveau.'
      : response.status === 403
        ? 'Accès refusé.'
        : data.message ?? 'La demande ne peut pas être acceptée pour le moment.'
    throw new AdminRequestsError(message, response.status)
  }
}

export async function rejectPendingRequest(requestId: string, motif: string): Promise<void> {
  const response = await fetch(`/api/admin/requests/${encodeURIComponent(requestId)}/reject`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ motif: motif.trim() }),
  })
  const data = (await response.json()) as { message?: string }
  if (!response.ok) {
    const message = response.status === 401
      ? 'Votre session a expiré. Connectez-vous de nouveau.'
      : response.status === 403
        ? 'Accès refusé.'
        : data.message ?? 'La demande ne peut pas être refusée pour le moment.'
    throw new AdminRequestsError(message, response.status)
  }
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
