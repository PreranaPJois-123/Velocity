import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight, BarChart3, BookOpen, Dna, FlaskConical, GitBranch, Brain, Camera, CheckCircle2, FileText, Flame, History,
  NotebookPen, PlayCircle, Search, Sparkles, Target, Trophy, Upload, Zap,
} from 'lucide-react'
import { api, type Analytics, type Dna as DnaT, type NoteDocSummary } from '../lib/api'
import { useApp } from '../lib/app'
import { useAuth } from '../lib/auth'
import { BadgeIcon, MathText, Progress, Reveal, Ring, SectionHead, StatePanel } from '../components/ui'
import Tiko, { type TikoMood } from '../components/Tiko'
import WeeklyChart from '../components/WeeklyChart'

export function EmptyState({ mood, title, children, action }: { mood: TikoMood; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border-2 border-dashed border-strong bg-surface-2 px-5 py-7 text-center">
      <Tiko mood={mood} size={96} />
      <div className="mt-2 font-display font-bold text-ink">{title}</div>
      <p className="mt-1 max-w-sm text-sm font-semibold text-muted">{children}</p>
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  )
}

export function StatusChip({ r }: { r: Analytics['recent'][number] }) {
  return r.status === 'all_correct' ? <span className="chip bg-mint-50 text-mint-600 border border-mint-100">All correct</span>
    : r.mastered ? <span className="chip bg-mint-50 text-mint-600 border border-mint-100">Mastered</span>
      : r.corrected ? <span className="chip bg-sun-100 text-[var(--highlight-text)] border border-sun-300/70">Corrected</span>
        : r.status === 'needs_clarification' ? <span className="chip bg-violet-50 text-violet-700 border border-violet-100">Needs a check</span>
          : <span className="chip bg-coral-50 text-coral-600 border border-coral-100">In progress</span>
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

const QUICK = [
  { to: '/app/upload', title: 'Crime Scene', sub: 'Find your first broken step', icon: Camera, tone: 'tone-coral' },
  { to: '/app/solver', title: 'AI Solver', sub: 'Guide, steps or answer', icon: FlaskConical, tone: 'tone-blue' },
  { to: '/app/universe', title: 'Alternate Universe', sub: 'Explore mistake paths', icon: GitBranch, tone: 'tone-brand' },
  { to: '/app/notes', title: 'Smart Notes', sub: 'PDF → notes, quiz & cards', icon: FileText, tone: 'tone-mint' },
]

export default function Dashboard() {
  const { refreshKey } = useApp()
  const { user } = useAuth()
  const [a, setA] = useState<Analytics | null>(null)
  const [docs, setDocs] = useState<NoteDocSummary[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [dna, setDna] = useState<DnaT | null>(null)

  useEffect(() => {
    let alive = true
    api.progress().then(x => { if (alive) { setA(x); setErr(null) } }).catch(e => alive && setErr(e.message))
    api.notes().then(x => alive && setDocs(x.documents)).catch(() => alive && setDocs([]))
    api.dna().then(x => alive && setDna(x)).catch(() => {})
    return () => { alive = false }
  }, [refreshKey])

  if (err) return <StatePanel mood="confused" title="TIKO couldn’t load your dashboard">{err}</StatePanel>
  if (!a) {
    return (
      <div className="space-y-5">
        <div className="h-64 rounded-[2rem] shimmer" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map(i => <div key={i} className="h-28 rounded-[1.6rem] shimmer" />)}</div>
        <div className="h-72 rounded-[1.6rem] shimmer" />
      </div>
    )
  }

  const first = user?.full_name.split(' ')[0] ?? 'there'
  const fresh = a.questions_attempted === 0
  const earned = a.badges.filter(b => b.earned)
  const continueItem = a.recent.find(r => !r.mastered && r.status !== 'all_correct') ?? null
  const weak = a.profile.filter(p => p.label !== 'Mastered').slice(0, 4)
  const chapters = a.chapters.filter(c => c.questions_attempted > 0)
  const today = a.weekly[a.weekly.length - 1]
  const readyDocs = (docs ?? []).filter(d => d.status === 'ready')

  const line = fresh
    ? 'Let’s find where your thinking breaks, and fix it for good. Start with one solution or one chapter.'
    : a.mistakes_corrected > 0
      ? `You’ve fixed ${a.mistakes_corrected} mistake${a.mistakes_corrected > 1 ? 's' : ''} yourself. That’s real exam confidence building up.`
      : 'You’ve started tracing your thinking. Fix your first mistake to earn big XP!'

  return (
    <div className="space-y-6">
      {/* ================= HERO ================= */}
      <section className="surface-hero px-6 py-7 sm:px-9 sm:py-9">
        <svg className="pointer-events-none absolute right-0 top-0 h-full w-1/2 opacity-[0.12]" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden>
          <path d="M0 220 C 80 180, 120 260, 200 200 S 320 120, 400 160" stroke="white" strokeWidth="2" fill="none" strokeDasharray="6 8" />
          <path d="M0 120 C 100 60, 160 160, 260 90 S 360 40, 400 60" stroke="white" strokeWidth="2" fill="none" />
        </svg>
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.4fr_auto_auto]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip bg-white/15 ring-1 ring-white/25">{greeting()}</span>
              {a.streak > 0 && <span className="chip bg-sun-300 text-ink"><Flame size={13} /> {a.streak}-day streak</span>}
              {today && today.questions > 0 && <span className="chip bg-white/15 ring-1 ring-white/25">{today.questions} solved today</span>}
            </div>
            <h1 className="mt-4 text-3xl sm:text-[2.6rem] font-extrabold leading-[1.08]">
              Hi {first}, <span className="text-sun-300">ready to go further?</span>
            </h1>
            <p className="mt-3 max-w-xl text-[15px] font-semibold leading-relaxed text-white/80">{line}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {continueItem
                ? <Link to={`/app/session/${continueItem.id}`} className="btn-sun"><PlayCircle size={18} /> Continue where you left off</Link>
                : <Link to="/app/upload" className="btn-sun"><Upload size={18} /> Upload a solution</Link>}
              <Link to="/app/practice" className="btn bg-white/15 text-white ring-1 ring-white/25 hover:bg-white/25"><BookOpen size={17} /> Practise a chapter</Link>
            </div>
          </div>
          <div className="hidden lg:block"><Tiko mood={fresh ? 'encouraging' : a.mistakes_corrected > 0 ? 'celebrating' : 'idle'} size={190} orbit /></div>
          <div className="glass !bg-white/12 !border-white/20 flex items-center gap-4 rounded-3xl p-4 text-white lg:flex-col lg:p-5">
            <Ring value={a.level_progress} size={96}>
              <div><div className="text-[10px] font-extrabold uppercase tracking-wider text-white/70">Level</div><div className="font-display text-3xl font-extrabold leading-none">{a.level}</div></div>
            </Ring>
            <div className="lg:text-center">
              <div className="flex items-center gap-1 font-display text-xl font-extrabold"><Zap size={16} className="text-sun-300" fill="currentColor" />{a.xp} XP</div>
              <div className="text-xs font-bold text-white/65">{100 - a.level_progress} XP to level {a.level + 1}</div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= DNA snapshot (real data only) ================= */}
      {dna && dna.mistakes > 0 && (
        <Link to="/app/dna" className="card-interactive flex flex-wrap items-center gap-4 p-5">
          <span className="icon-tile tone-brand h-12 w-12"><Dna size={22} /></span>
          <div className="min-w-0 flex-1">
            <div className="kicker">Misconception DNA</div>
            <div className="mt-1 font-bold">{dna.insights[0] ?? 'Your learning fingerprint is forming.'}</div>
          </div>
          <div className="flex gap-1.5">{dna.strands.map(st => <span key={st.id} title={st.name} className="h-8 w-2.5 rounded-full" style={{ background: { not_seen: 'var(--border-strong)', needs_practice: 'var(--accent-error)', improving: 'var(--accent-highlight)', mastered: 'var(--accent-success)' }[st.state] }} />)}</div>
          <ArrowRight size={18} className="text-muted" />
        </Link>
      )}

      {/* ================= QUICK ACTIONS ================= */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {QUICK.map((q, i) => (
          <Reveal key={q.to} i={i}>
            <Link to={q.to} className={`feature-card group p-4 sm:p-5 ${q.tone}`}>
              <span className="icon-tile h-11 w-11 transition-transform duration-300 group-hover:scale-105"><q.icon size={20} strokeWidth={2.2} /></span>
              <div className="mt-4 font-display font-bold text-ink leading-tight">{q.title}</div>
              <div className="mt-0.5 text-xs sm:text-sm font-semibold text-muted">{q.sub}</div>
              <ArrowRight size={18} className="absolute right-4 top-5 text-muted opacity-60 transition group-hover:translate-x-1 group-hover:text-[var(--tone-text)] group-hover:opacity-100" />
            </Link>
          </Reveal>
        ))}
      </section>

      {/* ================= STATS ================= */}
      {!fresh && (
        <section aria-label="Your learning stats" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {[
            { l: 'Questions attempted', v: a.questions_attempted, i: NotebookPen, t: 'tone-brand' },
            { l: 'Mistakes found', v: a.mistakes_found, i: Search, t: 'tone-coral' },
            { l: 'Fixed by you', v: a.mistakes_corrected, i: CheckCircle2, t: 'tone-mint' },
            { l: 'Concepts mastered', v: a.concepts_mastered, i: Brain, t: 'tone-gold' },
          ].map((s, i) => (
            <Reveal key={s.l} i={i}>
              <div className="card flex items-center gap-3.5 p-4 sm:p-5">
                <span className={`icon-tile h-11 w-11 ${s.t}`}><s.i size={20} /></span>
                <div><div className="font-display text-2xl font-extrabold leading-none tabular">{s.v}</div><div className="mt-1 text-xs sm:text-sm font-bold text-muted">{s.l}</div></div>
              </div>
            </Reveal>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* ================= LEFT: learning ================= */}
        <div className="space-y-6 lg:col-span-2">
          {/* continue learning */}
          {continueItem ? (
            <div className="card relative overflow-hidden p-5 sm:p-6">
              <div className="relative flex flex-wrap items-center gap-5">
                <Tiko mood="encouraging" size={84} />
                <div className="min-w-0 flex-1">
                  <div className="kicker">Continue learning</div>
                  <div className="mt-1.5 text-lg font-bold"><MathText text={continueItem.question} /></div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <StatusChip r={continueItem} />
                    {continueItem.misconception && <span className="chip bg-violet-50 text-violet-700">{continueItem.misconception}</span>}
                  </div>
                </div>
                <Link to={`/app/session/${continueItem.id}`} className="btn-primary shrink-0">Fix it now <ArrowRight size={17} /></Link>
              </div>
            </div>
          ) : fresh && (
            <div className="card p-5 sm:p-6">
              <SectionHead icon={<Sparkles size={18} />} title="How Velocity works" sub="Your stats start at zero. Velocity never shows made-up numbers." />
              <ol className="grid gap-3 sm:grid-cols-3">
                {[
                  { icon: Camera, tint: 'tone-brand', t: 'Upload your working', d: 'Snap your handwritten maths or try a sample notebook.' },
                  { icon: Search, tint: 'tone-coral', t: 'See the broken step', d: 'TIKO checks every line with SymPy and circles the first slip.' },
                  { icon: CheckCircle2, tint: 'tone-mint', t: 'Fix it yourself', d: 'Progressive hints, then beat a trap question.' },
                ].map((s, i) => (
                  <li key={s.t} className={`panel p-4 ${s.tint}`}>
                    <div className="flex items-center justify-between"><span className="icon-tile h-10 w-10 !rounded-xl"><s.icon size={19} /></span><span className="font-display text-3xl font-extrabold text-muted">{i + 1}</span></div>
                    <div className="mt-3 font-bold text-ink">{s.t}</div>
                    <div className="mt-0.5 text-sm font-semibold text-secondary">{s.d}</div>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* chapter progress */}
          <div className="card p-5 sm:p-6">
            <SectionHead icon={<BookOpen size={18} />} title="Chapter-wise progress"
              sub={chapters.length ? `${chapters.length} of 14 chapters started` : 'CBSE Class 10 Mathematics'}
              right={<Link to="/app/practice" className="text-sm font-bold text-[var(--brand-text)] hover:underline">All chapters →</Link>} />
            {chapters.length === 0 ? (
              <EmptyState mood="thinking" title="No chapters started yet"
                action={<Link to="/app/practice" className="btn-soft !py-2.5 text-sm"><BookOpen size={16} /> Browse 14 chapters</Link>}>
                Pick a chapter, solve a question step by step, and your chapter progress appears here.
              </EmptyState>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {chapters.slice(0, 6).map((c, i) => {
                  const pct = c.questions_attempted ? Math.round((c.questions_completed / c.questions_attempted) * 100) : 0
                  return (
                    <Reveal key={c.slug} i={i}>
                      <Link to={`/app/practice/${c.slug}`} className="group block rounded-3xl border border-subtle bg-surface-2 p-4 transition hover:border-strong hover:bg-surface hover:shadow-[var(--shadow-card)]">
                        <div className="flex items-center gap-3">
                          <span className="icon-tile tone-brand h-10 w-10 font-display font-extrabold">{c.number}</span>
                          <div className="min-w-0 flex-1"><div className="truncate font-bold text-ink">{c.name}</div>
                            <div className="text-xs font-semibold text-muted">{c.questions_completed}/{c.questions_attempted} completed{c.accuracy != null && ` · ${Math.round(c.accuracy)}% accuracy`}</div></div>
                        </div>
                        <Progress value={pct} className="mt-3" />
                      </Link>
                    </Reveal>
                  )
                })}
              </div>
            )}
          </div>

          {/* weekly activity */}
          <div className="card p-5 sm:p-6">
            <SectionHead icon={<BarChart3 size={18} />} title="This week" sub="Questions solved and mistakes you corrected"
              right={<Link to="/app/progress" className="text-sm font-bold text-[var(--brand-text)] hover:underline">Full progress →</Link>} />
            <WeeklyChart data={a.weekly} />
          </div>

          {/* recent activity */}
          <div className="card p-5 sm:p-6">
            <SectionHead icon={<History size={18} />} title="Recent learning activity"
              right={a.recent.length > 0 && <Link to="/app/progress" className="text-sm font-bold text-violet-700 hover:underline">History →</Link>} />
            {a.recent.length === 0 ? (
              <EmptyState mood="encouraging" title="Nothing here yet"
                action={<Link to="/app/upload" className="btn-primary !py-2.5 text-sm"><Upload size={16} /> Analyse your first notebook</Link>}>
                Every solution you analyse shows up here with what TIKO found.
              </EmptyState>
            ) : (
              <ul className="divide-y divide-slate-border/70">
                {a.recent.slice(0, 6).map(r => (
                  <li key={r.id}>
                    <Link to={`/app/session/${r.id}`} className="group flex flex-wrap items-center gap-3 rounded-2xl px-2 py-3 transition hover:bg-paper">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${r.mastered || r.status === 'all_correct' ? 'bg-mint-500' : r.corrected ? 'bg-sun-400' : 'bg-coral-400'}`} />
                      <MathText text={r.question} className="min-w-0 flex-1 truncate text-ink" />
                      {r.misconception && <span className="chip bg-violet-50 text-violet-700 hidden sm:inline-flex">{r.misconception}</span>}
                      <StatusChip r={r} />
                      <span className="text-xs font-semibold text-muted tabular">{new Date(r.created * 1000).toLocaleDateString([], { day: 'numeric', month: 'short' })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* ================= RIGHT RAIL ================= */}
        <div className="space-y-6">
          {/* weak concepts */}
          <div className="card p-5">
            <SectionHead icon={<Target size={18} />} title="Concepts to strengthen" />
            {weak.length === 0 ? (
              <EmptyState mood={a.concepts_mastered > 0 ? 'mastered' : 'idle'} title={a.concepts_mastered > 0 ? 'No weak spots right now!' : 'TIKO is still learning about you'}>
                {a.concepts_mastered > 0 ? 'Everything you’ve met so far is mastered.' : 'Weak concepts appear after your first few mistakes.'}
              </EmptyState>
            ) : (
              <ul className="space-y-3">
                {weak.map(p => (
                  <li key={p.id} className="rounded-2xl bg-paper p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0"><div className="font-bold text-ink text-sm">{p.name}</div><div className="text-xs font-semibold text-muted">{p.concept}</div></div>
                      <span className={`chip shrink-0 ${p.label === 'Improving' ? 'bg-sun-50 text-sun-600' : 'bg-coral-50 text-coral-600'}`}>{p.label}</span>
                    </div>
                    <Progress value={p.progress} className="mt-2.5 !h-2" tint={p.label === 'Improving' ? 'bg-highlight' : 'bg-error'} />
                    {p.practice && <Link to={`/app/practice/${p.practice.chapter}?topic=${p.practice.topic}`} className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-violet-700 hover:underline">Practise {p.practice.topic_name} <ArrowRight size={12} /></Link>}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* smart notes */}
          <div className="card relative overflow-hidden p-5">
            <div className="relative">
              <SectionHead icon={<FileText size={18} />} tint="icon-tile tone-mint !rounded-xl" title="Smart Notes"
                right={<span className="chip bg-violet-100 text-[var(--brand-text)] !text-[10px]">NEW</span>} />
              {readyDocs.length === 0 ? (
                <div className="flex items-center gap-4">
                  <Tiko mood="analysing" size={80} />
                  <div><p className="text-sm font-semibold text-secondary">Upload a chapter PDF and get notes, formulas, a quiz and flashcards.</p>
                    <Link to="/app/notes" className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-mint-700 hover:underline">Try Smart Notes <ArrowRight size={14} /></Link></div>
                </div>
              ) : (
                <ul className="space-y-2">
                  {readyDocs.slice(0, 3).map(d => (
                    <li key={d.id}><Link to={`/app/notes/${d.id}`} className="flex items-center gap-3 rounded-2xl bg-white/80 p-3 ring-1 ring-slate-border/70 transition hover:ring-mint-300">
                      <span className="icon-tile tone-mint h-9 w-9 !rounded-xl"><FileText size={16} /></span>
                      <div className="min-w-0"><div className="truncate text-sm font-bold">{d.title}</div><div className="text-xs font-semibold text-muted">{d.counts?.flashcards ?? 0} flashcards · {d.counts?.mcqs ?? 0} quiz Qs</div></div>
                    </Link></li>
                  ))}
                  <li><Link to="/app/notes" className="inline-flex items-center gap-1 px-1 pt-1 text-sm font-bold text-mint-700 hover:underline">All documents <ArrowRight size={14} /></Link></li>
                </ul>
              )}
            </div>
          </div>

          {/* recommended */}
          {a.recommended && (
            <div className="rounded-[1.6rem] tint-sun p-5 border border-sun-200/70">
              <div className="kicker !text-[var(--highlight-text)]"><Sparkles size={12} /> TIKO recommends</div>
              <div className="mt-2 font-display font-bold text-ink">{a.recommended.name}</div>
              <div className="text-sm font-semibold text-secondary">{a.recommended.concept}</div>
              {a.recommended.practice && <Link to={`/app/practice/${a.recommended.practice.chapter}?topic=${a.recommended.practice.topic}`} className="btn-sun mt-4 !py-2.5 text-sm">Practise this <ArrowRight size={15} /></Link>}
            </div>
          )}

          {/* achievements */}
          <div className="card p-5">
            <SectionHead icon={<Trophy size={18} />} tint="icon-tile tone-gold !rounded-xl" title="Achievements" sub={`${earned.length} of ${a.badges.length} earned`}
              right={<Link to="/app/achievements" className="text-sm font-bold text-violet-700 hover:underline">All →</Link>} />
            <div className="grid grid-cols-4 gap-3">
              {a.badges.slice(0, 8).map((b, i) => (
                <motion.div key={b.id} title={`${b.name}: ${b.description}`} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: i * 0.04 }} className="flex justify-center">
                  <BadgeIcon icon={b.icon} earned={b.earned} size={18} />
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
