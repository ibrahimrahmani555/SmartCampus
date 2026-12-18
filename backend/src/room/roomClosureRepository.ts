import { and, inArray, lt, gt } from 'drizzle-orm'
import { db } from '../db/index.js'
import { roomClosures } from '../db/schema.js'

export async function findClosuresOverlapping(roomIds: string[], from: Date, to: Date) {
  if (roomIds.length === 0) return []

  return db
    .select({
      roomId: roomClosures.roomId,
      from: roomClosures.debut,
      to: roomClosures.fin,
    })
    .from(roomClosures)
    .where(and(
      inArray(roomClosures.roomId, roomIds),
      lt(roomClosures.debut, to),
      gt(roomClosures.fin, from),
    ))
}
