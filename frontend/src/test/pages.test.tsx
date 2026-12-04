import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Upload from '../pages/Upload'
import { SolverHome } from '../pages/Solver'
import { NotesHome } from '../pages/SmartNotes'
import SettingsPage from '../pages/Settings'
import EvaluatorHome from '../pages/Evaluator'
import Landing from '../pages/Landing'
import { fixtures, guestRoutes, loggedInRoutes, mockApi } from './server'
import { renderAt, Route } from './render'

describe('Core workspace pages', () => {
  it('renders Landing with hero, theme toggle, and auth links', async () => {
    mockApi(guestRoutes())
    renderAt('/', <Route path="/" element={<Landing />} />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/Find where your/i)
    expect(screen.getAllByRole('button', { name: /switch to dark mode/i }).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByRole('link', { name: /start free/i })[0]).toHaveAttribute('href', '/register')
  })

  it('renders Maths Crime Scene (Upload) with dropzone and sample notebooks', async () => {
    mockApi({
      ...loggedInRoutes(),
      'GET /api/samples': {
        body: [
          { id: '01_transposition', title: 'Linear sign slip', description: '2x + 5 = 15', tag: 'Linear', image: '/samples/01.png' },
        ],
      },
    })
    renderAt('/app/upload', <Route path="/app/upload" element={<Upload />} />)
    expect(await screen.findByRole('heading', { name: 'Open a new investigation' })).toBeInTheDocument()
    expect(await screen.findByText('Linear sign slip')).toBeInTheDocument()
    const analyseBtn = screen.getByRole('button', { name: /analyse my solution/i })
    expect(analyseBtn).toBeDisabled()
    await userEvent.click(screen.getByText('Linear sign slip'))
    expect(analyseBtn).toBeEnabled()
  })

  it('renders AI Solver workspace with input modes and example prompts', async () => {
    mockApi({
      ...loggedInRoutes(),
      'GET /api/solver': { body: { sessions: [], ai_available: true } },
    })
    renderAt('/app/solver', <Route path="/app/solver" element={<SolverHome />} />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/Any maths question/i)
    const solveBtn = screen.getByRole('button', { name: /solve with tiko/i })
    expect(solveBtn).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Solve 2(x + 3) = 14' }))
    expect(solveBtn).toBeEnabled()
  })

  it('renders Smart Notes library and empty state cleanly', async () => {
    mockApi({
      ...loggedInRoutes(),
      'GET /api/notes': { body: { documents: [], ai_available: true, max_mb: 15, max_pages: 60 } },
    })
    renderAt('/app/notes', <Route path="/app/notes" element={<NotesHome />} />)
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/Turn any chapter PDF/i)
    expect(await screen.findByText('Your library is empty')).toBeInTheDocument()
  })

  it('renders Settings appearance controls and switches to dark mode', async () => {
    const me = structuredClone(fixtures.me)
    mockApi({
      ...loggedInRoutes(),
      'PATCH /api/me': ({ json }) => ({ body: { user: { ...me.user, prefs: { ...me.user.prefs, ...(json as { prefs: object }).prefs } } } }),
    })
    renderAt('/app/settings', <Route path="/app/settings" element={<SettingsPage />} />)
    expect(await screen.findByRole('heading', { name: 'Make Velocity yours' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Dark · Obsidian/i }))
    expect(document.documentElement).toHaveClass('dark')
  })

  it('renders Evaluator Demo with Quick Learner (Student A) and Confused Learner (Student B)', async () => {
    mockApi({
      ...guestRoutes(),
      'GET /api/demo/a/progress': { body: structuredClone(fixtures.progress) },
      'GET /api/demo/b/progress': { body: structuredClone(fixtures.progress) },
    })
    renderAt('/evaluator', <Route path="/evaluator" element={<EvaluatorHome />} />)
    expect(await screen.findByRole('heading', { name: /Two students, the same mistake/i })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Student A' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Student B' })).toBeInTheDocument()
    expect(screen.getByText('Understands quickly')).toBeInTheDocument()
    expect(screen.getByText('Remains confused at first')).toBeInTheDocument()
  })
})
