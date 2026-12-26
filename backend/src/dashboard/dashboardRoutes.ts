import { Hono } from 'hono'
import { requireSession } from '../auth/sessionMiddleware.js'
import { CAMPUS_TIMEZONE, campusDateTimeToUtc } from '../room/roomAvailabilityService.js'
import * as dashboardRepository from './dashboardRepository.js'

const adminCache = new Map<string, { expiresAt: number; value: unknown }>()
const CACHE_MS = 45_000

function campusDate(date: Date) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: CAMPUS_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function addDays(value: string, days: number) {
  const date = new Date(`${value}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export const dashboardRoutes = new Hono()
dashboardRoutes.get('/', requireSession, async (c) => {
  c.header('Cache-Control', 'no-store')
  const user = c.get('user')
  const now = new Date()
  const today = campusDate(now)
  const dayStart = campusDateTimeToUtc(today, '00:00')
  const dayEnd = campusDateTimeToUtc(addDays(today, 1), '00:00')
  const weekDate = new Date(`${today}T00:00:00.000Z`)
  const mondayOffset = (weekDate.getUTCDay() + 6) % 7
  const weekStartDate = addDays(today, -mondayOffset)
  const weekStart = campusDateTimeToUtc(weekStartDate, '00:00')
  const weekEndCampus = campusDateTimeToUtc(addDays(weekStartDate, 7), '00:00')
  const weekEnd = new Date(now.getTime() + 7 * 24 * 60 * 60_000)
  if (user.role === 'admin') {
    const cached = adminCache.get('admin')
    let statistics = cached && cached.expiresAt > Date.now() ? cached.value : undefined
    if (!statistics) {
      statistics = await dashboardRepository.findAdminSummary(now, dayStart, dayEnd, weekStart, weekEndCampus, new Date(now.getTime() - 30 * 24 * 60 * 60_000))
      adminCache.set('admin', { expiresAt: Date.now() + CACHE_MS, value: statistics })
    }
    return c.json({ role: 'admin', name: await dashboardRepository.findDisplayName(user.id), data: statistics })
  }
  const data = await dashboardRepository.findUserSummary(user.id, now, weekEnd)
  return c.json({ role: user.role, ...data })
})

export function clearDashboardCache() { adminCache.clear() }
