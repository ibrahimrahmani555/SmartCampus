import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MyBookingsView from './MyBookingsView.vue'

const mocks = vi.hoisted(() => ({
  getMyBookings: vi.fn(),
  cancelBooking: vi.fn(),
  cancelWeeklySeries: vi.fn(),
}))
vi.mock('../services/bookings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/bookings')>()
  return { ...actual, getMyBookings: mocks.getMyBookings, cancelBooking: mocks.cancelBooking }
})
vi.mock('../services/bookingSeries', () => ({ cancelWeeklySeries: mocks.cancelWeeklySeries }))
vi.mock('../components/AppSidebar.vue', () => ({ default: { template: '<aside />' } }))

function dateOffset(days: number, hour: number) {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() + days)
  date.setUTCHours(hour, 0, 0, 0)
  return date.toISOString()
}

const bookings = [
  {
    id: 'booking-pending',
    roomId: 'room-1',
    roomName: 'Salle Atlas',
    building: 'Bâtiment A',
    debut: dateOffset(2, 9),
    fin: dateOffset(2, 10),
    motif: 'Révision',
    statut: 'EN_ATTENTE' as const,
    motifRefus: null,
    serieId: 'series-1',
    proposedRoomId: null,
    proposedRoomName: null,
    proposedBuilding: null,
    proposedDebut: null,
    proposedFin: null,
    proposedMotif: null,
    createdAt: '2026-12-18T10:00:00.000Z',
  },
  {
    id: 'booking-refused',
    roomId: 'room-2',
    roomName: 'Salle Cèdre',
    building: 'Bâtiment B',
    debut: dateOffset(1, 13),
    fin: dateOffset(1, 14),
    motif: 'Atelier',
    statut: 'REFUSEE' as const,
    motifRefus: 'Salle indisponible',
    serieId: null,
    proposedRoomId: null,
    proposedRoomName: null,
    proposedBuilding: null,
    proposedDebut: null,
    proposedFin: null,
    proposedMotif: null,
    createdAt: '2026-12-18T10:00:00.000Z',
  },
  {
    id: 'booking-approved',
    roomId: 'room-3',
    roomName: 'Amphi Lumière',
    building: 'Bâtiment A',
    debut: dateOffset(3, 9),
    fin: dateOffset(3, 10),
    motif: 'Cours',
    statut: 'APPROUVEE' as const,
    motifRefus: null,
    serieId: 'series-1',
    proposedRoomId: 'room-1',
    proposedRoomName: 'Salle Atlas',
    proposedBuilding: 'Bâtiment A',
    proposedDebut: dateOffset(4, 9),
    proposedFin: dateOffset(4, 10),
    proposedMotif: 'Cours déplacé',
    createdAt: '2026-12-18T10:00:00.000Z',
  },
  {
    id: 'booking-cancelled',
    roomId: 'room-4',
    roomName: 'Salle Delta',
    building: 'Bâtiment B',
    debut: dateOffset(-1, 9),
    fin: dateOffset(-1, 10),
    motif: 'Atelier',
    statut: 'ANNULEE' as const,
    motifRefus: null,
    serieId: null,
    proposedRoomId: null,
    proposedRoomName: null,
    proposedBuilding: null,
    proposedDebut: null,
    proposedFin: null,
    proposedMotif: null,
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
    mocks.cancelBooking.mockReset().mockResolvedValue({ id: 'booking-pending', statut: 'ANNULEE' })
    mocks.cancelWeeklySeries.mockReset().mockResolvedValue({
      serieId: 'series-1',
      cancelledCount: 1,
      startedCount: 1,
    })
  })

  function mountPage() {
    return mount(MyBookingsView, {
      global: {
        stubs: {
          RouterLink: {
            props: ['to'],
            template: '<a :href="to"><slot /></a>',
          },
          BookingRequestForm: {
            props: ['booking'],
            template: '<div data-test="booking-request-form">{{ booking ? "Modifier la réservation" : "Nouvelle demande" }}</div>',
          },
        },
      },
    })
  }

  it('keeps the page content in a flexible column beside the sidebar', async () => {
    const wrapper = mountPage()

    expect(wrapper.get('.my-bookings-page > aside').element.tagName).toBe('ASIDE')
    expect(wrapper.get('.my-bookings-page > .bookings-main .bookings-content').element.tagName).toBe('SECTION')
  })

  it('lists only the returned bookings with readable status badges and refusal reason', async () => {
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.get('.request-button').text()).toContain('Faire une demande')
    expect(wrapper.text()).toContain('Salle Atlas')
    expect(wrapper.text()).toContain('Salle Cèdre')
    expect(wrapper.find('.status-badge--en_attente').text()).toBe('En attente')
    expect(wrapper.find('.status-badge--approuvee').text()).toBe('Approuvée')
    expect(wrapper.find('.status-badge--refusee').text()).toBe('Refusée')
    expect(wrapper.find('.status-badge--annulee').text()).toBe('Annulée')
    expect(wrapper.text()).toContain('Salle indisponible')
    expect(wrapper.text()).toContain('Modification en attente')
    expect(wrapper.text()).toContain('Cours déplacé')
  })

  it('renders a refusal reason as text rather than interpreting it as HTML', async () => {
    const unsafeReason = '<img src=x onerror=alert(1)>'
    const refusedBooking = bookings.find(
      (booking): booking is Extract<typeof bookings[number], { statut: 'REFUSEE' }> => booking.statut === 'REFUSEE',
    )
    if (!refusedBooking) throw new Error('Refused booking fixture was not found.')
    mocks.getMyBookings.mockResolvedValue(pageResult([
      { ...refusedBooking, motifRefus: unsafeReason },
    ]))
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.find('.refusal-reason').text()).toBe(unsafeReason)
    expect(wrapper.find('.refusal-reason img').exists()).toBe(false)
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
    expect(wrapper.get('.request-button').text()).toContain('Faire une demande')
    expect(wrapper.find('.bookings-table').exists()).toBe(false)
  })

  it('opens and closes the request form inline without navigating away', async () => {
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.find('a[href="/bookings/new"]').exists()).toBe(false)
    await wrapper.get('.request-button').trigger('click')

    expect(wrapper.find('[data-test="booking-request-form"]').exists()).toBe(true)
    expect(wrapper.get('.request-button').attributes('aria-expanded')).toBe('true')

    await wrapper.get('.request-button').trigger('click')
    expect(wrapper.find('[data-test="booking-request-form"]').exists()).toBe(false)
    expect(wrapper.get('.request-button').attributes('aria-expanded')).toBe('false')
  })

  it('shows cancellation only for future pending or approved bookings', async () => {
    const wrapper = mountPage()
    await flushPromises()

    const buttons = wrapper.findAll('.cancel-booking-button')
    expect(buttons).toHaveLength(4)
    expect(buttons.map((button) => button.attributes('aria-label'))).toEqual([
      'Annuler la réservation pour Salle Atlas',
      'Annuler la réservation pour Amphi Lumière',
      'Annuler la réservation pour Salle Atlas',
      'Annuler la réservation pour Amphi Lumière',
    ])
  })

  it('confirms with room and slot details, cancels and refreshes the list', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await wrapper.findAll('.cancel-booking-button')[0]!.trigger('click')

    expect(wrapper.get('[role="dialog"]').text()).toContain('Salle Atlas')
    expect(wrapper.get('[role="dialog"]').text()).toContain('Créneau')
    expect(wrapper.get('[role="dialog"]').text()).toContain('Confirmer l’annulation')

    await wrapper.get('.confirm-cancel-button').trigger('click')
    await flushPromises()

    expect(mocks.cancelBooking).toHaveBeenCalledWith('booking-pending')
    expect(mocks.getMyBookings).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('cancels the whole series from its confirmation and refreshes the list', async () => {
    const wrapper = mountPage()
    await flushPromises()
    await wrapper.get('.series-cancel-button').trigger('click')

    expect(wrapper.get('[role="dialog"]').text()).toContain('Les occurrences futures seront annulées.')
    expect(wrapper.get('[role="dialog"]').text()).toContain('Les créneaux déjà commencés resteront inchangés.')
    await wrapper.get('.confirm-cancel-button').trigger('click')
    await flushPromises()

    expect(mocks.cancelWeeklySeries).toHaveBeenCalledWith('series-1')
    expect(mocks.getMyBookings).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[role="status"]').text()).toContain('1 occurrence(s) annulée(s)')
    expect(wrapper.get('[role="status"]').text()).toContain('1 déjà commencée(s) préservée(s)')
  })

  it('opens the edit form for an editable booking and hides it for an ineligible status', async () => {
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.findAll('.edit-booking-button')).toHaveLength(4)
    await wrapper.findAll('.edit-booking-button')[0]!.trigger('click')

    expect(wrapper.find('[data-test="booking-request-form"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Modifier la réservation')
  })

  it('reminds the user that cancelling also abandons an approved booking proposal', async () => {
    const wrapper = mountPage()
    await flushPromises()
    const approvedCancel = wrapper.findAll('.cancel-booking-button')
      .find((button) => button.attributes('aria-label')?.includes('Amphi Lumière'))
    if (!approvedCancel) throw new Error('Approved booking cancellation action was not rendered.')
    await approvedCancel.trigger('click')

    expect(wrapper.get('[role="dialog"]').text()).toContain(
      'La réservation d’origine et la modification en attente seront annulées.',
    )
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

  it('keeps the page in French without a language selector', async () => {
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('Mes demandes et mes réservations')
    expect(wrapper.find('.language-picker').exists()).toBe(false)
    expect(wrapper.get('main').attributes('dir')).toBeUndefined()
  })
})
