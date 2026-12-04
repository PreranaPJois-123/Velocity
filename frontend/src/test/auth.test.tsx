import { describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GuestOnly } from '../components/auth'
import { Login, Register } from '../pages/Auth'
import { fixtures, guestRoutes, mockApi } from './server'
import { renderAt, Route } from './render'

const authRoutes = (
  <>
    <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
    <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
    <Route path="/app" element={<h1>Student dashboard</h1>} />
    <Route path="/welcome" element={<h1>Welcome screen</h1>} />
  </>
)
const loginPage = async () => {
  renderAt('/login', authRoutes)
  return screen.findByRole('heading', { name: 'Log in to Velocity' })
}

describe('Login', () => {
  it('renders an accessible form', async () => {
    mockApi(guestRoutes())
    await loginPage()
    expect(screen.getByLabelText('Email address')).toHaveAttribute('type', 'email')
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
    expect(screen.getByRole('checkbox', { name: /remember me/i })).toBeChecked()
    expect(screen.getByRole('button', { name: /log in/i })).toBeEnabled()
    expect(screen.getByRole('link', { name: /create a free account/i })).toHaveAttribute('href', '/register')
    expect(screen.getByRole('link', { name: /forgot password/i })).toHaveAttribute('href', '/forgot-password')
  })

  it('asks for both fields and sends nothing when they are empty', async () => {
    const api = mockApi(guestRoutes())
    await loginPage()
    await userEvent.click(screen.getByRole('button', { name: /log in/i }))
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter your email and password.')
    expect(api.calls.some(c => c.path === '/api/auth/login')).toBe(false)
  })

  it('toggles password visibility', async () => {
    mockApi(guestRoutes())
    await loginPage()
    const pw = screen.getByLabelText('Password')
    await userEvent.type(pw, 'secret123')
    const toggle = screen.getByRole('button', { name: 'Show password' })
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(toggle)
    expect(pw).toHaveAttribute('type', 'text')
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(pw).toHaveAttribute('type', 'password')
    expect(pw).toHaveValue('secret123')
  })

  it('shows a loading state while the server answers', async () => {
    let release!: () => void
    const gate = new Promise<void>(r => { release = r })
    mockApi({ ...guestRoutes(), 'POST /api/auth/login': async () => { await gate; return { body: structuredClone(fixtures.me) } } })
    await loginPage()
    await userEvent.type(screen.getByLabelText('Email address'), 'asha.rao@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Pass-word-1')
    await userEvent.click(screen.getByRole('button', { name: /log in/i }))
    const busy = await screen.findByRole('button', { name: 'Logging in…' })
    expect(busy).toBeDisabled()
    release()
    expect(await screen.findByRole('heading', { name: 'Student dashboard' })).toBeInTheDocument()
  })

  it('shows the server error and lets the student try again', async () => {
    mockApi({ ...guestRoutes(), 'POST /api/auth/login': { status: 401, body: { detail: 'Incorrect email or password.' } } })
    await loginPage()
    await userEvent.type(screen.getByLabelText('Email address'), 'asha.rao@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-pass-1')
    await userEvent.click(screen.getByRole('button', { name: /log in/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password.')
    expect(screen.getByRole('button', { name: /log in/i })).toBeEnabled()
    expect(screen.getByTestId('location')).toHaveTextContent('/login')
  })

  it('logs in with the trimmed email, CSRF header, and opens the dashboard', async () => {
    const api = mockApi({ ...guestRoutes(), 'POST /api/auth/login': { body: structuredClone(fixtures.me) } })
    await loginPage()
    await userEvent.type(screen.getByLabelText('Email address'), '  asha.rao@example.com ')
    await userEvent.type(screen.getByLabelText('Password'), 'Pass-word-1')
    await userEvent.click(screen.getByRole('button', { name: /log in/i }))
    expect(await screen.findByRole('heading', { name: 'Student dashboard' })).toBeInTheDocument()
    const call = api.calls.find(c => c.path === '/api/auth/login')!
    expect(call.method).toBe('POST')
    expect(call.json).toEqual({ email: 'asha.rao@example.com', password: 'Pass-word-1', remember: true })
    expect(call.headers['X-Requested-With']).toBe('TraceBack')
    expect(api.unexpected).toEqual([])
  })

  it('sends a student who has not finished onboarding to the welcome screen', async () => {
    const me = structuredClone(fixtures.me); me.user.onboarded = false
    mockApi({ ...guestRoutes(), 'POST /api/auth/login': { body: me } })
    await loginPage()
    await userEvent.type(screen.getByLabelText('Email address'), 'asha.rao@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Pass-word-1')
    await userEvent.click(screen.getByRole('button', { name: /log in/i }))
    expect(await screen.findByRole('heading', { name: 'Welcome screen' })).toBeInTheDocument()
  })

  it('shows a helpful message when the server returns HTTP 502 and allows retrying', async () => {
    mockApi({ ...guestRoutes(), 'POST /api/auth/login': { status: 502, body: 'Bad Gateway' } })
    await loginPage()
    await userEvent.type(screen.getByLabelText('Email address'), 'asha.rao@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Pass-word-1')
    await userEvent.click(screen.getByRole('button', { name: /log in/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/HTTP 502.*try again/i)
    expect(screen.getByRole('button', { name: /log in/i })).toBeEnabled()
  })

  it('lets the student switch between dark and light themes on the login screen', async () => {
    mockApi(guestRoutes())
    await loginPage()
    await userEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }))
    expect(document.documentElement).toHaveClass('dark')
    await userEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }))
    expect(document.documentElement).not.toHaveClass('dark')
  })

  it('sends an already logged-in student straight to the dashboard', async () => {
    mockApi({ 'GET /api/auth/me': { body: structuredClone(fixtures.me) }, 'GET /api/health': { body: fixtures.health } })
    renderAt('/login', authRoutes)
    expect(await screen.findByRole('heading', { name: 'Student dashboard' })).toBeInTheDocument()
  })
})

