import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '../db/index.js'
import { roomClosures, rooms } from '../db/schema.js'
import * as roomClosureRepository from './roomClosureRepository.js'

describe('roomClosureRepository', () => {
  let roomId: string
  let otherRoomId: string
  const building = `SC39-${randomUUID()}`

  beforeEach(async () => {
    const [room] = await db.insert(rooms).values({
      name: 'SC39 test room',
      building,
      capacity: 10,
      equipment: [],
    }).returning({ id: rooms.id })
    const [otherRoom] = await db.insert(rooms).values({
      name: 'SC39 other test room',
      building,
      capacity: 10,
      equipment: [],
    }).returning({ id: rooms.id })
    roomId = room.id
    otherRoomId = otherRoom.id
  })

  afterEach(async () => {
    await db.delete(roomClosures).where(eq(roomClosures.roomId, roomId))
    await db.delete(roomClosures).where(eq(roomClosures.roomId, otherRoomId))
    await db.delete(rooms).where(eq(rooms.id, roomId))
    await db.delete(rooms).where(eq(rooms.id, otherRoomId))
  })

  it('finds closures overlapping a period only for the selected rooms', async () => {
    const from = new Date('2027-01-11T09:00:00.000Z')
    const to = new Date('2027-01-11T10:00:00.000Z')
    await db.insert(roomClosures).values([
      {
        roomId,
        debut: new Date('2027-01-11T09:30:00.000Z'),
        fin: new Date('2027-01-11T10:30:00.000Z'),
        motif: 'Maintenance',
      },
      {
        roomId: otherRoomId,
        debut: from,
        fin: to,
        motif: 'Autre salle',
      },
    ])

    await expect(roomClosureRepository.findClosuresOverlapping([roomId], from, to)).resolves.toEqual([
      expect.objectContaining({ roomId }),
    ])
    await expect(roomClosureRepository.findClosuresOverlapping([], from, to)).resolves.toEqual([])
  })
})
