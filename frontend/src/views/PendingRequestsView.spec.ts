import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PendingRequestsView from './PendingRequestsView.vue'

const mocks = vi.hoisted(() => {
  class MockAdminRequestsError extends Error {
    constructor(message: string) {
      super(message)
    }
  }
  return {
    AdminRequestsError: MockAdminRequestsError,
    getPendingRequests: vi.fn(),
    approvePendingRequest: vi.fn(),
    announcePendingRequestsUpdated: vi.fn(),
    listRooms: vi.fn(),
  }
})

vi.mock('../services/adminRequests', () => ({
  AdminRequestsError: mocks.AdminRequestsError,
  announcePendingRequestsUpdated: mocks.announcePendingRequestsUpdated,
  approvePendingRequest: mocks.approvePendingRequest,
  getPendingRequests: mocks.getPendingRequests,
}))
vi.mock('../services/rooms', () => ({
  listRooms: mocks.listRooms,
}))
vi.mock('../components/AppSidebar.vue', () => ({ default: { template: '<aside />' } }))

const request = {
  id: 'request-1',
  requestKey: 'request-1',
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
  conflicts: [{
    requestKey: 'request-2',
    requesterName: 'Youssef Enseignant',
    requesterRole: 'staff' as const,
    roomName: 'Salle Atlas',
    building: 'Bâtiment A',
    debut: '2027-01-20T10:30:00.000Z',
    fin: '2027-01-20T11:30:00.000Z',
    isModification: false,
  }],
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
    mocks.approvePendingRequest.mockReset().mockResolvedValue(undefined)
    mocks.announcePendingRequestsUpdated.mockReset()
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

  it('shows conflicts and keeps only refusal disabled', async () => {
    const wrapper = mountPage()
    await flushPromises()

    expect(wrapper.text()).toContain('Demandes en attente')
    expect(wrapper.text()).toContain('Samira Étudiante')
    expect(wrapper.text()).toContain('Salle Atlas')
    expect(wrapper.text()).toContain('En conflit')
    expect(wrapper.find('a[href="#request-request-2"]').exists()).toBe(true)
    expect(wrapper.findAll('button').filter((button) => button.text() === 'Accepter')
      .every((button) => button.attributes('disabled') === undefined)).toBe(true)
    expect(wrapper.findAll('button').filter((button) => button.text() === 'Refuser')
      .every((button) => button.attributes('disabled') !== undefined)).toBe(true)
  })

  it('confirms approval, removes the request, and refreshes the menu count', async () => {
    const wrapper = mountPage()
    await flushPromises()
    mocks.getPendingRequests.mockResolvedValue(pageResult([]))

    await wrapper.find('button.accept-button').trigger('click')
    expect(wrapper.get('[role="dialog"]').text()).toContain('Salle Atlas')
    await wrapper.get('[role="dialog"] button.accept-button').trigger('click')
    await flushPromises()

    expect(mocks.approvePendingRequest).toHaveBeenCalledWith('request-1')
    expect(mocks.announcePendingRequestsUpdated).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('La demande de Samira Étudiante a été acceptée.')
    expect(wrapper.text()).toContain('Aucune demande en attente')
  })

  it('shows a clear conflict message when approval fails', async () => {
    mocks.approvePendingRequest.mockRejectedValue(
      new mocks.AdminRequestsError('Ce créneau est déjà réservé par une réservation approuvée.'),
    )
    const wrapper = mountPage()
    await flushPromises()

    await wrapper.find('button.accept-button').trigger('click')
    await wrapper.get('[role="dialog"] button.accept-button').trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Ce créneau est déjà réservé par une réservation approuvée.',
    )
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
