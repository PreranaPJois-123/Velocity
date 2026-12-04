import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Activity, BarChart3, BookOpen, ChevronDown, Dna, FileText, FlaskConical, Home, LayoutGrid, LogOut, Medal, Search, Settings, UserRound, X, Zap } from 'lucide-react'
import { Wordmark } from './Brand'
import { LanguageSelect, ServerBanner, ThemeToggle } from './controls'
import { PageLoader } from './ui'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import Tiko from './Tiko'
import { AreaProvider, useApp } from '../lib/app'
import { useAuth } from '../lib/auth'
import { useTheme } from '../lib/theme'
import { api } from '../lib/api'

type NavItem = { to: string; label: string; short: string; icon: typeof Home; end: boolean; fresh?: boolean }
const LEARN: NavItem[] = [
  { to: '/app', label: 'Dashboard', short: 'Home', icon: Home, end: true },
  { to: '/app/upload', label: 'Maths Crime Scene', short: 'Crime Scene', icon: Search, end: false },
  { to: '/app/solver', label: 'AI Solver', short: 'Solver', icon: FlaskConical, end: false, fresh: true },
  { to: '/app/practice', label: 'Challenges', short: 'Challenges', icon: BookOpen, end: false },
  { to: '/app/notes', label: 'Smart Notes', short: 'Notes', icon: FileText, end: false },
]
const INSIGHTS: NavItem[] = [
  { to: '/app/dna', label: 'Misconception DNA', short: 'DNA', icon: Dna, end: false, fresh: true },
  { to: '/app/progress', label: 'Progress', short: 'Progress', icon: BarChart3, end: false },
  { to: '/app/achievements', label: 'Badges', short: 'Badges', icon: Medal, end: false },
]
const SETTINGS: NavItem = { to: '/app/settings', label: 'Settings', short: 'Settings', icon: Settings, end: false }
const ADMIN: NavItem = { to: '/app/admin/usage', label: 'AI usage (admin)', short: 'Usage', icon: Activity, end: false }
const NAV = [...LEARN, ...INSIGHTS, SETTINGS]

function UserMenu() {
  const { user, logout } = useAuth()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  if (!user) return null
  const signOut = async () => { setOpen(false); await logout(); nav('/login', { replace: true }) }
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="topbar-control flex items-center gap-2 py-1 pl-1 pr-2.5 text-sm font-bold cursor-pointer"
      >
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-[var(--brand-fill)] text-xs font-extrabold text-white">
          {user.full_name[0]?.toUpperCase()}
        </span>
        <span className="hidden max-w-[9rem] truncate md:inline">{user.full_name.split(' ')[0]}</span>
        <ChevronDown size={14} className="hidden text-muted sm:block" />
      </button>
      {open && (
        <div role="menu" className="card absolute right-0 top-full z-50 mt-2 w-60 p-2">
          <div className="px-3 py-2">
            <div className="truncate font-bold text-ink">{user.full_name}</div>
            <div className="truncate text-xs font-semibold text-muted">{user.email}</div>
          </div>
          <div className="my-1 h-px bg-slate-border/80" />
          <Link role="menuitem" to="/app/profile" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-secondary hover:bg-hover hover:text-ink">
            <UserRound size={16} /> My profile
          </Link>
          <button role="menuitem" onClick={signOut} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-bold text-secondary hover:bg-hover hover:text-ink cursor-pointer">
            <LogOut size={16} /> Log out
          </button>
        </div>
      )}
    </div>
  )
}

