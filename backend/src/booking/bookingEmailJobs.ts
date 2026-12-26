import { and, asc, eq, lt, lte, or, sql } from 'drizzle-orm'
import { db } from '../db/index.js'
import { bookings, emailJobs, rooms, users } from '../db/schema.js'
import { CAMPUS_TIMEZONE } from '../room/roomAvailabilityService.js'
import { mailSender, type EmailService } from '../auth/mailSender.js'
import { BOOKING_APPROVED_EVENT, requestEvents } from './requestEvents.js'
import { createBookingConfirmationEmail, createBookingReminderEmail } from './bookingEmailTemplates.js'

const REMINDER_LEAD_TIME_MS = 24 * 60 * 60_000
const MAX_ATTEMPTS = 5
const STALE_LOCK_MS = 5 * 60_000
const POLL_INTERVAL_MS = 1_000

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

export async function enqueueBookingEmails(
  tx: DatabaseTransaction,
  booking: { id: string; debut: Date },
  approvedAt: Date,
): Promise<void> {
  await tx.insert(emailJobs).values([
    { bookingId: booking.id, type: 'confirmation', availableAt: approvedAt },
    { bookingId: booking.id, type: 'reminder', availableAt: new Date(booking.debut.getTime() - REMINDER_LEAD_TIME_MS) },
  ]).onConflictDoNothing()
}

async function claimNextJob(now: Date, onlyJobId?: string) {
  return db.transaction(async (tx) => {
    const [job] = await tx
      .select()
      .from(emailJobs)
      .where(or(
        and(
          onlyJobId ? eq(emailJobs.id, onlyJobId) : undefined,
          eq(emailJobs.status, 'pending'),
          lte(emailJobs.availableAt, now),
        ),
        and(
          onlyJobId ? eq(emailJobs.id, onlyJobId) : undefined,
          eq(emailJobs.status, 'processing'),
          lt(emailJobs.lockedAt, new Date(now.getTime() - STALE_LOCK_MS)),
        ),
      ))
      .orderBy(asc(emailJobs.availableAt), asc(emailJobs.createdAt))
      .limit(1)
      .for('update', { skipLocked: true })

    if (!job) return undefined
    const [claimed] = await tx
      .update(emailJobs)
      .set({ status: 'processing', lockedAt: now, attempts: sql`${emailJobs.attempts} + 1` })
      .where(eq(emailJobs.id, job.id))
      .returning()
    return claimed
  })
}

async function loadBookingDetails(bookingId: string) {
  const [details] = await db
    .select({
      email: users.email,
      status: bookings.statut,
      roomName: rooms.name,
      roomBuilding: rooms.building,
      debut: bookings.debut,
      fin: bookings.fin,
      motif: bookings.motif,
    })
    .from(bookings)
    .innerJoin(users, eq(users.id, bookings.userId))
    .innerJoin(rooms, eq(rooms.id, bookings.roomId))
    .where(eq(bookings.id, bookingId))
    .limit(1)
  return details
}

async function markComplete(jobId: string, now: Date) {
  await db.update(emailJobs)
    .set({ status: 'sent', lockedAt: null, completedAt: now })
    .where(eq(emailJobs.id, jobId))
}

export async function processNextEmailJob(
  now = new Date(),
  emailService: EmailService = mailSender,
  onlyJobId?: string,
): Promise<boolean> {
  const job = await claimNextJob(now, onlyJobId)
  if (!job) return false

  const details = await loadBookingDetails(job.bookingId)
  if (!details || details.status !== 'APPROUVEE' || (job.type === 'reminder' && details.debut <= now)) {
    await markComplete(job.id, now)
    return true
  }

  try {
    const message = job.type === 'confirmation'
      ? createBookingConfirmationEmail(details, CAMPUS_TIMEZONE)
      : createBookingReminderEmail(details, CAMPUS_TIMEZONE)
    await emailService.send(details.email, message.subject, message.text, message.html)
    await markComplete(job.id, now)
  } catch {
    const isFinalAttempt = job.attempts >= MAX_ATTEMPTS
    const delayMs = Math.min(60_000, 1_000 * (2 ** Math.max(0, job.attempts - 1)))
    await db.update(emailJobs)
      .set({
        status: isFinalAttempt ? 'failed' : 'pending',
        availableAt: new Date(now.getTime() + delayMs),
        lockedAt: null,
      })
      .where(eq(emailJobs.id, job.id))
    console.warn('Échec de traitement d’un courriel SmartCampus.', {
      type: job.type,
      bookingId: job.bookingId,
      attempt: job.attempts,
      willRetry: !isFinalAttempt,
    })
  }
  return true
}

let workerStarted = false
let workerRunning = false

async function drainEmailJobs(): Promise<void> {
  if (workerRunning) return
  workerRunning = true
  try {
    for (let processed = 0; processed < 50; processed += 1) {
      if (!await processNextEmailJob()) break
    }
  } catch {
    console.error('La file de courriels SmartCampus est momentanément indisponible.')
  } finally {
    workerRunning = false
  }
}

export function startEmailWorker(): void {
  if (workerStarted) return
  workerStarted = true
  requestEvents.on(BOOKING_APPROVED_EVENT, () => { void drainEmailJobs() })
  const interval = setInterval(() => { void drainEmailJobs() }, POLL_INTERVAL_MS)
  interval.unref()
  void drainEmailJobs()
}
