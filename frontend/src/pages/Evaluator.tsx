// Evaluator-only demonstration: Student A (understands quickly) vs Student B (remains confused).
// Lives outside the student app, needs no account, and runs in a per-browser sandbox on the server.
import { useEffect, useState } from 'react'
import { Link, Outlet, useNavigate } from 'react-router-dom'
import { ArrowLeft, BookOpen, FlaskConical, NotebookPen, Play, ShieldCheck } from 'lucide-react'
import Tiko from '../components/Tiko'
import { Brand } from '../components/auth'
import { LanguageSelect, ServerBanner, ThemeToggle } from '../components/controls'
import { api, type Analytics, type DemoWho } from '../lib/api'
import { AreaProvider, useApp } from '../lib/app'
import { CHAPTER_DEMO_SCRIPTS, DEMO_SCRIPTS, type DemoScenario } from '../lib/demo'

export function EvaluatorShell() {
  return (
    <AreaProvider value={{ base: '/evaluator', evaluator: true }}>
      <div className="min-h-screen flex flex-col">
        <header className="sticky top-0 z-40 border-b border-subtle bg-[color-mix(in_oklab,var(--sidebar-background)_82%,transparent)] backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2.5 sm:px-6">
            <Brand />
            <span className="chip bg-[var(--interactive-fill)] text-white"><FlaskConical size={13} /> Evaluator Demo</span>
            <div className="ml-auto flex items-center gap-2">
              <ThemeToggle />
              <LanguageSelect />
              <Link to="/evaluator" className="btn-ghost hidden !py-2 !px-3.5 text-sm sm:inline-flex">Demo home</Link>
              <Link to="/" className="btn-soft hidden !py-2 !px-3.5 text-sm md:inline-flex"><ArrowLeft size={14} /> Landing</Link>
            </div>
          </div>
        </header>
        <ServerBanner />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8"><Outlet /></main>
      </div>
    </AreaProvider>
  )
}

const CARDS = [
  {
    who: 'a' as const,
    title: 'Student A',
    tag: 'Understands quickly',
    mood: 'celebrating' as const,
    tone: 'tone-blue',
    badgeCls: 'bg-[var(--interactive-fill)] text-white',
    stepNumCls: 'bg-[var(--interactive-fill)] text-white',
    steps: [
      'Reads Clue 1 (real-number counterexample)',
      'Rewrites the broken step accurately',
      'Passes the Misconception Trap on the first try',
      'Concept mastered · Perfect Correction + Trap Dodger badges',
    ],
  },
  {
    who: 'b' as const,
    title: 'Student B',
    tag: 'Remains confused at first',
    mood: 'confused' as const,
    tone: 'tone-gold',
    badgeCls: 'surface-gold font-extrabold',
    stepNumCls: 'bg-[var(--brand-fill)] text-white',
    steps: [
      'Clicks “I’m still confused” → simpler phrasing + visual balance scale',
      'Repeats the same mistake → TIKO detects repetition and adapts',
      'Fixes the step after smaller, scaffolded hints',
      'Falls into Trap #1 → worked analogy + fresh Trap #2 generated',
      'Passes Trap #2 · Unlocks Comeback Kid badge',
    ],
  },
]

