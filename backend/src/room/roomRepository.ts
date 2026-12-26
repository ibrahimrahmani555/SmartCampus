import { and, arrayContains, eq, exists, gte, sql } from 'drizzle-orm'
import { db } from '../db/index.js'
import { rooms, userFavorites } from '../db/schema.js'

export type RoomFilters = {
  building?: string
  minCapacity?: number
  equipment?: string[]
  favoritesOnly?: boolean
}

export async function listActive(filters: RoomFilters = {}, userId?: string) {
  const conditions = [eq(rooms.isActive, true)]

  if (filters.building) {
    conditions.push(sql`lower(${rooms.building}) = ${filters.building.trim().toLowerCase()}`)
  }
  if (filters.minCapacity !== undefined) {
    conditions.push(gte(rooms.capacity, filters.minCapacity))
  }
  if (filters.equipment?.length) {
    conditions.push(arrayContains(rooms.equipment, filters.equipment))
  }
  const favoriteExists = userId
    ? exists(db.select().from(userFavorites).where(and(eq(userFavorites.roomId, rooms.id), eq(userFavorites.userId, userId))))
    : undefined
  if (filters.favoritesOnly && favoriteExists) conditions.push(favoriteExists)

  return db
    .select({
      id: rooms.id,
      name: rooms.name,
      building: rooms.building,
      floor: rooms.floor,
      capacity: rooms.capacity,
      equipment: rooms.equipment,
      imageUrl: rooms.imageUrl,
      photoUrls: rooms.photoUrls,
      accessiblePmr: rooms.accessiblePmr,
      openingHours: rooms.openingHours,
      maxDurationMinutes: rooms.maxDurationMinutes,
      isActive: rooms.isActive,
      createdAt: rooms.createdAt,
      isFavorite: favoriteExists ?? sql<boolean>`false`,
    })
    .from(rooms)
    .where(and(...conditions))
}

export async function findById(id: string) {
  const [room] = await db
    .select()
    .from(rooms)
    .where(and(eq(rooms.id, id), eq(rooms.isActive, true)))
    .limit(1)
  return room
}

export async function listForAdministration() {
  return db.select().from(rooms).orderBy(rooms.building, rooms.name)
}

export async function createRoom(input: typeof rooms.$inferInsert) {
  const [room] = await db.insert(rooms).values(input).returning()
  return room
}

export async function updateRoom(id: string, input: Partial<typeof rooms.$inferInsert>) {
  const [room] = await db.update(rooms).set(input).where(eq(rooms.id, id)).returning()
  return room
}

export async function findRoomIncludingInactive(id: string) {
  const [room] = await db.select().from(rooms).where(eq(rooms.id, id)).limit(1)
  return room
}

export async function addFavorite(userId: string, roomId: string) {
  await db.insert(userFavorites).values({ userId, roomId }).onConflictDoNothing()
}

export async function removeFavorite(userId: string, roomId: string) {
  await db.delete(userFavorites).where(and(eq(userFavorites.userId, userId), eq(userFavorites.roomId, roomId)))
}
