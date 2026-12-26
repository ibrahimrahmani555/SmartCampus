import { and, asc, eq, isNull, lt, lte, or, sql } from 'drizzle-orm'
import { db } from '../db/index.js'
import { bookings, emailJobs, rooms, users } from '../db/schema.js'
import { CAMPUS_TIMEZONE } from '../room/roomAvailabilityService.js'
import { EmailDeliveryError, mailSender, type EmailService } from '../auth/mailSender.js'
import { BOOKING_APPROVED_EVENT, requestEvents } from './requestEvents.js'
import { createBookingConfirmationEmail, createBookingReminderEmail } from './bookingEmailTemplates.js'

const REMINDER_LEAD_TIME_MS = 60 * 60_000
const MAX_ATTEMPTS = 5
const STALE_LOCK_MS = 5 * 60_000
const POLL_INTERVAL_MS = 60_000

type DatabaseTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

export async function enqueueBookingEmails(
  tx: DatabaseTransaction,
  booking: { id: string; debut: Date },
  approvedAt: Date,
): Promise<void> {
  await tx.insert(emailJobs).values([
    { bookingId: booking.id, type: 'confirmation', availableAt: approvedAt },
    { bookingId: booking.id, type: 'reminder', availableAt: new Date(Math.max(approvedAt.getTime(), booking.debut.getTime() - REMINDER_LEAD_TIME_MS)) },
  ]).onConflictDoUpdate({
    target: [emailJobs.bookingId, emailJobs.type],
    set: { availableAt: sql`excluded.available_at`, status: 'pending', attempts: 0, lockedAt: null, completedAt: null },
  })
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
      confirmationEnvoyeeAt: bookings.confirmationEnvoyeeAt,
      rappelEnvoyeAt: bookings.rappelEnvoyeAt,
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

async function claimBookingEmail(job: typeof emailJobs.$inferSelect, details: NonNullable<Awaited<ReturnType<typeof loadBookingDetails>>>, now: Date) {
  const confirmation = job.type === 'confirmation'
  const marker = confirmation ? bookings.confirmationEnvoyeeAt : bookings.rappelEnvoyeAt
  const [claimed] = await db.update(bookings)
    .set(confirmation ? { confirmationEnvoyeeAt: now } : { rappelEnvoyeAt: now })
    .where(and(
      eq(bookings.id, job.bookingId),
      eq(bookings.statut, 'APPROUVEE'),
      isNull(marker),
      eq(bookings.debut, details.debut),
      eq(bookings.fin, details.fin),
    ))
    .returning({ id: bookings.id })
  return Boolean(claimed)
}

async function clearBookingEmailClaim(job: typeof emailJobs.$inferSelect, now: Date) {
  const confirmation = job.type === 'confirmation'
  const marker = confirmation ? bookings.confirmationEnvoyeeAt : bookings.rappelEnvoyeAt
  await db.update(bookings)
    .set(confirmation ? { confirmationEnvoyeeAt: null } : { rappelEnvoyeAt: null })
    .where(and(eq(bookings.id, job.bookingId), eq(marker, now)))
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

  if (job.type === 'reminder' && details.debut.getTime() - now.getTime() > REMINDER_LEAD_TIME_MS) {
    await db.update(emailJobs).set({
      status: 'pending', availableAt: new Date(details.debut.getTime() - REMINDER_LEAD_TIME_MS), attempts: 0, lockedAt: null,
    }).where(eq(emailJobs.id, job.id))
    return true
  }

  if (!await claimBookingEmail(job, details, now)) {
    await markComplete(job.id, now)
    return true
  }

  let message: ReturnType<typeof createBookingConfirmationEmail>
  try {
    message = job.type === 'confirmation'
      ? createBookingConfirmationEmail(details, CAMPUS_TIMEZONE)
      : createBookingReminderEmail(details, CAMPUS_TIMEZONE)
    await emailService.send(details.email, message.subject, message.text, message.html)
  } catch (error) {
    if (!(error instanceof EmailDeliveryError) || error.outcome !== 'rejected') {
      await db.update(emailJobs).set({ status: 'failed', lockedAt: null, completedAt: now }).where(eq(emailJobs.id, job.id))
      console.warn('Échec ambigu d’un courriel SmartCampus ; nouvel essai arrêté pour éviter un doublon.', { type: job.type, bookingId: job.bookingId })
      return true
    }
    await clearBookingEmailClaim(job, now)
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
    return true
  }
  await markComplete(job.id, now)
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
