import { Hono } from 'hono'
import { z } from 'zod'
import { requireRole, type Role } from '../auth/permissions.js'
import { requireSession, type AuthUser } from '../auth/sessionMiddleware.js'
import * as adminRequestRepository from './adminRequestRepository.js'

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

export const adminRoutes = new Hono<{ Variables: { user: AuthUser } }>()

adminRoutes.use('*', requireSession)
adminRoutes.use('*', requireRole('admin'))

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
  const { items, total } = await adminRequestRepository.findPendingRequests({
    ...pagination,
    roomId: salle,
    role: role as Role | undefined,
  })

  return c.json({
    items,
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