export default function EvaluatorHome() {
  const nav = useNavigate()
  const { language } = useApp()
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [stats, setStats] = useState<Partial<Record<DemoWho, Analytics>>>({})

  useEffect(() => {
    (['a', 'b'] as DemoWho[]).forEach(w => api.demoProgress(w).then(p => setStats(s => ({ ...s, [w]: p }))).catch(() => { /* none yet */ }))
  }, [])

  const start = async (who: DemoWho, scenario: DemoScenario) => {
    setBusy(`${who}:${scenario}`); setErr(null)
    try {
      const sid = scenario === 'chapter'
        ? (await api.demoChapter(who, language)).session_id
        : await api.pollJob((await api.demoStart(who, language)).job_id)
      nav(`/evaluator/session/${sid}/tutor?demo=${who}`)
    } catch (e) { setErr((e as Error).message); setBusy(null) }
  }

  return (
    <div className="space-y-6">
      <section className="surface-hero p-6 sm:p-9">
        <div className="relative grid items-center gap-6 lg:grid-cols-[1.45fr_auto]">
          <div>
            <span className="chip bg-white/15 text-white ring-1 ring-white/25">
              <FlaskConical size={13} className="text-sun-300" /> Interactive Judge Walkthrough
            </span>
            <h1 className="mt-3 font-display text-2xl sm:text-[2.3rem] font-extrabold leading-tight">
              Two students, the same mistake, one adaptive tutor
            </h1>
            <p className="mt-2 max-w-3xl text-sm sm:text-base font-semibold text-white/80 leading-relaxed">
              Compare how TIKO adapts live to a fast learner (<b>Student A</b>) versus a learner who stays stuck (<b>Student B</b>). Replay on a handwritten algebra notebook (<span className="math text-white">2x + 5 = 15 → 2x = 15 + 5</span>) or a CBSE Class 10 Triangles BPT challenge. Each run resets its isolated sandbox and executes live against SymPy.
            </p>
          </div>
          <div className="hidden lg:block"><Tiko mood="explaining" size={148} orbit /></div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {CARDS.map(c => {
          const st = stats[c.who]
          return (
            <div key={c.who} className={`feature-card ${c.tone} p-6 flex flex-col`}>
              <div className="flex items-center gap-4 pb-4 border-b border-subtle">
                <div className="rounded-2xl bg-surface-2 p-1.5 border border-subtle shadow-xs">
                  <Tiko mood={c.mood} size={96} />
                </div>
                <div>
                  <span className={`chip ${c.badgeCls}`}>{c.tag}</span>
                  <h2 className="mt-1.5 text-2xl font-bold text-ink">{c.title}</h2>
                </div>
              </div>

              <ol className="mt-5 space-y-2.5 flex-1">
                {c.steps.map((s, i) => (
                  <li key={i} className="flex gap-3 text-sm font-semibold text-secondary">
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-extrabold ${c.stepNumCls}`}>{i + 1}</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>

              <div className="mt-4 text-xs font-bold text-muted">
                {DEMO_SCRIPTS[c.who].length} moves (notebook) · {CHAPTER_DEMO_SCRIPTS[c.who].length} moves (chapter) · all TIKO reactions live
              </div>

              {st && st.questions_attempted > 0 && (
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  {[
                    ['Corrected', st.mistakes_corrected],
                    ['Mastered', st.concepts_mastered],
                    ['Badges', st.badges.filter(b => b.earned).length],
                  ].map(([k, v]) => (
                    <div key={k} className="rounded-2xl border border-subtle bg-surface-2 px-2 py-2.5">
                      <div className="font-display text-lg font-bold text-ink tabular">{v}</div>
                      <div className="text-[11px] font-bold text-muted">{k} (last run)</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
                <button onClick={() => start(c.who, 'notebook')} disabled={!!busy} className="btn-primary w-full text-sm">
                  <NotebookPen size={17} /> {busy === `${c.who}:notebook` ? 'Analysing notebook…' : 'Handwritten notebook'}
                </button>
                <button onClick={() => start(c.who, 'chapter')} disabled={!!busy} className="btn-soft w-full text-sm">
                  <BookOpen size={17} /> {busy === `${c.who}:chapter` ? 'Checking working…' : 'Chapter challenge'}
                </button>
              </div>
              <div className="mt-2.5 flex items-center justify-center gap-1 text-[11px] font-bold text-muted">
                <Play size={11} /> Click either scenario to step through or auto-play
              </div>
            </div>
          )
        })}
      </div>

      {err && <p className="font-bold text-coral-600">{err}</p>}

      <div className="card flex items-start gap-3.5 p-5 text-sm font-semibold text-secondary">
        <ShieldCheck size={20} className="shrink-0 text-violet-600 mt-0.5" />
        <div>
          <b className="text-ink">Live backend execution:</b> Only the student inputs are scripted for deterministic replay. Every step goes through the real FastAPI pipeline: SymPy verifies the algebra, the misconception detector classifies repeated errors, and the adaptive state machine selects hints, visuals, and traps in an isolated sandbox.
        </div>
      </div>
    </div>
  )
}