function SideLink({ n }: { n: NavItem }) {
  return (
    <NavLink to={n.to} end={n.end}
      className={({ isActive }) => `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14.5px] font-bold transition-colors ${isActive ? 'text-ink' : 'text-secondary hover:bg-hover hover:text-ink'}`}>
      {({ isActive }) => (
        <>
          {isActive && <motion.span layoutId="nav-pill" className="nav-active absolute inset-0 rounded-xl" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
          <n.icon size={18} strokeWidth={2.2} className={`relative shrink-0 transition-colors ${isActive ? 'text-[var(--brand-text)]' : 'text-muted group-hover:text-secondary'}`} />
          <span className="relative">{n.label}</span>
          {n.fresh && <span className="relative ml-auto chip !px-2 !py-0.5 !text-[10px] bg-violet-100 text-[var(--brand-text)]">NEW</span>}
        </>
      )}
    </NavLink>
  )
}

export default function AppShell() {
  const { refreshKey } = useApp()
  const { reducedMotion } = useTheme()
  const [xp, setXp] = useState<{ level: number; progress: number; xp: number } | null>(null)
  const [more, setMore] = useState(false)
  const { user } = useAuth()
  const loc = useLocation()

  useEffect(() => {
    api.progress().then(a => setXp({ level: a.level, progress: a.level_progress, xp: a.xp })).catch(() => setXp(null))
  }, [refreshKey, loc.pathname])
  // Navigating anywhere closes the More sheet (state adjusted during render, as React recommends).
  const [path, setPath] = useState(loc.pathname)
  if (path !== loc.pathname) { setPath(loc.pathname); setMore(false) }
  useEffect(() => { window.scrollTo({ top: 0 }) }, [loc.pathname])
  // The More sheet is a modal: Escape closes it, focus moves in and returns to the button afterwards.
  const moreBtn = useRef<HTMLButtonElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!more) return
    const opener = moreBtn.current
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMore(false) }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); opener?.focus() }
  }, [more])

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'user'}>
    <AreaProvider value={{ base: '/app', evaluator: false }}>
      <div className="min-h-screen lg:pl-[17rem]">
        {/* ---------- desktop sidebar ---------- */}
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-[17rem] flex-col border-r border-subtle bg-sidebar px-4 py-5 lg:flex">
          <div className="px-2"><Wordmark to="/app" sub="CBSE Class 10" /></div>
          <nav aria-label="Main" className="mt-6 flex-1 space-y-5 overflow-y-auto scroll-thin pr-1">
            <div>
              <div className="nav-label">Learn</div>
              <div className="flex flex-col gap-0.5">{LEARN.map(n => <SideLink key={n.to} n={n} />)}</div>
            </div>
            <div>
              <div className="nav-label">Insights</div>
              <div className="flex flex-col gap-0.5">{INSIGHTS.map(n => <SideLink key={n.to} n={n} />)}</div>
            </div>
            <div>
              <div className="nav-label">You</div>
              <div className="flex flex-col gap-0.5"><SideLink n={SETTINGS} />{user?.is_admin && <SideLink n={ADMIN} />}</div>
            </div>
          </nav>

          <div className="mt-4">
            <Link to="/app/achievements" className="card-interactive block !rounded-2xl !bg-surface-2 p-3.5">
              <div className="flex items-center gap-3">
                <Tiko mood={xp && xp.xp > 0 ? 'celebrating' : 'encouraging'} size={52} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-[var(--highlight-text)]"><Zap size={12} fill="currentColor" /> Level {xp?.level ?? 1}</div>
                  <div className="font-display text-lg font-extrabold leading-tight text-ink">{xp?.xp ?? 0} XP</div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                    <div className="h-full rounded-full bg-highlight" style={{ width: `${xp?.progress ?? 0}%` }} />
                  </div>
                </div>
              </div>
            </Link>
            <div className="mt-3 px-2 text-[11px] font-semibold text-muted">Learn smarter. Think faster. Go further.</div>
          </div>
        </aside>

        {/* ---------- top bar ---------- */}
        <header className="sticky top-0 z-30 border-b border-subtle bg-[color-mix(in_oklab,var(--sidebar-background)_82%,transparent)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
            <div className="lg:hidden"><Wordmark to="/app" size="sm" /></div>
            <div className="hidden lg:block text-sm font-bold text-muted">Learn smarter. Think faster. Go further.</div>
            <div className="ml-auto flex min-w-0 items-center gap-2">
              {xp && xp.xp > 0 && (
                <Link to="/app/achievements" title={`${xp.xp} XP earned`}
                  className="topbar-control hidden sm:flex lg:hidden items-center gap-2 px-3 py-1.5">
                  <Zap size={14} className="text-highlight" fill="currentColor" />
                  <span className="whitespace-nowrap text-xs font-extrabold text-ink">Lv {xp.level}</span>
                </Link>
              )}
              <ThemeToggle />
              <LanguageSelect />
              <UserMenu />
            </div>
          </div>
        </header>

        <ServerBanner />

        <main className="mx-auto w-full max-w-7xl px-4 pt-6 pb-28 sm:px-6 sm:pt-8 lg:px-8 lg:pb-12">
          <motion.div key={loc.pathname.split('/').slice(0, 4).join('/')} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}>
            <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
          </motion.div>
        </main>

        {/* ---------- mobile bottom navigation ---------- */}
        <nav aria-label="Main (mobile)" className="fixed inset-x-0 bottom-0 z-40 border-t border-subtle bg-[color-mix(in_oklab,var(--sidebar-background)_92%,transparent)] px-1.5 pb-[max(env(safe-area-inset-bottom),0.4rem)] pt-1.5 backdrop-blur-xl lg:hidden">
          <div className="mx-auto grid max-w-xl grid-cols-5">
            {[LEARN[0], LEARN[1], LEARN[2], LEARN[4]].map(n => (
              <NavLink key={n.to} to={n.to} end={n.end}
                className={({ isActive }) => `flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-extrabold transition ${isActive ? 'text-[var(--brand-text)]' : 'text-muted'}`}>
                {({ isActive }) => (
                  <>
                    <span className={`grid h-8 w-12 place-items-center rounded-full transition ${isActive ? 'nav-active' : ''}`}><n.icon size={17} strokeWidth={2.3} /></span>
                    <span className="truncate max-w-full">{n.short}</span>
                  </>
                )}
              </NavLink>
            ))}
            <button ref={moreBtn} onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more} className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-extrabold cursor-pointer ${more ? 'text-[var(--brand-text)]' : 'text-muted'}`}>
              <span className={`grid h-8 w-12 place-items-center rounded-full ${more ? 'nav-active' : ''}`}><LayoutGrid size={17} strokeWidth={2.3} /></span>More
            </button>
          </div>
        </nav>
        <AnimatePresence>
          {more && (
            <>
              <motion.div className="fixed inset-0 z-40 bg-ink/30 backdrop-blur-sm lg:hidden dark:bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMore(false)} />
              <motion.div role="dialog" aria-modal="true" aria-label="More sections" className="fixed inset-x-0 bottom-0 z-50 rounded-t-[2rem] border-t border-subtle bg-elevated p-5 pb-8 lg:hidden"
                initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}>
                <div className="mb-4 flex items-center justify-between"><span className="font-display text-lg font-bold">All sections</span>
                  <button ref={closeBtn} onClick={() => setMore(false)} className="rounded-xl p-2 text-muted hover:bg-hover cursor-pointer" aria-label="Close"><X size={18} /></button></div>
                <div className="grid grid-cols-3 gap-2.5">
                  {[...NAV, ...(user?.is_admin ? [ADMIN] : []), { ...SETTINGS, to: '/app/profile', label: 'Profile', short: 'Profile', icon: UserRound }].map(n => (
                    <NavLink key={n.to + n.label} to={n.to} end={n.end} onClick={() => setMore(false)}
                      className={({ isActive }) => `flex flex-col items-center gap-2 rounded-2xl border p-3 text-center text-xs font-bold ${isActive ? 'nav-active border-transparent text-[var(--brand-text)]' : 'border-subtle bg-surface-2 text-secondary'}`}>
                      <n.icon size={20} strokeWidth={2.2} />{n.short}
                    </NavLink>
                  ))}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </AreaProvider>
    </MotionConfig>
  )
}
