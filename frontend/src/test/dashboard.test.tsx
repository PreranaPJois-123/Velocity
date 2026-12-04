import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AppShell from '../components/AppShell'
import Dashboard from '../pages/Dashboard'
import { fixtures, loggedInRoutes, mockApi, type Reply } from './server'
import { renderAt, Route } from './render'

const shellRoutes = (
  <Route path="/app" element={<AppShell />}>
    <Route index element={<Dashboard />} />
    <Route path="upload" element={<h1>Upload page</h1>} />
    <Route path="solver" element={<h1>Solver page</h1>} />
    <Route path="notes" element={<h1>Notes page</h1>} />
    <Route path="progress" element={<h1>Progress page</h1>} />
    <Route path="*" element={<h1>Other page</h1>} />
  </Route>
)
const openDashboard = async (routes: Record<string, Reply> = loggedInRoutes()) => {
  const api = mockApi(routes)
  renderAt('/app', shellRoutes)
  await screen.findByRole('heading', { level: 1, name: /Hi Asha/ })
  return api
}
const quickCard = (name: RegExp) => within(screen.getByRole('main')).getByRole('link', { name })

describe('Dashboard', () => {
  it('greets the student by first name using only real API data', async () => {
    const api = await openDashboard()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hi Asha, ready to go further?')
    expect(screen.getByText(/Velocity never shows made-up numbers/)).toBeInTheDocument()
    expect(api.unexpected).toEqual([])
    expect(api.fetchMock).toHaveBeenCalled()
  })

  it('renders the four learning cards with their destinations', async () => {
    await openDashboard()
    expect(quickCard(/Crime Scene.*Find your first broken step/)).toHaveAttribute('href', '/app/upload')
    expect(quickCard(/AI Solver.*Guide, steps or answer/)).toHaveAttribute('href', '/app/solver')
    expect(quickCard(/Alternate Universe.*Explore mistake paths/)).toHaveAttribute('href', '/app/universe')
    expect(quickCard(/Smart Notes.*PDF → notes/)).toHaveAttribute('href', '/app/notes')
  })

  it('navigates when a learning card is clicked', async () => {
    await openDashboard()
    await userEvent.click(quickCard(/AI Solver.*Guide, steps or answer/))
    expect(await screen.findByRole('heading', { name: 'Solver page' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/app/solver')
  })

  it('shows empty states for a brand-new student instead of invented stats', async () => {
    await openDashboard()
    expect(screen.getByText('No chapters started yet')).toBeInTheDocument()
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument()
    // stat tiles only appear once the student has attempted something
    expect(screen.queryByRole('region', { name: 'Your learning stats' })).not.toBeInTheDocument()
    for (const label of ['Mistakes found', 'Fixed by you', 'Concepts mastered']) {
      expect(screen.queryByText(label)).not.toBeInTheDocument()
    }
  })

  it('shows exactly the numbers the server returns once there is activity', async () => {
    const progress = { ...structuredClone(fixtures.progress), questions_attempted: 7, mistakes_found: 3, mistakes_corrected: 2, concepts_mastered: 1 }
    await openDashboard({ ...loggedInRoutes(), 'GET /api/me/progress': { body: progress } })
    const stats = screen.getByRole('region', { name: 'Your learning stats' })
    const tile = (label: string) => within(stats).getByText(label).parentElement!
    expect(tile('Questions attempted')).toHaveTextContent(/^7Questions attempted$/)
    expect(tile('Mistakes found')).toHaveTextContent(/^3Mistakes found$/)
    expect(tile('Fixed by you')).toHaveTextContent(/^2Fixed by you$/)
    expect(tile('Concepts mastered')).toHaveTextContent(/^1Concepts mastered$/)
    expect(screen.getByText(/You’ve fixed 2 mistakes yourself/)).toBeInTheDocument()
  })

  it('shows an error state when progress cannot be loaded', async () => {
    mockApi({ ...loggedInRoutes(), 'GET /api/me/progress': { status: 500, body: { detail: 'Database unavailable' } } })
    renderAt('/app', shellRoutes)
    expect(await screen.findByRole('heading', { name: 'TIKO couldn’t load your dashboard' })).toBeInTheDocument()
    expect(screen.getByText('Database unavailable')).toBeInTheDocument()
  })
})

describe('App navigation', () => {
  it('marks the current section and moves between sections', async () => {
    await openDashboard()
    const sidebar = screen.getByRole('navigation', { name: 'Main' })
    expect(within(sidebar).getByRole('link', { name: /^Dashboard/ })).toHaveAttribute('aria-current', 'page')
    await userEvent.click(within(sidebar).getByRole('link', { name: /^Progress/ }))
    expect(await screen.findByRole('heading', { name: 'Progress page' })).toBeInTheDocument()
    expect(within(sidebar).getByRole('link', { name: /^Progress/ })).toHaveAttribute('aria-current', 'page')
    expect(within(sidebar).getByRole('link', { name: /^Dashboard/ })).not.toHaveAttribute('aria-current')
  })

  it('opens the mobile "More" sheet as an accessible modal', async () => {
    await openDashboard()
    const more = screen.getByRole('button', { name: 'More' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(more)
    const dialog = await screen.findByRole('dialog', { name: 'More sections' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus()
    expect(within(dialog).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/app/settings')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(more).toHaveFocus()
  })

  it('closes the "More" sheet after choosing a section', async () => {
    await openDashboard()
    await userEvent.click(screen.getByRole('button', { name: 'More' }))
    const dialog = await screen.findByRole('dialog', { name: 'More sections' })
    await userEvent.click(within(dialog).getByRole('link', { name: 'Notes' }))
    expect(await screen.findByRole('heading', { name: 'Notes page' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})
