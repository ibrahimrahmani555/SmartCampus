export type ManagedRole = 'student' | 'staff' | 'admin'
export type ManagedStatus = 'active' | 'disabled'

export interface ManagedUser {
  id: string
  nom: string | null
  email: string
  role: ManagedRole
  statut: ManagedStatus
}

export interface UsersPage {
  items: ManagedUser[]
  pagination: { page: number; pageSize: number; total: number; totalPages: number }
}

async function readResponse<T>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => ({})) as { message?: string }
  if (!response.ok) throw new Error(data.message ?? fallback)
  return data as T
}

export async function listManagedUsers(filters: { role?: ManagedRole; statut?: ManagedStatus; recherche?: string }, page: number): Promise<UsersPage> {
  const params = new URLSearchParams({ page: String(page), pageSize: '10' })
  if (filters.role) params.set('role', filters.role)
  if (filters.statut) params.set('statut', filters.statut)
  if (filters.recherche?.trim()) params.set('recherche', filters.recherche.trim())
  const response = await fetch(`/api/admin/users?${params}`, { credentials: 'include', cache: 'no-store' })
  const data = await readResponse<UsersPage>(response, 'Les comptes ne peuvent pas être chargés pour le moment.')
  if (!Array.isArray(data.items) || !data.pagination) throw new Error('La liste des comptes reçue est invalide.')
  return data
}

export async function createManagedUser(input: { nom: string; email: string; role: ManagedRole }) {
  const response = await fetch('/api/admin/users', {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  })
  return readResponse<{ lienEnvoye: boolean; message: string }>(response, 'Le compte ne peut pas être créé.')
}

export async function updateManagedUserStatus(id: string, statut: ManagedStatus) {
  const response = await fetch(`/api/admin/users/${id}/status`, {
    method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ statut }),
  })
  return readResponse<{ message: string }>(response, 'Le statut du compte ne peut pas être modifié.')
}

export async function updateManagedUserRole(id: string, role: ManagedRole) {
  const response = await fetch(`/api/admin/users/${id}/role`, {
    method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }),
  })
  return readResponse<{ message: string }>(response, 'Le rôle du compte ne peut pas être modifié.')
}

export async function importManagedUsers(file: File) {
  const form = new FormData()
  form.set('fichier', file)
  const response = await fetch('/api/admin/users/csv/import', { method: 'POST', credentials: 'include', body: form })
  return readResponse<{ nombreCree: number; lignesRejetees: Array<{ ligne: number; raison: string }>; lignesSansLien: number[] }>(response, 'Le fichier ne peut pas être importé.')
}
