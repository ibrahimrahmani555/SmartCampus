import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MyBookingsView from './MyBookingsView.vue'

const mocks = vi.hoisted(() => ({ getMyBookings: vi.fn() }))
vi.mock('../services/bookings', () => ({ getMyBookings: mocks.getMyBookings }))
vi.mock('../components/AppSidebar.vue', () => ({ default: { template: '<aside />' } }))

const bookings = [
  {
    id: 'booking-pending',
    roomId: 'room-1',
    roomName: 'Salle Atlas',
    building: 'Bâtiment A',
    debut: '2026-12-20T09:00:00.000Z',
    fin: '2026-12-20T10:00:00.000Z',
    motif: 'Révision',
    statut: 'EN_ATTENTE' as const,
    motifRefus: null,
    createdAt: '2026-12-18T10:00:00.000Z',
  },
  {
    id: 'booking-refused',
    roomId: 'room-2',
    roomName: 'Salle Cèdre',
    building: 'Bâtiment B',
    debut: '2026-12-19T13:00:00.000Z',
    fin: '2026-12-19T14:00:00.000Z',
    motif: 'Atelier',
    statut: 'REFUSEE' as const,
    motifRefus: 'Salle indisponible',
    createdAt: '2026-12-18T10:00:00.000Z',
  },
  {
    id: 'booking-approved',
    roomId: 'room-3',
    roomName: 'Amphi Lumière',
    building: 'Bâtiment A',
    debut: '2026-12-21T09:00:00.000Z',
    fin: '2026-12-21T10:00:00.000Z',
    motif: 'Cours',
    statut: 'APPROUVEE' as const,
    motifRefus: null,
    createdAt: '2026-12-18T10:00:00.000Z',
  },
  {
    id: 'booking-cancelled',
    roomId: 'room-4',
    roomName: 'Salle Delta',
    building: 'Bâtiment B',
    debut: '2026-12-18T09:00:00.000Z',
    fin: '2026-12-18T10:00:00.000Z',
    motif: 'Atelier',
    statut: 'ANNULEE' as const,
    motifRefus: null,
    createdAt: '2026-12-18T10:00:00.000Z',
  },
]

function pageResult(items = bookings, page = 1, totalPages = 1) {
  return {
    items,
    pagination: { page, pageSize: 10, total: items.length, totalPages },
  }
}

describe('MyBookingsView', () => {
  beforeEach(() => {
    mocks.getMyBookings.mockReset().mockResolvedValue(pageResult())
  })

  function mountPage() {
    return mount(MyBookingsView, {
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    })
  }

  it('lists only the returned bookings with readable status badges and refusal reason', async () => {
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('Salle Atlas')
    expect(wrapper.text()).toContain('Salle Cèdre')
    expect(wrapper.find('.status-badge--en_attente').text()).toBe('En attente')
    expect(wrapper.find('.status-badge--approuvee').text()).toBe('Approuvée')
    expect(wrapper.find('.status-badge--refusee').text()).toBe('Refusée')
    expect(wrapper.find('.status-badge--annulee').text()).toBe('Annulée')
    expect(wrapper.text()).toContain('Salle indisponible')
  })

  it('loads the next page and displays page metadata', async () => {
    mocks.getMyBookings
      .mockResolvedValueOnce(pageResult(bookings, 1, 2))
      .mockResolvedValueOnce(pageResult([bookings[0]!], 2, 2))
    const wrapper = mountPage()
    await flushPromises()
    const nextButton = wrapper.findAll('button').find((button) => button.text() === 'Suivant')
    if (!nextButton) throw new Error('Next page button was not rendered.')
    await nextButton.trigger('click')
    await flushPromises()

    expect(mocks.getMyBookings).toHaveBeenNthCalledWith(2, 2)
    expect(wrapper.text()).toContain('Page 2 sur 2')
  })

  it('offers a request action when the user has no bookings', async () => {
    mocks.getMyBookings.mockResolvedValue(pageResult([]))
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('Vous n’avez pas encore de demande ou de réservation.')
    expect(wrapper.text()).toContain('Faire une demande')
    expect(wrapper.find('.bookings-table').exists()).toBe(false)
  })

  it('shows a retry action after a loading error', async () => {
    mocks.getMyBookings.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(pageResult())
    const wrapper = mountPage()
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('ne peuvent pas être chargées')

    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(mocks.getMyBookings).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Salle Atlas')
  })

  it('sets Arabic RTL language and labels', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await wrapper.get('.language-picker select').setValue('ar')

    expect(wrapper.get('main').attributes('lang')).toBe('ar')
    expect(wrapper.get('main').attributes('dir')).toBe('rtl')
    expect(wrapper.text()).toContain('طلباتي وحجوزاتي')
  })
})
