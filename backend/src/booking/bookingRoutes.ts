import { Hono } from 'hono'
import { z } from 'zod'
import { requirePermission } from '../auth/permissions.js'
import { requireSession, type AuthUser } from '../auth/sessionMiddleware.js'
import { roomAvailabilityService, campusDateTimeToUtc } from '../room/roomAvailabilityService.js'
import * as roomService from '../room/roomService.js'
import * as bookingRepository from './bookingRepository.js'
import {
  previewWeeklySeries,
  selectWeeklyOccurrences,
  WeeklySeriesInputError,
  type WeeklySeriesInput,
} from './bookingSeriesService.js'

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'INVALID_DATE')
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, 'INVALID_DATE')

const timeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'INVALID_TIME')
const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
})

const createBookingSchema = z.object({
  roomId: z.uuid('INVALID_ROOM'),
  date: dateSchema,
  start: timeSchema,
  end: timeSchema,
  motif: z.string().trim().min(1, 'REQUIRED'),
}).strict()
const weeklySeriesSchema = z.object({
  roomId: z.uuid('INVALID_ROOM'),
  dayOfWeek: z.number().int().min(1).max(7),
  start: timeSchema,
  end: timeSchema,
  dateDebut: dateSchema,
  dateFin: dateSchema,
  motif: z.string().trim().min(1, 'REQUIRED'),
}).strict()
const createWeeklySeriesSchema = weeklySeriesSchema.extend({
  selectedDebuts: z.array(z.string().datetime()).max(32),
}).strict()

function validationErrors(error: z.ZodError) {
  return Object.fromEntries(
    error.issues.flatMap((issue) => {
      const field = issue.path[0]
      return typeof field === 'string' ? [[field, issue.message]] : []
    }),
  )
}

function seriesInputErrorResponse(error: WeeklySeriesInputError) {
  return {
    code: error.code,
    message: error.message,
    fieldErrors: { [error.field]: error.code },
  }
}

function roomHoursProblem(room: Awaited<ReturnType<typeof roomService.getRoom>>, date: string, start: string, end: string) {
  if (!room) return { code: 'ROOM_NOT_FOUND', message: 'Salle introuvable ou inactive.' }
  if ((new Date(`${date}T00:00:00Z`).getUTCDay() || 7) in room.openingHours) {
    const day = room.openingHours[String(new Date(`${date}T00:00:00Z`).getUTCDay() || 7)]
    if (!day || start < day.open || end > day.close) return { code: 'ROOM_CLOSED', message: 'Ce créneau est en dehors des horaires d’ouverture de la salle.' }
  }
  if ((campusDateTimeToUtc(date, end).getTime() - campusDateTimeToUtc(date, start).getTime()) > room.maxDurationMinutes * 60_000) {
    return { code: 'BOOKING_TOO_LONG', message: `La durée maximale de réservation pour cette salle est de ${room.maxDurationMinutes} minutes.` }
  }
  return undefined
}

function parseWeeklySeries(body: unknown):
  | { success: true; data: WeeklySeriesInput }
  | { success: false; response: { code: string; message: string; fieldErrors: Record<string, string> } } {
  const parsed = weeklySeriesSchema.safeParse(body)
  if (!parsed.success) {
    return {
      success: false,
      response: {
        code: 'INVALID_BOOKING_SERIES',
        message: 'Vérifiez les informations de la série.',
        fieldErrors: validationErrors(parsed.error),
      },
    }
  }
  return { success: true, data: parsed.data }
}

export const bookingRoutes = new Hono<{ Variables: { user: AuthUser } }>()

bookingRoutes.use('*', requireSession)

bookingRoutes.get('/me', async (c) => {
  const parsed = paginationSchema.safeParse({
    page: c.req.query('page'),
    pageSize: c.req.query('pageSize'),
  })
  if (!parsed.success) {
    return c.json({
      code: 'INVALID_PAGINATION',
      message: 'Les paramètres de pagination sont invalides.',
    }, 400)
  }

  const { page, pageSize } = parsed.data
  const { items, total } = await bookingRepository.findPageByUserId(c.get('user').id, page, pageSize)
  return c.json({
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
  })
})

