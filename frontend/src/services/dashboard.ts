export type DashboardRole = 'student' | 'staff' | 'admin'
export interface DashboardBooking { id: string; roomName: string; building: string; debut: string; fin: string }
export interface DashboardData {
  name: string
  counters: { pending: number; upcomingApproved: number; refused: number }
  nextBooking: DashboardBooking | null
  decisions: Array<{ id: string; roomName: string; statut: 'APPROUVEE' | 'REFUSEE'; motifRefus: string | null; decidedAt: string | null; isNew: boolean }>
  favorites: Array<{ id: string; name: string; building: string }>
  recurring?: { seriesCount: number; next: (DashboardBooking & { serieId: string | null }) | null }
  week?: DashboardBooking[]
  data?: {
    pending: { count: number; oldest: DashboardBooking[] }
    conflicts: number
    decisionsToday: { approved: number; refused: number }
    campus: { activeRooms: number; occupancyPercent: number; topRooms: Array<{ roomId: string; roomName: string; building: string; value: number }> }
    rooms: { closedNow: Array<{ roomName: string; building: string }>; disabled: number }
    accounts: { total: number; byRole: Record<string, number>; disabled: number }
    security: { last24Hours: number; recent: Array<{ id: string; email: string; consecutiveFailures: number; createdAt: string }> }
  }
}
export type DashboardResponse = ({ role: 'student' | 'staff' } & DashboardData) | ({ role: 'admin'; name: string; data: NonNullable<DashboardData['data']> })
export async function getDashboard(): Promise<DashboardResponse> {
  const response = await fetch('/api/dashboard', { credentials: 'include', cache: 'no-store' })
  if (!response.ok) throw Object.assign(new Error('Impossible de charger votre tableau de bord.'), { status: response.status })
  return response.json()
}
