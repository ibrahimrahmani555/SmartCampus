import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AppSidebar from './AppSidebar.vue'

const mocks = vi.hoisted(() => ({
  can: vi.fn(),
  getPendingRequestCount: vi.fn(),
  pendingRequestUpdatedEvent: 'smartcampus:pending-requests-updated',
  logout: vi.fn(),
  push: vi.fn(),
}))

vi.mock('../composables/useAuth', () => ({
  useAuth: () => ({ can: mocks.can }),
}))
vi.mock('../services/adminRequests', () => ({
  getPendingRequestCount: mocks.getPendingRequestCount,
  PENDING_REQUESTS_UPDATED_EVENT: mocks.pendingRequestUpdatedEvent,
}))
vi.mock('../services/auth', () => ({
  logout: mocks.logout,
}))
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRouter: () => ({ push: mocks.push }),
  }
})

const mountedWrappers: Array<{ unmount: () => void }> = []

afterEach(() => {
  mountedWrappers.forEach((wrapper) => wrapper.unmount())
  mountedWrappers.length = 0
})

describe('AppSidebar pending request badge', () => {
  beforeEach(() => {
    mocks.can.mockReset().mockReturnValue(false)
    mocks.getPendingRequestCount.mockReset().mockResolvedValue(0)
    mocks.logout.mockReset().mockResolvedValue(undefined)
    mocks.push.mockReset().mockResolvedValue(undefined)
  })

  function mountSidebar() {
    const wrapper = mount(AppSidebar, {
      global: {
        stubs: {
          RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
        },
      },
    })
    mountedWrappers.push(wrapper)
    return wrapper
  }

  it('shows the request link and count only to administrators', async () => {
    mocks.can.mockImplementation((permission: string) => permission === 'requests:read')
    mocks.getPendingRequestCount.mockResolvedValue(3)

    const wrapper = mountSidebar()
    await flushPromises()

    expect(wrapper.text()).toContain('Demandes en attente')
    expect(wrapper.get('.sidebar__badge').text()).toBe('3')
    expect(mocks.getPendingRequestCount).toHaveBeenCalledOnce()

    mocks.can.mockReturnValue(false)
    const studentSidebar = mountSidebar()
    await flushPromises()
    expect(studentSidebar.text()).not.toContain('Demandes en attente')
    expect(studentSidebar.find('.sidebar__badge').exists()).toBe(false)
  })

  it('announces when the request count cannot be loaded', async () => {
    mocks.can.mockImplementation((permission: string) => permission === 'requests:read')
    mocks.getPendingRequestCount.mockRejectedValue(new Error('Network'))

    const wrapper = mountSidebar()
    await flushPromises()

    expect(wrapper.get('.sidebar__count-error').text()).toContain(
      'Le nombre de demandes en attente est indisponible.',
    )
    expect(wrapper.get('.sidebar__badge').text()).toBe('!')
  })

  it('does not show a dashboard link', () => {
    const wrapper = mountSidebar()
    expect(wrapper.text()).not.toContain('Tableau de bord')
  })

  it('reloads the pending count after an approval notification', async () => {
    mocks.can.mockImplementation((permission: string) => permission === 'requests:read')
    mocks.getPendingRequestCount.mockResolvedValueOnce(4).mockResolvedValueOnce(3)

    const wrapper = mountSidebar()
    await flushPromises()
    window.dispatchEvent(new Event(mocks.pendingRequestUpdatedEvent))
    await flushPromises()

    expect(mocks.getPendingRequestCount).toHaveBeenCalledTimes(2)
    expect(wrapper.get('.sidebar__badge').text()).toBe('3')
  })
})
