import { randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { and, eq, gt, inArray, lt, or } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { db } from '../db/index.js'
import { bookings, roomClosures, rooms } from '../db/schema.js'
import * as roomRepository from '../room/roomRepository.js'

const hoursSchema = z.record(z.string(), z.union([
  z.object({ open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).refine((hours) => hours.open < hours.close),
  z.null(),
])).default({})
const roomSchema = z.object({
  name: z.string().trim().min(1).max(120),
  building: z.string().trim().min(1).max(120),
  floor: z.number().int().nullable().optional(),
  capacity: z.number().int().min(1),
  equipment: z.array(z.string().trim().min(1)).default([]),
  accessiblePmr: z.boolean().default(false),
  openingHours: hoursSchema,
  maxDurationMinutes: z.number().int().min(1).max(1440).default(240),
  photoUrls: z.array(z.string().startsWith('/api/room-photos/')).max(8).default([]),
}).strict()
const closureSchema = z.object({
  debut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  motif: z.string().trim().max(500).default(''),
}).refine((value) => {
  const valid = (date: string) => {
    const [year, month, day] = date.split('-').map(Number)
    const parsed = new Date(Date.UTC(year, month - 1, day))
    return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day
  }
  return valid(value.debut) && valid(value.fin) && value.fin >= value.debut
}, { path: ['fin'] })
const uploadDirectory = resolve(process.cwd(), 'uploads', 'room-photos')
const allowedPhotoTypes = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
])

function roomPayload(room: typeof rooms.$inferSelect) {
  return {
    ...room,
    image_url: room.imageUrl,
    photos: room.photoUrls,
    accessiblePmr: room.accessiblePmr,
    openingHours: room.openingHours,
    maxDurationMinutes: room.maxDurationMinutes,
  }
}

function uniqueNameError(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505'
}

export const adminRoomRoutes = new Hono()

adminRoomRoutes.get('/', async (c) => {
  const allRooms = await roomRepository.listForAdministration()
  const now = new Date()
  const inactiveIds = allRooms.filter((room) => !room.isActive).map((room) => room.id)
  const affected = new Map<string, Set<string>>()
  if (inactiveIds.length) {
    const futureBookings = await db.select({ id: bookings.id, roomId: bookings.roomId }).from(bookings).where(and(
      inArray(bookings.roomId, inactiveIds), gt(bookings.fin, now), or(eq(bookings.statut, 'EN_ATTENTE'), eq(bookings.statut, 'APPROUVEE')),
    ))
    for (const booking of futureBookings) {
      const ids = affected.get(booking.roomId) ?? new Set<string>(); ids.add(booking.id); affected.set(booking.roomId, ids)
    }
  }
  const closedBookings = await db.select({ id: bookings.id, roomId: bookings.roomId }).from(bookings)
    .innerJoin(roomClosures, and(eq(roomClosures.roomId, bookings.roomId), lt(roomClosures.debut, bookings.fin), gt(roomClosures.fin, bookings.debut)))
    .where(and(gt(bookings.fin, now), or(eq(bookings.statut, 'EN_ATTENTE'), eq(bookings.statut, 'APPROUVEE'))))
  for (const booking of closedBookings) {
    const ids = affected.get(booking.roomId) ?? new Set<string>(); ids.add(booking.id); affected.set(booking.roomId, ids)
  }
  return c.json(allRooms.map((room) => ({ ...roomPayload(room), reservationsFutures: affected.get(room.id)?.size ?? 0 })))
})

adminRoomRoutes.post('/photos', async (c) => {
  const form = await c.req.parseBody({ all: true })
  const rawFiles = form.photos
  const files = (Array.isArray(rawFiles) ? rawFiles : rawFiles ? [rawFiles] : [])
    .filter((file): file is File => file instanceof File)
  if (files.length === 0) return c.json({ message: 'Sélectionnez au moins une photo.' }, 400)
  if (files.length > 8) return c.json({ message: 'Vous pouvez ajouter au maximum 8 photos à la fois.' }, 413)
  const saved: string[] = []
  for (const file of files) {
    const extension = allowedPhotoTypes.get(file.type)
    if (!extension) return c.json({ message: 'Format de photo refusé. Utilisez JPG, PNG ou WebP.' }, 415)
    if (file.size > 5 * 1024 * 1024) return c.json({ message: 'Chaque photo doit faire 5 Mo maximum.' }, 413)
    const bytes = new Uint8Array(await file.arrayBuffer())
    const validSignature = extension === 'jpg'
      ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      : extension === 'png'
        ? bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
        : bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
          && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
    if (!validSignature) return c.json({ message: 'Le contenu de cette photo ne correspond pas à son format.' }, 415)
    const name = `${randomUUID()}.${extension}`
    await mkdir(uploadDirectory, { recursive: true })
    await writeFile(resolve(uploadDirectory, name), bytes)
    saved.push(`/api/room-photos/${name}`)
  }
  return c.json({ photos: saved }, 201)
})

