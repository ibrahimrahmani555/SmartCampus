import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import HomeView from './HomeView.vue'

describe('HomeView', () => {
  it('renders the reservation landing page without requesting room data', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mount(HomeView, { global: { stubs: { RouterLink: true } } })

    expect(wrapper.text()).toContain('Réservez votre salle')
    expect(wrapper.text()).toContain('Des espaces inspirants')
    expect(wrapper.text()).toContain('Trouvez la salle idéale')
    expect(wrapper.text()).toContain('Rechercher')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', { credentials: 'include' })
  })

  it('changes the active how-it-works step on click', async () => {
    const wrapper = mount(HomeView, { global: { stubs: { RouterLink: true } } })

    await wrapper.get('.step:nth-child(3)').trigger('click')

    expect(wrapper.get('.step:nth-child(3)').classes()).toContain('step--active')
  })
})
