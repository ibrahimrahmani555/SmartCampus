import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DashboardView from './DashboardView.vue'

vi.mock('../components/AppSidebar.vue', () => ({ default: { template: '<aside />' } }))
const originalFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = originalFetch })

const personal = { name: 'Amine', counters: { pending: 0, upcomingApproved: 0, refused: 0 }, nextBooking: null, decisions: [], favorites: [] }
describe('DashboardView', () => {
  it.each(['student', 'staff'] as const)('renders the %s dashboard from the server role', async (role) => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ role, ...personal, ...(role === 'staff' ? { recurring: { seriesCount: 0, next: null }, week: [] } : {}) }) }) as typeof fetch
    const wrapper = mount(DashboardView, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } })
    await flushPromises()
    expect(wrapper.text()).toContain('Bonjour Amine')
    expect(wrapper.text()).toContain(role === 'staff' ? 'Planning de la semaine' : 'Prochaine réservation')
  })
  it('renders only the administrator dashboard for the administrator role', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ role: 'admin', name: 'Admin', data: { pending: { count: 2, oldest: [] }, conflicts: 0, decisionsToday: { approved: 0, refused: 0 }, campus: { activeRooms: 4, occupancyPercent: 20, topRooms: [] }, rooms: { closedNow: [], disabled: 0 }, accounts: { total: 9, byRole: { student: 8, admin: 1 }, disabled: 0 }, security: { last24Hours: 0, recent: [] } } }) }) as typeof fetch
    const wrapper = mount(DashboardView, { global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } })
    await flushPromises()
    expect(wrapper.text()).toContain('Demandes en attente')
    expect(wrapper.text()).toContain('20 %')
    expect(wrapper.text()).not.toContain('Mes demandes')
  })
  it('offers a retry message after a failed request', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 }) as typeof fetch
    const wrapper = mount(DashboardView)
    await flushPromises()
    expect(wrapper.text()).toContain('Réessayer')
  })
})
