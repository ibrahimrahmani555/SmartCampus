import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PendingRequestsView from './PendingRequestsView.vue'

const mocks = vi.hoisted(() => ({
  getPendingRequests: vi.fn(),
  listRooms: vi.fn(),
}))

vi.mock('../services/adminRequests', () => ({
  getPendingRequests: mocks.getPendingRequests,
}))
vi.mock('../services/rooms', () => ({
  listRooms: mocks.listRooms,
}))
vi.mock('../components/AppSidebar.vue', () => ({ default: { template: '<aside />' } }))

const request = {
  id: 'request-1',
  requesterName: 'Samira Étudiante',
  requesterRole: 'student' as const,
  roomId: 'room-1',
  roomName: 'Salle Atlas',
  building: 'Bâtiment A',
  debut: '2027-01-20T10:00:00.000Z',
  fin: '2027-01-20T11:00:00.000Z',
  motif: 'Révision',
  submittedAt: '2026-12-18T10:00:00.000Z',
  isModification: false,
  occurrenceCount: 1,
}

function pageResult(items = [request]) {
  return {
    items,
    pagination: { page: 1, pageSize: 10, total: items.length, totalPages: 1 },
  }
}

describe('PendingRequestsView', () => {
  beforeEach(() => {
    mocks.getPendingRequests.mockReset().mockResolvedValue(pageResult())
    mocks.listRooms.mockReset().mockResolvedValue([
      { id: 'room-1', name: 'Salle Atlas', building: 'Bâtiment A' },
    ])
  })

  function mountPage() {
    return mount(PendingRequestsView, {
      global: {
        stubs: {
          RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        },
      },
    })
  }

  it('shows pending request details and disabled decision actions', async () => {
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('Demandes en attente')
    expect(wrapper.text()).toContain('Samira Étudiante')
    expect(wrapper.text()).toContain('Salle Atlas')
    expect(wrapper.findAll('button').filter((button) => (
      ['Accepter', 'Refuser'].includes(button.text())
    ))).toHaveLength(4)
    expect(wrapper.findAll('button').filter((button) => (
      ['Accepter', 'Refuser'].includes(button.text())
    )).every((button) => button.attributes('disabled') !== undefined)).toBe(true)
  })

  it('combines selected filters and resets them', async () => {
    const wrapper = mountPage()
    await flushPromises()
    mocks.getPendingRequests.mockClear()

    await wrapper.get('select').setValue('room-1')
    await wrapper.get('input[type="date"]').setValue('2027-01-20')
    const roleSelect = wrapper.findAll('select').at(1)
    if (!roleSelect) throw new Error('Requester role filter was not rendered.')
    await roleSelect.setValue('student')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(mocks.getPendingRequests).toHaveBeenLastCalledWith({
      roomId: 'room-1',
      date: '2027-01-20',
      role: 'student',
    }, 1)

    await wrapper.get('.filter-reset').trigger('click')
    await flushPromises()
    expect(mocks.getPendingRequests).toHaveBeenLastCalledWith({}, 1)
  })

  it('shows the empty state and retries after an error', async () => {
    mocks.getPendingRequests.mockResolvedValueOnce(pageResult([]))
    const wrapper = mountPage()
    await flushPromises()
    expect(wrapper.text()).toContain('Aucune demande en attente')

    mocks.getPendingRequests.mockRejectedValueOnce(new Error('Network'))
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Réessayer')

    mocks.getPendingRequests.mockResolvedValueOnce(pageResult())
    await wrapper.get('.retry-button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Samira Étudiante')
  })
})
