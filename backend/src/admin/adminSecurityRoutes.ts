import { Hono } from 'hono'
import { z } from 'zod'
import { campusDateTimeToUtc } from '../room/roomAvailabilityService.js'
import * as securityEventRepository from '../auth/securityEventRepository.js'

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
})

const querySchema = z.object({
  dateDebut: dateSchema.optional(),
  dateFin: dateSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
}).superRefine((value, context) => {
  if (value.dateDebut && value.dateFin && value.dateFin < value.dateDebut) {
    context.addIssue({ code: 'custom', path: ['dateFin'], message: 'La date de fin doit suivre la date de début.' })
  }
})

function addDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export const adminSecurityRoutes = new Hono()

adminSecurityRoutes.get('/', async (c) => {
  c.header('Cache-Control', 'no-store')
  const parsed = querySchema.safeParse(c.req.query())
  if (!parsed.success) {
    return c.json({ code: 'INVALID_SECURITY_LOG_FILTERS', message: 'Vérifiez les dates et la pagination.' }, 400)
  }
  const { dateDebut, dateFin, page, pageSize } = parsed.data
  const result = await securityEventRepository.findSecurityEvents({
    from: dateDebut ? campusDateTimeToUtc(dateDebut, '00:00') : undefined,
    toExclusive: dateFin ? campusDateTimeToUtc(addDays(dateFin, 1), '00:00') : undefined,
    page,
    pageSize,
  })
  return c.json({
    items: result.items.map((event) => ({
      id: event.id,
      dateHeure: event.createdAt.toISOString(),
      email: event.email,
      echecsConsecutifs: event.consecutiveFailures,
    })),
    pagination: {
      page,
      pageSize,
      total: result.total,
      totalPages: Math.ceil(result.total / pageSize),
    },
  })
})
