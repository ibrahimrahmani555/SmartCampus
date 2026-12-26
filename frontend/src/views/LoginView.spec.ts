import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import LoginView from './LoginView.vue'

const { login, push, getCurrentUser, logout } = vi.hoisted(() => ({
  login: vi.fn(), push: vi.fn(), getCurrentUser: vi.fn(), logout: vi.fn(),
}))

vi.mock('../services/auth', () => ({ login, getCurrentUser, logout }))
vi.mock('vue-router', () => ({
  RouterLink: { template: '<a><slot /></a>' },
  useRouter: () => ({ push }),
  useRoute: () => ({ query: {} }),
}))

describe('LoginView', () => {
  beforeEach(() => {
    login.mockReset()
    push.mockReset()
    getCurrentUser.mockReset().mockResolvedValue(null)
    logout.mockReset()
  })

  it('submits entered credentials and navigates home after success', async () => {
    login.mockResolvedValue({ email: 'student@campus.edu', role: 'student' })
    const wrapper = mount(LoginView)

    await wrapper.get('#login-email').setValue('student@campus.edu')
    await wrapper.get('#login-password').setValue('Campus123')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(login).toHaveBeenCalledWith('student@campus.edu', 'Campus123')
    expect(push).toHaveBeenCalledWith('/dashboard')
  })

  it('shows the authentication error and stays on the page', async () => {
    login.mockRejectedValue(new Error('E-mail ou mot de passe incorrect.'))
    const wrapper = mount(LoginView)

    await wrapper.get('#login-email').setValue('student@campus.edu')
    await wrapper.get('#login-password').setValue('wrong')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toBe('E-mail ou mot de passe incorrect.')
    expect(push).not.toHaveBeenCalled()
  })

  it('shows the lock message and duration for HTTP 423', async () => {
    const error = Object.assign(new Error('Compte verrouillé pendant 15 minutes'), { status: 423, code: 'ACCOUNT_LOCKED' })
    login.mockRejectedValue(error)
    const wrapper = mount(LoginView)
    await wrapper.get('#login-email').setValue('student@campus.edu')
    await wrapper.get('#login-password').setValue('Campus123')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe('Compte verrouillé pendant 15 minutes (15 min)')
  })
})
