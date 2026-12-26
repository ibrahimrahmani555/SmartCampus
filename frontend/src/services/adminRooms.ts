export interface OpeningHours {
  [weekday: string]: { open: string; close: string } | null
}

export interface ManagedRoom {
  id: string
  name: string
  building: string
  floor: number | null
  capacity: number
  equipment: string[]
  image_url: string | null
  photoUrls: string[]
  accessiblePmr: boolean
  openingHours: OpeningHours
  maxDurationMinutes: number
  isActive: boolean
  reservationsFutures: number
}

export interface RoomFormData {
  name: string
  building: string
  floor: number | null
  capacity: number
  equipment: string[]
  accessiblePmr: boolean
  openingHours: OpeningHours
  maxDurationMinutes: number
  photoUrls: string[]
}

export interface RoomClosure {
  id: string
  roomId: string
  debut: string
  fin: string
  motif: string | null
}

async function readMessage(response: Response, fallback: string) {
  const data = await response.json().catch(() => ({})) as { message?: string }
  if (!response.ok) throw new Error(data.message ?? fallback)
  return data
}

export async function listManagedRooms() {
  const response = await fetch('/api/admin/rooms', { credentials: 'include' })
  return await readMessage(response, 'Les salles ne peuvent pas être chargées.') as ManagedRoom[]
}

export async function saveRoom(data: RoomFormData, id?: string) {
  const response = await fetch(id ? `/api/admin/rooms/${encodeURIComponent(id)}` : '/api/admin/rooms', {
    method: id ? 'PATCH' : 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  })
  return await readMessage(response, 'La salle ne peut pas être enregistrée.') as ManagedRoom
}

export async function setRoomActive(id: string, active: boolean) {
  const response = await fetch(`/api/admin/rooms/${encodeURIComponent(id)}/activation`, {
    method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active }),
  })
  return await readMessage(response, 'L’état de la salle ne peut pas être modifié.') as ManagedRoom
}

export async function uploadRoomPhotos(files: File[]) {
  const form = new FormData()
  files.forEach((file) => form.append('photos', file))
  const response = await fetch('/api/admin/rooms/photos', { method: 'POST', credentials: 'include', body: form })
  const data = await readMessage(response, 'Les photos ne peuvent pas être ajoutées.') as { photos: string[] }
  return data.photos
}

export async function addRoomClosure(id: string, debut: string, fin: string, motif: string) {
  const response = await fetch(`/api/admin/rooms/${encodeURIComponent(id)}/closures`, {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ debut, fin, motif }),
  })
  return await readMessage(response, 'La fermeture ne peut pas être enregistrée.')
}

export async function listRoomClosures(id: string) {
  const response = await fetch(`/api/admin/rooms/${encodeURIComponent(id)}/closures`, { credentials: 'include' })
  return await readMessage(response, 'Les fermetures ne peuvent pas être chargées.') as RoomClosure[]
}

export async function deleteRoomClosure(roomId: string, closureId: string) {
  const response = await fetch(`/api/admin/rooms/${encodeURIComponent(roomId)}/closures/${encodeURIComponent(closureId)}`, { method: 'DELETE', credentials: 'include' })
  if (!response.ok) await readMessage(response, 'La fermeture ne peut pas être supprimée.')
}

export async function importRoomsCsv(file: File) {
  const form = new FormData(); form.append('fichier', file)
  const response = await fetch('/api/admin/rooms/csv/import', { method: 'POST', credentials: 'include', body: form })
  return await readMessage(response, 'Le fichier ne peut pas être importé.') as { nombreCree: number; lignesRejetees: Array<{ ligne: number; raison: string }> }
}
