import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { requireAdministrator } from '../auth/permissions.js'
import { requireSession, type AuthUser } from '../auth/sessionMiddleware.js'
import * as bookingRepository from '../booking/bookingRepository.js'
import {
  RequestAdministratorRequiredError,
  RequestAlreadyProcessedError,
  RequestNotFoundError,
  RequestRejectionReasonRequiredError,
  approve,
  reject,
} from '../booking/requestService.js'
import * as adminRequestRepository from './adminRequestRepository.js'
import { adminRoomRoutes } from './adminRoomRoutes.js'
import { adminSecurityRoutes } from './adminSecurityRoutes.js'
import { adminUserRoutes } from './adminUserRoutes.js'

const dateSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  })

const requestsQuerySchema = z.object({
  statut: z.literal('EN_ATTENTE').default('EN_ATTENTE'),
  salle: z.uuid().optional(),
  date: dateSchema.optional(),
  role: z.enum(['student', 'staff', 'admin']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
})

const rejectionBodySchema = z.object({
  motif: z.string().trim().min(5, 'Le motif du refus doit contenir au moins 5 caractères.'),
})
const treatedRequestsQuerySchema = z.object({
  statut: z.enum(['APPROUVEE', 'REFUSEE']).optional(),
  salle: z.uuid().optional(),
  date: dateSchema.optional(),
  role: z.enum(['student', 'staff', 'admin']).optional(),
  administrateur: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
})

export const adminRoutes = new Hono<{ Variables: { user: AuthUser } }>()

adminRoutes.use('*', requireSession)
adminRoutes.use('*', requireAdministrator)
adminRoutes.route('/rooms', adminRoomRoutes)
adminRoutes.route('/journal-securite', adminSecurityRoutes)
adminRoutes.route('/users', adminUserRoutes)

function invalidRejectionReason(c: Context<{ Variables: { user: AuthUser } }>) {
  return c.json({
    code: 'INVALID_REJECTION_REASON',
    message: 'Le motif du refus doit contenir au moins 5 caractères.',
  }, 422)
}

adminRoutes.get('/requests', async (c) => {
  c.header('Cache-Control', 'no-store')
  const parsed = requestsQuerySchema.safeParse(c.req.query())
  if (!parsed.success) {
    return c.json({
      code: 'INVALID_REQUEST_FILTERS',
      message: 'Vérifiez les filtres et la pagination.',
    }, 400)
  }

  const { statut: _statut, salle, role, ...pagination } = parsed.data
  const { items: requestItems, total } = await adminRequestRepository.findPendingRequests({
    ...pagination,
    roomId: salle,
    role,
  })

  return c.json({
    items: requestItems,
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.ceil(total / pagination.pageSize),
    },
  })
})

adminRoutes.get('/requests/count', async (c) => {
  c.header('Cache-Control', 'no-store')
  const pendingCount = await adminRequestRepository.countPendingRequests()
  return c.json({ pendingCount })
})

adminRoutes.get('/requests/traitees', async (c) => {
  c.header('Cache-Control', 'no-store')
  const parsed = treatedRequestsQuerySchema.safeParse(c.req.query())
  if (!parsed.success) {
    return c.json({ code: 'INVALID_REQUEST_FILTERS', message: 'Vérifiez les filtres et la pagination.' }, 400)
  }
  const { statut, salle, role, administrateur, ...pagination } = parsed.data
  const { items, total } = await adminRequestRepository.findTreatedRequests({
    ...pagination, status: statut, roomId: salle, role, administrator: administrateur,
  })
  return c.json({ items, pagination: { ...pagination, total, totalPages: Math.ceil(total / pagination.pageSize) } })
})

adminRoutes.patch('/requests/:id/approve', async (c) => {
  const parsedId = z.uuid().safeParse(c.req.param('id'))
  if (!parsedId.success) {
    return c.json({ code: 'REQUEST_NOT_FOUND', message: 'Cette demande est introuvable.' }, 404)
  }

  try {
    const booking = await approve(parsedId.data, c.get('user').id)
    return c.json({ id: booking.id, statut: booking.statut })
  } catch (error) {
    if (error instanceof RequestNotFoundError) {
      return c.json({ code: 'REQUEST_NOT_FOUND', message: error.message }, 404)
    }
    if (error instanceof RequestAlreadyProcessedError) {
      return c.json({ code: 'REQUEST_ALREADY_PROCESSED', message: error.message }, 409)
    }
    if (error instanceof bookingRepository.BookingConflictError) {
      return c.json({
        code: 'BOOKING_CONFLICT',
        message: 'Ce créneau est déjà réservé par une réservation approuvée.',
      }, 409)
    }
    if (error instanceof RequestAdministratorRequiredError) {
      return c.json({ code: 'FORBIDDEN', message: 'Accès refusé.' }, 403)
    }
    throw error
  }
})

adminRoutes.patch('/requests/:id/reject', async (c) => {
  const parsedId = z.uuid().safeParse(c.req.param('id'))
  if (!parsedId.success) {
    return c.json({ code: 'REQUEST_NOT_FOUND', message: 'Cette demande est introuvable.' }, 404)
  }

  let body: unknown
  try {
    body = await c.req.json()
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return invalidRejectionReason(c)
  }

  const parsedBody = rejectionBodySchema.safeParse(body)
  if (!parsedBody.success) return invalidRejectionReason(c)

  try {
    const booking = await reject(parsedId.data, c.get('user').id, parsedBody.data.motif)
    return c.json({ id: booking.id, statut: booking.statut })
  } catch (error) {
    if (error instanceof RequestNotFoundError) {
      return c.json({ code: 'REQUEST_NOT_FOUND', message: error.message }, 404)
    }
    if (error instanceof RequestAlreadyProcessedError) {
      return c.json({ code: 'REQUEST_ALREADY_PROCESSED', message: error.message }, 409)
    }
    if (error instanceof RequestAdministratorRequiredError) {
      return c.json({ code: 'FORBIDDEN', message: 'Accès refusé.' }, 403)
    }
    if (error instanceof RequestRejectionReasonRequiredError) {
      return invalidRejectionReason(c)
    }
    throw error
  }
})
