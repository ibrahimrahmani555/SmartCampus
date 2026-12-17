import { and, asc, eq, gt, lt } from 'drizzle-orm'
import { db } from '../db/index.js'
import { bookings } from '../db/schema.js'

export type NewBooking = typeof bookings.$inferInsert

export async function create(booking: NewBooking) {
  const [createdBooking] = await db.insert(bookings).values(booking).returning()
  return createdBooking
}

export async function findById(id: string) {
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1)
  return booking
}

export async function findByUserId(userId: string) {
  return db
    .select()
    .from(bookings)
    .where(eq(bookings.userId, userId))
    .orderBy(asc(bookings.debut))
}

export async function findByRoomAndPeriod(roomId: string, periodStart: Date, periodEnd: Date) {
  return db
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.roomId, roomId),
        lt(bookings.debut, periodEnd),
        gt(bookings.fin, periodStart),
      ),
    )
    .orderBy(asc(bookings.debut))
}
