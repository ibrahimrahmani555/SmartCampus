import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import BookingRequestForm from '../components/BookingRequestForm.vue'
import { BookingRequestError } from '../services/bookings'
import BookingRequestView from './BookingRequestView.vue'

const mocks = vi.hoisted(() => ({
  createBooking: vi.fn(),
  updateBooking: vi.fn(),
  listRooms: vi.fn(),
  query: {
    roomId: 'room-1',
    date: '2026-12-20',
    start: '10:00',
  } as Record<string, string>,
}))

vi.mock('../services/bookings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/bookings')>()
  return {
    ...actual,
    createBooking: mocks.createBooking,
    updateBooking: mocks.updateBooking,
  }
})
vi.mock('../services/rooms', () => ({ listRooms: mocks.listRooms }))
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRoute: () => ({ query: mocks.query }) }
})

describe('BookingRequestView', () => {
  beforeEach(() => {
    mocks.createBooking.mockReset().mockResolvedValue({ id: 'booking-1', statut: 'EN_ATTENTE' })
    mocks.updateBooking.mockReset().mockResolvedValue({
      id: 'booking-1',
      statut: 'APPROUVEE',
      modificationEnAttente: true,
    })
    mocks.listRooms.mockReset().mockResolvedValue([
      { id: 'room-1', name: 'Salle Atlas', building: 'Bâtiment A', floor: 1, capacity: 20, equipment: [], image_url: null },
    ])
    mocks.query = { roomId: 'room-1', date: '2026-12-20', start: '10:00' }
  })

  function mountForm() {
    return mount(BookingRequestView, {
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    })
  }

  it('prefills the request from the calendar query', async () => {
    const wrapper = mountForm()
    await flushPromises()

    expect((wrapper.get('#booking-room').element as HTMLSelectElement).value).toBe('room-1')
    expect((wrapper.get('#booking-date').element as HTMLInputElement).value).toBe('2026-12-20')
    expect((wrapper.get('#booking-start').element as HTMLInputElement).value).toBe('10:00')
    expect((wrapper.get('#booking-end').element as HTMLInputElement).value).toBe('11:00')
  })

  it('sends the form and displays the requested confirmation', async () => {
    const wrapper = mountForm()
    await flushPromises()
    await wrapper.get('#booking-motif').setValue('Révision en groupe')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(mocks.createBooking).toHaveBeenCalledWith({
      roomId: 'room-1',
      date: '2026-12-20',
      start: '10:00',
      end: '11:00',
      motif: 'Révision en groupe',
    })
    expect(wrapper.get('[role="status"]').text()).toContain('Demande envoyée, en attente de validation')
  })

  it('can render inline and emits after a successful request', async () => {
    const wrapper = mount(BookingRequestForm, {
      props: { embedded: true },
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    })
    await flushPromises()

    expect(wrapper.get('.booking-page').element.tagName).toBe('DIV')
    expect(wrapper.find('.booking-header').exists()).toBe(false)
    await wrapper.get('#booking-motif').setValue('Révision en groupe')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.emitted('submitted')).toHaveLength(1)
  })

  it('prefills an approved booking edit from its pending proposal and submits a change', async () => {
    const wrapper = mount(BookingRequestForm, {
      props: {
        embedded: true,
        booking: {
          id: 'booking-1',
          roomId: 'room-1',
          roomName: 'Salle Atlas',
          building: 'Bâtiment A',
          debut: '2026-12-20T09:00:00.000Z',
          fin: '2026-12-20T10:00:00.000Z',
          motif: 'Cours',
          statut: 'APPROUVEE',
          motifRefus: null,
          serieId: null,
          proposedRoomId: 'room-1',
          proposedRoomName: 'Salle Atlas',
          proposedBuilding: 'Bâtiment A',
          proposedDebut: '2026-12-21T09:00:00.000Z',
          proposedFin: '2026-12-21T10:00:00.000Z',
          proposedMotif: 'Cours déplacé',
          createdAt: '2026-12-18T10:00:00.000Z',
        },
      },
      global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } },
    })
    await flushPromises()

    expect((wrapper.get('#booking-date').element as HTMLInputElement).value).toBe('2026-12-21')
    expect((wrapper.get('#booking-start').element as HTMLInputElement).value).toBe('09:00')
    expect((wrapper.get('#booking-motif').element as HTMLTextAreaElement).value).toBe('Cours déplacé')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(mocks.updateBooking).toHaveBeenCalledWith('booking-1', {
      roomId: 'room-1',
      date: '2026-12-21',
      start: '09:00',
      end: '10:00',
      motif: 'Cours déplacé',
    })
    expect(wrapper.get('[role="status"]').text()).toContain(
      'Modification envoyée pour validation. Votre réservation actuelle reste confirmée.',
    )
  })

  it('shows field validation errors below the relevant control', async () => {
    mocks.createBooking.mockRejectedValue(new BookingRequestError(
      'Invalid booking.',
      400,
      'INVALID_BOOKING_DATA',
      { motif: 'REQUIRED' },
    ))
    const wrapper = mountForm()
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('#booking-motif-error').text()).toBe('Ce champ est obligatoire.')
    expect(wrapper.get('#booking-motif').attributes('aria-invalid')).toBe('true')
  })

  it('disables the submit button while the request is pending', async () => {
    let finishRequest!: () => void
    mocks.createBooking.mockReturnValue(new Promise((resolve) => {
      finishRequest = () => resolve({ id: 'booking-1', statut: 'EN_ATTENTE' })
    }))
    const wrapper = mountForm()
    await flushPromises()
    const submission = wrapper.get('form').trigger('submit')
    await flushPromises()

    expect((wrapper.get('.submit-button').element as HTMLButtonElement).disabled).toBe(true)
    finishRequest()
    await submission
    await flushPromises()
    expect((wrapper.get('.submit-button').element as HTMLButtonElement).disabled).toBe(false)
  })

  it('keeps the interface in French without a language switcher', async () => {
    const wrapper = mountForm()
    await flushPromises()

    expect(wrapper.get('main').attributes('lang')).toBe('fr')
    expect(wrapper.get('main').attributes('dir')).toBe('ltr')
    expect(wrapper.find('.language-picker').exists()).toBe(false)
  })
})
