import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import WeeklySeriesBookingView from './WeeklySeriesBookingView.vue'

const mocks = vi.hoisted(() => ({
  listRooms: vi.fn(),
  previewWeeklySeries: vi.fn(),
  createWeeklySeries: vi.fn(),
}))
vi.mock('../services/rooms', () => ({ listRooms: mocks.listRooms }))
vi.mock('../services/bookingSeries', () => ({
  previewWeeklySeries: mocks.previewWeeklySeries,
  createWeeklySeries: mocks.createWeeklySeries,
}))
vi.mock('../components/AppSidebar.vue', () => ({ default: { template: '<aside />' } }))

const occurrences = [
  {
    debut: '2027-01-04T09:00:00.000Z',
    fin: '2027-01-04T10:00:00.000Z',
    enConflit: true,
    raison: 'BOOKING_CONFLICT' as const,
  },
  {
    debut: '2027-01-11T09:00:00.000Z',
    fin: '2027-01-11T10:00:00.000Z',
    enConflit: false,
    raison: null,
  },
]

describe('WeeklySeriesBookingView', () => {
  beforeEach(() => {
    mocks.listRooms.mockReset().mockResolvedValue([{
      id: 'room-1',
      name: 'Salle Atlas',
      building: 'Bâtiment A',
      floor: 1,
      capacity: 30,
      equipment: [],
      image_url: null,
    }])
    mocks.previewWeeklySeries.mockReset().mockResolvedValue(occurrences)
    mocks.createWeeklySeries.mockReset().mockResolvedValue({
      serieId: 'series-1',
      items: [{
        id: 'booking-1',
        debut: occurrences[1]!.debut,
        fin: occurrences[1]!.fin,
        statut: 'EN_ATTENTE',
        serieId: 'series-1',
      }],
    })
  })

  function mountPage() {
    return mount(WeeklySeriesBookingView, {
      global: {
        stubs: {
          RouterLink: { template: '<a><slot /></a>' },
        },
      },
    })
  }

  async function fillCriteria(wrapper: ReturnType<typeof mountPage>) {
    await flushPromises()
    await wrapper.findAll('select')[1]!.setValue('1')
    const dateInputs = wrapper.findAll('input[type="date"]')
    await dateInputs[0]!.setValue('2027-01-04')
    await dateInputs[1]!.setValue('2027-01-25')
    await wrapper.find('textarea').setValue('Cours hebdomadaire')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
  }

  it('previews, selects available occurrences, confirms, and creates the series', async () => {
    const wrapper = mountPage()
    await fillCriteria(wrapper)

    expect(mocks.previewWeeklySeries).toHaveBeenCalledWith(expect.objectContaining({
      roomId: 'room-1',
      motif: 'Cours hebdomadaire',
    }))
    expect(wrapper.text()).toContain('Créneau déjà réservé')
    const checkboxes = wrapper.findAll('input[type="checkbox"]')
    expect(checkboxes[0]!.attributes('disabled')).toBeDefined()
    expect((checkboxes[0]!.element as HTMLInputElement).checked).toBe(false)
    expect((checkboxes[1]!.element as HTMLInputElement).checked).toBe(true)

    await wrapper.get('.actions .primary-button').trigger('click')
    expect(wrapper.text()).toContain('Occurrences incluses')
    await wrapper.get('.actions .primary-button').trigger('click')
    await flushPromises()

    expect(mocks.createWeeklySeries).toHaveBeenCalledWith(
      expect.objectContaining({ roomId: 'room-1', motif: 'Cours hebdomadaire' }),
      ['2027-01-11T09:00:00.000Z'],
    )
    expect(wrapper.text()).toContain('en attente d’une seule décision')
  })

  it('does not allow continuing when all valid occurrences are excluded', async () => {
    mocks.previewWeeklySeries.mockResolvedValue([occurrences[1]])
    const wrapper = mountPage()
    await fillCriteria(wrapper)
    await wrapper.find('input[type="checkbox"]').setValue(false)

    expect(wrapper.text()).toContain('Sélectionnez au moins une occurrence sans conflit')
    expect(wrapper.get('.actions .primary-button').attributes('disabled')).toBeDefined()
  })
})
