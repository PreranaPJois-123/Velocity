import { Component, lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { AppProvider } from './lib/app'
import { AuthProvider } from './lib/auth'
import { ThemeProvider } from './lib/theme'
import { GuestOnly, RequireAuth } from './components/auth'
import { PageLoader } from './components/PageLoader'
// Pages are loaded on demand: each route downloads only its own code (see vite.config.ts for vendor chunks).
// `named` adapts modules that export several pages, so React.lazy can still load them one by one.
const named = <M extends Record<string, unknown>, K extends keyof M>(load: () => Promise<M>, key: K) =>
  lazy(() => load().then(m => ({ default: m[key] as ComponentType })))

const AppShell = lazy(() => import('./components/AppShell'))
const Landing = lazy(() => import('./pages/Landing'))
const authPages = () => import('./pages/Auth')
const Login = named(authPages, 'Login')
const Register = named(authPages, 'Register')
const ForgotPassword = named(authPages, 'ForgotPassword')
const ResetPassword = named(authPages, 'ResetPassword')
const Welcome = lazy(() => import('./pages/Welcome'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Upload = lazy(() => import('./pages/Upload'))
const Analysis = lazy(() => import('./pages/Analysis'))
const SessionLayout = lazy(() => import('./pages/SessionLayout'))
const RedPen = lazy(() => import('./pages/RedPen'))
const MapPage = lazy(() => import('./pages/MapPage'))
const Tutor = lazy(() => import('./pages/Tutor'))
const practice = () => import('./pages/Practice')
const PracticeList = named(practice, 'PracticeList')
const ChapterPage = named(practice, 'ChapterPage')
const QuestionPage = named(practice, 'QuestionPage')
const ProgressPage = lazy(() => import('./pages/Progress'))
const Achievements = lazy(() => import('./pages/Achievements'))
const Profile = lazy(() => import('./pages/Profile'))
const notes = () => import('./pages/SmartNotes')
const NotesHome = named(notes, 'NotesHome')
const NoteWorkspace = named(notes, 'NoteWorkspace')
const evaluator = () => import('./pages/Evaluator')
const EvaluatorHome = named(evaluator, 'default')
const EvaluatorShell = named(evaluator, 'EvaluatorShell')
const solver = () => import('./pages/Solver')
const SolverHome = named(solver, 'SolverHome')
const SolverSessionPage = named(solver, 'SolverSessionPage')
const UniversePage = lazy(() => import('./pages/Universe'))
const DnaPage = lazy(() => import('./pages/DnaPage'))
const SettingsPage = lazy(() => import('./pages/Settings'))
const AdminUsage = lazy(() => import('./pages/AdminUsage'))

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (this.state.error) {
      return (
        <div className="p-10">
          <div className="card mx-auto max-w-lg p-8 text-center">
            <h2 className="text-xl font-bold text-ink">Oops — TIKO tripped over something</h2>
            <p className="mt-2 text-secondary font-semibold leading-relaxed">{this.state.error.message}</p>
            <div className="mt-6 flex justify-center"><a href="/app" className="btn-primary">Back to dashboard</a></div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function NotFound({ home = '/app' }: { home?: string }) {
  return (
    <div className="card mx-auto max-w-lg p-8 text-center">
      <h2 className="text-xl font-bold text-ink">This page wandered off</h2>
      <p className="mt-2 text-secondary font-semibold leading-relaxed">TIKO looked everywhere but couldn’t find it.</p>
      <div className="mt-6 flex justify-center"><Link to={home} className="btn-primary">Go back</Link></div>
    </div>
  )
}

const sessionRoutes = (
  <Route path="session/:sid" element={<SessionLayout />}>
    <Route index element={<RedPen />} />
    <Route path="map" element={<MapPage />} />
    <Route path="tutor" element={<Tutor />} />
  </Route>
)

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
        <AppProvider>
          <BrowserRouter>
            <Suspense fallback={<div className="mx-auto max-w-7xl p-6 sm:p-10"><PageLoader /></div>}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
              <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
              <Route path="/forgot-password" element={<GuestOnly><ForgotPassword /></GuestOnly>} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/welcome" element={<RequireAuth allowNotOnboarded><Welcome /></RequireAuth>} />

              {/* the student app — every route requires a logged-in, onboarded student */}
              <Route path="/app" element={<RequireAuth><AppShell /></RequireAuth>}>
                <Route index element={<Dashboard />} />
                <Route path="upload" element={<Upload />} />
                <Route path="analyse/:jobId" element={<Analysis />} />
                {sessionRoutes}
                <Route path="practice" element={<PracticeList />} />
                <Route path="practice/:chapter" element={<ChapterPage />} />
                <Route path="practice/:chapter/q/:qid" element={<QuestionPage />} />
                <Route path="notes" element={<NotesHome />} />
                <Route path="notes/:docId" element={<NoteWorkspace />} />
                <Route path="solver" element={<SolverHome />} />
                <Route path="solver/:id" element={<SolverSessionPage />} />
                <Route path="universe" element={<UniversePage />} />
                <Route path="dna" element={<DnaPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="admin/usage" element={<AdminUsage />} />
                <Route path="progress" element={<ProgressPage />} />
                <Route path="achievements" element={<Achievements />} />
                <Route path="profile" element={<Profile />} />
                <Route path="*" element={<NotFound />} />
              </Route>

              {/* evaluator-only Student A / B demonstration — not linked from the student app */}
              <Route path="/evaluator" element={<EvaluatorShell />}>
                <Route index element={<EvaluatorHome />} />
                {sessionRoutes}
                <Route path="*" element={<NotFound home="/evaluator" />} />
              </Route>

              <Route path="*" element={<div className="p-10"><NotFound home="/" /></div>} />
            </Routes>
            </Suspense>
          </BrowserRouter>
        </AppProvider>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}