bookingRoutes.post('/series/preview', requirePermission('bookings:series'), async (c) => {
  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return c.json({
      code: 'INVALID_BOOKING_SERIES',
      message: 'Données de série invalides.',
      fieldErrors: {},
    }, 400)
  }
  const parsed = parseWeeklySeries(body)
  if (!parsed.success) return c.json(parsed.response, 400)

  const room = await roomService.getRoom(parsed.data.roomId)
  if (!room) {
    return c.json({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable ou inactive.' }, 404)
  }

  try {
    const occurrences = await previewWeeklySeries({ ...parsed.data, maxDurationMinutes: room.maxDurationMinutes, openingHours: room.openingHours })
    return c.json({
      occurrences: occurrences.map((occurrence) => ({
        debut: occurrence.debut.toISOString(),
        fin: occurrence.fin.toISOString(),
        enConflit: occurrence.enConflit,
        raison: occurrence.raison,
      })),
    })
  } catch (error) {
    if (error instanceof WeeklySeriesInputError) {
      return c.json(seriesInputErrorResponse(error), 422)
    }
    throw error
  }
})

bookingRoutes.post('/series', requirePermission('bookings:series'), async (c) => {
  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return c.json({
      code: 'INVALID_BOOKING_SERIES',
      message: 'Données de série invalides.',
      fieldErrors: {},
    }, 400)
  }
  const parsed = createWeeklySeriesSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({
      code: 'INVALID_BOOKING_SERIES',
      message: 'Vérifiez les informations de la série.',
      fieldErrors: validationErrors(parsed.error),
    }, 400)
  }
  const { selectedDebuts, ...seriesInput } = parsed.data
  const room = await roomService.getRoom(parsed.data.roomId)
  if (!room) return c.json({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable ou inactive.' }, 404)
  const roomSeriesInput = { ...seriesInput, maxDurationMinutes: room.maxDurationMinutes, openingHours: room.openingHours }

  try {
    const occurrences = selectWeeklyOccurrences(roomSeriesInput, selectedDebuts)
    const bookings = await bookingRepository.createWeeklyBookingSeries(
      occurrences.map(({ debut, fin }) => ({
        userId: c.get('user').id,
        roomId: parsed.data.roomId,
        debut,
        fin,
        motif: parsed.data.motif,
      })),
    )
    return c.json({
      serieId: bookings[0].serieId,
      items: bookings.map(({ id, debut, fin, statut, serieId }) => ({
        id,
        debut: debut.toISOString(),
        fin: fin.toISOString(),
        statut,
        serieId,
      })),
    }, 201)
  } catch (error) {
    if (error instanceof WeeklySeriesInputError) {
      return c.json(seriesInputErrorResponse(error), 422)
    }
    if (error instanceof bookingRepository.BookingRoomUnavailableError) {
      return c.json({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable ou inactive.' }, 404)
    }
    if (error instanceof bookingRepository.BookingSeriesConflictError) {
      return c.json({
        code: 'BOOKING_SERIES_CONFLICT',
        message: 'Au moins une occurrence est en conflit ou dans une période de fermeture; aucune réservation n’a été créée.',
        occurrences: error.conflicts.map(({ debut, fin, reason }) => ({
          debut: debut.toISOString(),
          fin: fin.toISOString(),
          enConflit: true,
          raison: reason,
        })),
      }, 409)
    }
    throw error
  }
})

bookingRoutes.patch('/series/:serieId/cancel', requirePermission('bookings:series'), async (c) => {
  const parsedId = z.uuid().safeParse(c.req.param('serieId'))
  if (!parsedId.success) {
    return c.json({ code: 'BOOKING_SERIES_NOT_FOUND', message: 'Série introuvable.' }, 404)
  }

  try {
    const result = await bookingRepository.cancelBookingSeries(parsedId.data, c.get('user').id)
    return c.json({
      serieId: parsedId.data,
      cancelledCount: result.cancelledCount,
      startedCount: result.startedCount,
    })
  } catch (error) {
    if (error instanceof bookingRepository.BookingSeriesNotFoundError) {
      return c.json({ code: 'BOOKING_SERIES_NOT_FOUND', message: 'Série introuvable.' }, 404)
    }
    throw error
  }
})

bookingRoutes.patch('/:id/cancel', async (c) => {
  const parsedId = z.uuid().safeParse(c.req.param('id'))
  if (!parsedId.success) {
    return c.json({ code: 'BOOKING_NOT_FOUND', message: 'Réservation introuvable.' }, 404)
  }

  try {
    const booking = await bookingRepository.cancelBooking(parsedId.data, c.get('user').id)
    return c.json({ id: booking.id, statut: booking.statut })
  } catch (error) {
    if (error instanceof bookingRepository.BookingCancellationNotFoundError) {
      return c.json({ code: 'BOOKING_NOT_FOUND', message: 'Réservation introuvable.' }, 404)
    }
    if (error instanceof bookingRepository.BookingAlreadyStartedError) {
      return c.json({
        code: 'BOOKING_ALREADY_STARTED',
        message: 'Cette réservation a déjà commencé et ne peut plus être annulée.',
      }, 409)
    }
    if (error instanceof bookingRepository.BookingCancellationNotAllowedError) {
      return c.json({
        code: 'BOOKING_NOT_CANCELLABLE',
        message: 'Cette réservation ne peut plus être annulée.',
      }, 409)
    }
    throw error
  }
})

bookingRoutes.patch('/:id', async (c) => {
  const parsedId = z.uuid().safeParse(c.req.param('id'))
  if (!parsedId.success) {
    return c.json({ code: 'BOOKING_NOT_FOUND', message: 'Réservation introuvable.' }, 404)
  }

  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return c.json({
      code: 'INVALID_BOOKING_DATA',
      message: 'Données de réservation invalides.',
      fieldErrors: {},
    }, 400)
  }

  const parsed = createBookingSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({
      code: 'INVALID_BOOKING_DATA',
      message: 'Vérifiez les informations de réservation.',
      fieldErrors: validationErrors(parsed.error),
    }, 400)
  }

  const { roomId, date, start, end, motif } = parsed.data
  const room = await roomService.getRoom(roomId)
  if (!room) {
    return c.json({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable ou inactive.' }, 404)
  }

  const debut = campusDateTimeToUtc(date, start)
  const fin = campusDateTimeToUtc(date, end)
  if (fin <= debut) {
    return c.json({
      code: 'INVALID_BOOKING_PERIOD',
      message: 'La fin doit être postérieure au début.',
      fieldErrors: { end: 'END_AFTER_START' },
    }, 422)
  }
  if (debut <= new Date()) {
    return c.json({
      code: 'BOOKING_IN_PAST',
      message: 'Le créneau doit commencer dans le futur.',
      fieldErrors: { date: 'FUTURE_SLOT', start: 'FUTURE_SLOT' },
    }, 422)
  }
  const roomProblem = roomHoursProblem(room, date, start, end)
  if (roomProblem?.code === 'ROOM_CLOSED') {
    return c.json({ code: roomProblem.code, message: roomProblem.message, fieldErrors: { roomId: 'ROOM_CLOSED' } }, 409)
  }
  if (roomProblem) {
    return c.json({
      code: roomProblem.code,
      message: roomProblem.message,
      fieldErrors: { end: 'MAX_DURATION' },
    }, 422)
  }

  const availability = await roomAvailabilityService.availability(date, start, end)
  if (availability.find((candidate) => candidate.roomId === roomId)?.status === 'closed') {
    return c.json({
      code: 'ROOM_CLOSED',
      message: 'Cette salle est fermée sur ce créneau.',
      fieldErrors: { roomId: 'ROOM_CLOSED' },
    }, 409)
  }

  try {
    const booking = await bookingRepository.updateBooking(
      parsedId.data,
      c.get('user').id,
      { roomId, debut, fin, motif },
    )
    return c.json({
      id: booking.id,
      statut: booking.statut,
      modificationEnAttente: booking.proposedDebut !== null,
    })
  } catch (error) {
    if (error instanceof bookingRepository.BookingEditNotFoundError) {
      return c.json({ code: 'BOOKING_NOT_FOUND', message: 'Réservation introuvable.' }, 404)
    }
    if (error instanceof bookingRepository.BookingEditAlreadyStartedError) {
      return c.json({
        code: 'BOOKING_ALREADY_STARTED',
        message: 'Le créneau a déjà commencé, la réservation ne peut plus être modifiée.',
      }, 409)
    }
    if (error instanceof bookingRepository.BookingEditNotAllowedError) {
      return c.json({
        code: 'BOOKING_NOT_EDITABLE',
        message: 'Cette réservation ne peut pas être modifiée.',
      }, 409)
    }
    if (error instanceof bookingRepository.BookingConflictError) {
      return c.json({
        code: 'BOOKING_CONFLICT',
        message: 'La salle est déjà réservée sur ce créneau.',
      }, 409)
    }
    if (error instanceof bookingRepository.BookingRoomUnavailableError) {
      return c.json({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable ou inactive.' }, 404)
    }
    throw error
  }
})

bookingRoutes.post('/', async (c) => {
  let body: unknown
  try {
    body = await c.req.json()
  } catch {
    return c.json({
      code: 'INVALID_BOOKING_DATA',
      message: 'Données de réservation invalides.',
      fieldErrors: {},
    }, 400)
  }

  const parsed = createBookingSchema.safeParse(body)
  if (!parsed.success) {
    return c.json({
      code: 'INVALID_BOOKING_DATA',
      message: 'Vérifiez les informations de réservation.',
      fieldErrors: validationErrors(parsed.error),
    }, 400)
  }

  const { roomId, date, start, end, motif } = parsed.data
  const room = await roomService.getRoom(roomId)
  if (!room) {
    return c.json({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable ou inactive.' }, 404)
  }

  const debut = campusDateTimeToUtc(date, start)
  const fin = campusDateTimeToUtc(date, end)
  if (fin <= debut) {
    return c.json({
      code: 'INVALID_BOOKING_PERIOD',
      message: 'La fin doit être postérieure au début.',
      fieldErrors: { end: 'END_AFTER_START' },
    }, 422)
  }
  if (debut <= new Date()) {
    return c.json({
      code: 'BOOKING_IN_PAST',
      message: 'Le créneau doit commencer dans le futur.',
      fieldErrors: { date: 'FUTURE_SLOT', start: 'FUTURE_SLOT' },
    }, 422)
  }
  const roomProblem = roomHoursProblem(room, date, start, end)
  if (roomProblem?.code === 'ROOM_CLOSED') {
    return c.json({ code: roomProblem.code, message: roomProblem.message, fieldErrors: { roomId: 'ROOM_CLOSED' } }, 409)
  }
  if (roomProblem) {
    return c.json({
      code: roomProblem.code,
      message: roomProblem.message,
      fieldErrors: { end: 'MAX_DURATION' },
    }, 422)
  }

  const availability = await roomAvailabilityService.availability(date, start, end)
  if (availability.find((candidate) => candidate.roomId === roomId)?.status === 'closed') {
    return c.json({
      code: 'ROOM_CLOSED',
      message: 'Cette salle est fermée sur ce créneau.',
      fieldErrors: { roomId: 'ROOM_CLOSED' },
    }, 409)
  }

  try {
    const booking = await bookingRepository.createPendingBooking({
      userId: c.get('user').id,
      roomId,
      debut,
      fin,
      motif,
    })
    return c.json({ id: booking.id, statut: booking.statut }, 201)
  } catch (error) {
    if (error instanceof bookingRepository.BookingConflictError) {
      return c.json({
        code: 'BOOKING_CONFLICT',
        message: 'La salle est déjà réservée sur ce créneau.',
      }, 409)
    }
    if (error instanceof bookingRepository.BookingRoomUnavailableError) {
      return c.json({ code: 'ROOM_NOT_FOUND', message: 'Salle introuvable ou inactive.' }, 404)
    }
    throw error
  }
})
