import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import RoomCard from '../RoomCard.vue'

describe('RoomCard', () => {
  it('renders room details, handles favorites, and falls back when the photo fails', async () => {
    const onToggleFavorite = vi.fn()
    const wrapper = mount(RoomCard, {
      props: {
        image: '/images/salle-atlas.jpg',
        building: 'Bâtiment A',
        floor: 1,
        name: 'Salle Atlas',
        capacity: 48,
        status: 'Libre',
        equipments: ['projecteur', 'wifi', 'tableau', 'prises'],
        description: 'Idéale pour vos réunions, présentations et ateliers collaboratifs.',
        isFavorite: false,
        onToggleFavorite,
      },
    })

    expect(wrapper.get('img').attributes('alt')).toBe('Salle Atlas')
    expect(wrapper.text()).toContain('Étage 1')
    expect(wrapper.text()).toContain('Capacité : 48 places')
    expect(wrapper.text()).toContain('Projecteur')
    expect(wrapper.text()).toContain('WiFi')
    expect(wrapper.get('.room-card__status--available').text()).toBe('Libre')

    await wrapper.get('.room-card__favorite').trigger('click')
    expect(onToggleFavorite).toHaveBeenCalledOnce()

    await wrapper.get('img').trigger('error')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.find('.room-card__image-fallback').exists()).toBe(true)

    await wrapper.setProps({ image: '/images/another-room.jpg', status: 'Occupée' })
    expect(wrapper.find('img').exists()).toBe(true)
    expect(wrapper.get('.room-card__status--occupied').text()).toBe('Occupée')
  })
})
