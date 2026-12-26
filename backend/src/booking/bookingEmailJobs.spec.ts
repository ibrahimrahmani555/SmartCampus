import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db/index.js'
import { bookings, emailJobs, rooms, users } from '../db/schema.js'
import { EmailDeliveryError } from '../auth/mailSender.js'
import { processNextEmailJob } from './bookingEmailJobs.js'

describe('booking email jobs', () => {
  const now = new Date('2031-06-10T12:00:00.000Z')
  let userId: string
  let roomId: string
  let bookingId: string

  beforeEach(async () => {
    const [user] = await db.insert(users).values({
      email: `${randomUUID()}@smartcampus.test`,
      displayName: 'Amine Test',
      passwordHash: 'test-hash',
    }).returning({ id: users.id })
    const [room] = await db.insert(rooms).values({
      name: 'Salle des tests e-mail',
      building: `SC52-${randomUUID()}`,
      capacity: 12,
      equipment: [],
    }).returning({ id: rooms.id })
    const [booking] = await db.insert(bookings).values({
      userId: user.id,
      roomId: room.id,
      debut: new Date('2031-06-12T09:00:00.000Z'),
      fin: new Date('2031-06-12T10:00:00.000Z'),
      motif: 'Atelier robotique',
      statut: 'APPROUVEE',
    }).returning({ id: bookings.id })
    userId = user.id
    roomId = room.id
    bookingId = booking.id
  })

  afterEach(async () => {
    await db.delete(bookings).where(eq(bookings.id, bookingId))
    await db.delete(rooms).where(eq(rooms.id, roomId))
    await db.delete(users).where(eq(users.id, userId))
  })

  it('sends a queued confirmation and marks it as sent', async () => {
    const [job] = await db.insert(emailJobs).values({
      bookingId,
      type: 'confirmation',
      availableAt: now,
    }).returning({ id: emailJobs.id })
    const send = vi.fn().mockResolvedValue(undefined)

    await expect(processNextEmailJob(now, { send }, job.id)).resolves.toBe(true)

    expect(send).toHaveBeenCalledWith(
      expect.stringMatching(/@smartcampus\.test$/),
      expect.stringContaining('Salle des tests e-mail'),
      expect.stringContaining('Atelier robotique'),
      expect.stringContaining('Créneau'),
    )
    const [updated] = await db.select().from(emailJobs).where(eq(emailJobs.id, job.id))
    expect(updated).toMatchObject({ status: 'sent', attempts: 1 })
    expect(updated.completedAt).toBeInstanceOf(Date)
  })

  it('retries a failed send later and logs no recipient, credentials, or message content', async () => {
    const [job] = await db.insert(emailJobs).values({
      bookingId,
      type: 'confirmation',
      availableAt: now,
    }).returning({ id: emailJobs.id })
    const send = vi.fn().mockRejectedValue(new EmailDeliveryError('rejected'))
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    try {
      await expect(processNextEmailJob(now, { send }, job.id)).resolves.toBe(true)

      const [updated] = await db.select().from(emailJobs).where(eq(emailJobs.id, job.id))
      expect(updated).toMatchObject({ status: 'pending', attempts: 1, lockedAt: null })
      expect(updated.availableAt.getTime()).toBe(now.getTime() + 1_000)
      expect(warning.mock.calls.flat().join(' ')).not.toContain('SMTP_SECRET')
      expect(warning.mock.calls.flat().join(' ')).not.toContain('private message')
    } finally {
      warning.mockRestore()
    }
  })

  it('does not send a confirmation twice when SMTP accepted it but the attempt reports an uncertain failure', async () => {
    const [job] = await db.insert(emailJobs).values({
      bookingId,
      type: 'confirmation',
      availableAt: now,
    }).returning({ id: emailJobs.id })
    let acceptedMessages = 0
    const send = vi.fn().mockImplementation(async () => {
      acceptedMessages += 1
      if (acceptedMessages === 1) throw new Error('Réponse SMTP perdue après acceptation')
    })
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    try {
      await processNextEmailJob(now, { send }, job.id)
      await processNextEmailJob(new Date(now.getTime() + 1_000), { send }, job.id)

      expect(acceptedMessages).toBe(1)
    } finally {
      warning.mockRestore()
    }
  })
})