adminRoomRoutes.post('/', async (c) => {
  const parsed = roomSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ message: 'Vérifiez les informations de la salle.' }, 400)
  try {
    return c.json(roomPayload(await roomRepository.createRoom({ ...parsed.data, isActive: true, imageUrl: parsed.data.photoUrls[0] ?? null })), 201)
  } catch (error) {
    if (uniqueNameError(error)) return c.json({ message: 'Ce nom existe déjà dans ce bâtiment.' }, 409)
    throw error
  }
})

adminRoomRoutes.patch('/:id', async (c) => {
  const parsedId = z.uuid().safeParse(c.req.param('id'))
  const parsed = roomSchema.partial().safeParse(await c.req.json().catch(() => null))
  if (!parsedId.success) return c.json({ message: 'Salle introuvable.' }, 404)
  if (!parsed.success || Object.keys(parsed.data).length === 0) return c.json({ message: 'Vérifiez les informations de la salle.' }, 400)
  try {
    const room = await roomRepository.updateRoom(parsedId.data, {
      ...parsed.data,
      ...(parsed.data.photoUrls ? { imageUrl: parsed.data.photoUrls[0] ?? null } : {}),
    })
    return room ? c.json(roomPayload(room)) : c.json({ message: 'Salle introuvable.' }, 404)
  } catch (error) {
    if (uniqueNameError(error)) return c.json({ message: 'Ce nom existe déjà dans ce bâtiment.' }, 409)
    throw error
  }
})

adminRoomRoutes.patch('/:id/activation', async (c) => {
  const parsedId = z.uuid().safeParse(c.req.param('id'))
  const body = z.object({ active: z.boolean() }).safeParse(await c.req.json().catch(() => null))
  if (!parsedId.success) return c.json({ message: 'Salle introuvable.' }, 404)
  if (!body.success) return c.json({ message: 'La demande de changement est invalide.' }, 400)
  const room = await roomRepository.updateRoom(parsedId.data, { isActive: body.data.active })
  return room ? c.json(roomPayload(room)) : c.json({ message: 'Salle introuvable.' }, 404)
})

adminRoomRoutes.get('/:id/closures', async (c) => {
  const parsedId = z.uuid().safeParse(c.req.param('id'))
  if (!parsedId.success) return c.json({ message: 'Salle introuvable.' }, 404)
  const closures = await db.select().from(roomClosures).where(eq(roomClosures.roomId, parsedId.data)).orderBy(roomClosures.debut)
  return c.json(closures)
})

adminRoomRoutes.post('/:id/closures', async (c) => {
  const parsedId = z.uuid().safeParse(c.req.param('id'))
  const parsed = closureSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsedId.success) return c.json({ message: 'Salle introuvable.' }, 404)
  if (!parsed.success) return c.json({ message: 'La date de fin ne peut pas précéder la date de début.' }, 400)
  const room = await roomRepository.findRoomIncludingInactive(parsedId.data)
  if (!room) return c.json({ message: 'Salle introuvable.' }, 404)
  const start = new Date(`${parsed.data.debut}T00:00:00.000Z`)
  const end = new Date(`${parsed.data.fin}T23:59:59.999Z`)
  const [closure] = await db.insert(roomClosures).values({ roomId: parsedId.data, debut: start, fin: end, motif: parsed.data.motif || null }).returning()
  return c.json(closure, 201)
})

