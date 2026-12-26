export interface SecurityEvent {
  id: string
  dateHeure: string
  email: string
  echecsConsecutifs: number
}

export interface SecurityJournalPage {
  items: SecurityEvent[]
  pagination: { page: number; pageSize: number; total: number; totalPages: number }
}

export async function getSecurityJournal(
  filters: { dateDebut?: string; dateFin?: string } = {},
  page = 1,
): Promise<SecurityJournalPage> {
  const params = new URLSearchParams({ page: String(page), pageSize: '10' })
  if (filters.dateDebut) params.set('dateDebut', filters.dateDebut)
  if (filters.dateFin) params.set('dateFin', filters.dateFin)
  const response = await fetch(`/api/admin/journal-securite?${params}`, { credentials: 'include' })
  const data = await response.json().catch(() => ({})) as Partial<SecurityJournalPage> & { message?: string }
  if (!response.ok) throw new Error(data.message ?? 'Le journal de sécurité ne peut pas être chargé.')
  if (!Array.isArray(data.items) || !data.pagination) throw new Error('Le journal de sécurité est indisponible.')
  return data as SecurityJournalPage
}
