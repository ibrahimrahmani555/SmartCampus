import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'
import LoginView from '../views/LoginView.vue'
import DashboardView from '../views/DashboardView.vue'
import ForgotPasswordView from '../views/ForgotPasswordView.vue'
import ResetPasswordView from '../views/ResetPasswordView.vue'
import RoomsView from '../views/RoomsView.vue'
import WeekCalendar from '../views/WeekCalendar.vue'
import BookingRequestView from '../views/BookingRequestView.vue'
import MyBookingsView from '../views/MyBookingsView.vue'
import WeeklySeriesBookingView from '../views/WeeklySeriesBookingView.vue'
import PendingRequestsView from '../views/PendingRequestsView.vue'
import TreatedRequestsView from '../views/TreatedRequestsView.vue'
import AdminRoomsView from '../views/AdminRoomsView.vue'
import SecurityJournalView from '../views/SecurityJournalView.vue'
import AdminUsersView from '../views/AdminUsersView.vue'
import { h } from 'vue'
import { useAuth, type Permission } from '../composables/useAuth'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: LoginView,
    },
    { path: '/forgot-password', name: 'forgot-password', component: ForgotPasswordView },
    { path: '/reset-password', name: 'reset-password', component: ResetPasswordView },
    {
      path: '/',
      name: 'home',
      component: HomeView,
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: DashboardView,
      meta: { requiresAuth: true, permission: 'rooms:read' as Permission },
    },
    {
      path: '/rooms',
      name: 'rooms',
      component: RoomsView,
      meta: { requiresAuth: true, permission: 'rooms:read' as Permission },
    },
    {
      path: '/rooms/:id/calendar',
      name: 'room-calendar',
      component: WeekCalendar,
      meta: { requiresAuth: true, permission: 'availability:read' as Permission },
    },
    {
      path: '/bookings/new',
      name: 'booking-new',
      component: BookingRequestView,
      meta: { requiresAuth: true, permission: 'rooms:read' as Permission },
    },
    {
      path: '/bookings/me',
      name: 'my-bookings',
      component: MyBookingsView,
      meta: { requiresAuth: true, permission: 'rooms:read' as Permission },
    },
    {
      path: '/bookings/series/new',
      name: 'booking-series-new',
      component: WeeklySeriesBookingView,
      meta: { requiresAuth: true, permission: 'bookings:series' as Permission },
    },
    {
      path: '/admin/requests',
      name: 'admin-pending-requests',
      component: PendingRequestsView,
      meta: { requiresAuth: true, permission: 'requests:read' as Permission },
    },
    { path: '/admin/requests/traitees', name: 'admin-treated-requests', component: TreatedRequestsView, meta: { requiresAuth: true, permission: 'requests:read' as Permission } },
    { path: '/admin/rooms', name: 'admin-rooms', component: AdminRoomsView, meta: { requiresAuth: true, permission: 'rooms:manage' as Permission } },
    { path: '/admin/journal-securite', name: 'admin-security-journal', component: SecurityJournalView, meta: { requiresAuth: true, permission: 'requests:read' as Permission } },
    { path: '/admin/users', name: 'admin-users', component: AdminUsersView, meta: { requiresAuth: true, permission: 'users:manage' as Permission } },
    {
      path: '/access-denied',
      name: 'access-denied',
      component: { render: () => h('main', 'Accès refusé.') },
    },
  ],
})

router.beforeEach(async (to) => {
  if (to.meta.requiresAuth !== true) return true
  try {
    const auth = useAuth()
    const user = await auth.refresh()
    if (!user) return { name: 'login' }
    return to.meta.permission && !auth.can(to.meta.permission as Permission)
      ? { name: 'access-denied' }
      : true
  } catch {
    return { name: 'login' }
  }
})

export default router