adminRoomRoutes.delete('/:id/closures/:closureId', async (c) => {
  const roomId = z.uuid().safeParse(c.req.param('id'))
  const closureId = z.uuid().safeParse(c.req.param('closureId'))
  if (!roomId.success || !closureId.success) return c.json({ message: 'Fermeture introuvable.' }, 404)
  const deleted = await db.delete(roomClosures).where(and(eq(roomClosures.id, closureId.data), eq(roomClosures.roomId, roomId.data))).returning({ id: roomClosures.id })
  return deleted.length ? c.body(null, 204) : c.json({ message: 'Fermeture introuvable.' }, 404)
})

adminRoomRoutes.get('/csv/template', (c) => {
  c.header('Content-Type', 'text/csv; charset=utf-8')
  c.header('Content-Disposition', 'attachment; filename="modele-salles.csv"')
  return c.body('nom,bâtiment,étage,capacité,équipements\r\nSalle Atlas,Bâtiment A,1,30,"wifi;projecteur"\r\n')
})

adminRoomRoutes.post('/csv/import', async (c) => {
  const form = await c.req.parseBody()
  const file = form.fichier
  if (!(file instanceof File)) return c.json({ message: 'Sélectionnez un fichier CSV.' }, 400)
  if (file.size > 2 * 1024 * 1024) return c.json({ message: 'Le fichier CSV dépasse la taille maximale de 2 Mo.' }, 413)
  if (!file.name.toLowerCase().endsWith('.csv') || !['text/csv', 'application/vnd.ms-excel', 'application/csv', ''].includes(file.type)) return c.json({ message: 'Le fichier doit être au format CSV.' }, 415)
  let content: string
  try { content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()).replace(/^\uFEFF/, '') }
  catch { return c.json({ message: 'Le fichier doit être encodé en UTF-8.' }, 400) }
  const lines = content.split(/\r?\n/).filter((line) => line.trim() !== '')
  if (!lines.length) return c.json({ message: 'Le fichier CSV est vide.' }, 400)
  const parseLine = (line: string) => {
    const values: string[] = []; let value = ''; let quoted = false
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i]!
      if (char === '"' && line[i + 1] === '"' && quoted) { value += '"'; i += 1 }
      else if (char === '"') quoted = !quoted
      else if (char === ',' && !quoted) { values.push(value); value = '' }
      else value += char
    }
    values.push(value)
    return values
  }
  const headers = parseLine(lines[0]!).map((header) => header.trim().toLocaleLowerCase('fr'))
  const required = ['nom', 'bâtiment', 'étage', 'capacité', 'équipements']
  const missing = required.filter((column) => !headers.includes(column))
  if (missing.length) return c.json({ message: `Colonnes obligatoires manquantes : ${missing.join(', ')}.` }, 400)
  const index = Object.fromEntries(required.map((header) => [header, headers.indexOf(header)])) as Record<string, number>
  const created: unknown[] = []; const rejected: Array<{ ligne: number; raison: string }> = []
  for (let rowIndex = 1; rowIndex < lines.length; rowIndex += 1) {
    const cells = parseLine(lines[rowIndex]!).map((cell) => /^[=+\-@]/.test(cell.trim()) ? `'${cell}` : cell.trim())
    const name = cells[index.nom] ?? ''; const building = cells[index['bâtiment']] ?? ''
    const floorText = cells[index['étage']] ?? ''; const capacity = Number(cells[index['capacité']])
    if (!name || !building || !Number.isInteger(capacity) || capacity < 1 || (floorText !== '' && !/^-?\d+$/.test(floorText))) {
      rejected.push({ ligne: rowIndex + 1, raison: 'Renseignez un nom, un bâtiment, un étage valide et une capacité positive.' }); continue
    }
    try {
      created.push(await roomRepository.createRoom({ name, building, floor: floorText === '' ? null : Number(floorText), capacity,
        equipment: (cells[index['équipements']] ?? '').split(';').map((item) => item.trim()).filter(Boolean), isActive: true }))
    } catch (error) {
      rejected.push({ ligne: rowIndex + 1, raison: uniqueNameError(error) ? 'Ce nom existe déjà dans ce bâtiment.' : 'Cette ligne ne peut pas être importée.' })
    }
  }
  return c.json({ nombreCree: created.length, lignesRejetees: rejected })
})

export async function readRoomPhoto(name: string) {
  const safeName = basename(name)
  if (!/^[\da-f-]{36}\.(jpg|png|webp)$/.test(safeName)) return undefined
  try { return await readFile(resolve(uploadDirectory, safeName)) } catch { return undefined }
}