describe('Register', () => {
  const registerPage = async () => {
    renderAt('/register', authRoutes)
    await screen.findByLabelText('Full name')
  }

  it('rejects an invalid email address', async () => {
    const api = mockApi(guestRoutes())
    await registerPage()
    const email = screen.getByLabelText('Email address')
    await userEvent.type(email, 'not-an-email')
    await userEvent.tab()
    expect(await screen.findByText('Please enter a valid email address.')).toBeInTheDocument()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Please enter a valid email address.')
    await userEvent.click(screen.getByRole('button', { name: /create/i }))
    expect(api.calls.some(c => c.path === '/api/auth/register')).toBe(false)
  })

  it('validates every required field on submit', async () => {
    mockApi(guestRoutes())
    await registerPage()
    await userEvent.click(screen.getByRole('button', { name: /create/i }))
    expect(screen.getByText('Please enter your full name.')).toBeInTheDocument()
    expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument()
    expect(screen.getByText('At least 8 characters.')).toBeInTheDocument()
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument()
  })

  it('creates the account and continues to onboarding', async () => {
    const me = structuredClone(fixtures.me); me.user.onboarded = false
    const api = mockApi({ ...guestRoutes(), 'POST /api/auth/register': { status: 201, body: me } })
    await registerPage()
    await userEvent.type(screen.getByLabelText('Full name'), 'Asha Rao')
    await userEvent.type(screen.getByLabelText('Email address'), 'asha.rao@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'Detective-2026')
    await userEvent.type(screen.getByLabelText('Confirm password'), 'Detective-2026')
    await userEvent.click(screen.getByRole('button', { name: /create/i }))
    expect(await screen.findByRole('heading', { name: 'Welcome screen' })).toBeInTheDocument()
    await waitFor(() => expect(api.calls.find(c => c.path === '/api/auth/register')?.json).toMatchObject({ full_name: 'Asha Rao', email: 'asha.rao@example.com' }))
  })
})
