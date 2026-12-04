// Challenges — CBSE Class 10 Mathematics (2026–27).
//   /app/practice                         PracticeList: choose a chapter (7 units, 14 chapters)
//   /app/practice/:chapter?topic=&level=  ChapterPage: choose a topic + difficulty → questions & common mistakes
//   /app/practice/:chapter/q/:qid         QuestionPage: write the working → Red Pen → TIKO tutor
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  AlertTriangle, ArrowRight, BarChart3, BookOpen, Box, Check, CheckCircle2, ChevronRight,
  CircleDot, Grid3x3, Hash, History, Info, Lightbulb, ListChecks, Plus, Send, Sigma,
  Target, Trash2, Triangle, TriangleRight,
} from 'lucide-react'
import {
  api, type ChapterCard, type ChapterDetail, type ChapterStats, type Curriculum, type Difficulty,
  type PracticeQuestion, type QTable, type QuestionDetail,
} from '../lib/api'
import { useApp } from '../lib/app'
import { PageTitle, StatePanel, TikoSays } from '../components/ui'
import Tiko from '../components/Tiko'

const UNIT_STYLE: Record<number, { icon: typeof Hash; tint: string; border: string; ring: string; text: string }> = {
  1: { icon: Hash, tint: 'from-violet-50', border: 'border-violet-200/70', ring: 'icon-tile tone-brand', text: 'text-[var(--brand-text)]' },
  2: { icon: Sigma, tint: 'from-sky-50', border: 'border-sky-200/70', ring: 'icon-tile tone-blue', text: 'text-[var(--interactive-text)]' },
  3: { icon: Grid3x3, tint: 'from-mint-50', border: 'border-mint-200/70', ring: 'icon-tile tone-mint', text: 'text-[var(--success-text)]' },
  4: { icon: Triangle, tint: 'from-sun-50', border: 'border-sun-300/60', ring: 'icon-tile tone-gold', text: 'text-[var(--highlight-text)]' },
  5: { icon: TriangleRight, tint: 'from-coral-50', border: 'border-coral-200/70', ring: 'icon-tile tone-coral', text: 'text-[var(--error-text)]' },
  6: { icon: Box, tint: 'from-violet-50', border: 'border-violet-200/70', ring: 'icon-tile tone-brand', text: 'text-[var(--brand-text)]' },
  7: { icon: BarChart3, tint: 'from-sky-50', border: 'border-sky-200/70', ring: 'icon-tile tone-blue', text: 'text-[var(--interactive-text)]' },
}

const LEVELS: { id: Difficulty; label: string; blurb: string }[] = [
  { id: 'foundation', label: 'Foundation', blurb: 'One idea at a time' },
  { id: 'board', label: 'Board Exam Level', blurb: 'Typical CBSE board questions' },
  { id: 'advanced', label: 'Advanced Practice', blurb: 'Multi-step & situational' },
]

const LEVEL_CHIP: Record<Difficulty, string> = {
  foundation: 'bg-mint-50 text-mint-600 border border-mint-100',
  board: 'bg-violet-50 text-violet-700 border border-violet-100',
  advanced: 'bg-coral-50 text-coral-600 border border-coral-100',
}

export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1 text-sm font-bold text-muted">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <ChevronRight size={14} className="text-muted" />}
          {it.to ? <Link to={it.to} className="hover:text-[var(--brand-text)] hover:underline">{it.label}</Link> : <span className="text-ink">{it.label}</span>}
        </span>
      ))}
    </nav>
  )
}

const ROOT_CRUMBS = [{ label: 'CBSE Class 10', to: '/app/practice' }, { label: 'Mathematics', to: '/app/practice' }]

function Bar({ value, className = '' }: { value: number; className?: string }) {
  return (
    <div className={`h-2 overflow-hidden rounded-full bg-paper border border-slate-border/60 ${className}`}>
      <motion.div
        className="h-full rounded-full bg-gradient-to-r from-violet-600 to-sky-500"
        initial={{ width: 0 }}
        animate={{ width: `${Math.min(100, Math.max(0, value))}%` }}
        transition={{ duration: 0.6 }}
      />
    </div>
  )
}

function StatPill({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-border bg-white px-4 py-3 shadow-xs">
      <div className="font-display text-xl font-bold text-ink tabular">{value}</div>
      <div className="text-[11px] font-bold text-muted mt-0.5">{label}</div>
    </div>
  )
}

function progressLine(p: ChapterStats, total: number) {
  if (!p.questions_attempted) return 'Not started yet'
  return `${p.questions_completed} of ${total} completed` + (p.accuracy != null ? ` · ${p.accuracy}% accuracy` : '')
}

// ================================================================== 1. Choose your chapter

export function PracticeList() {
  const [data, setData] = useState<Curriculum | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { api.curriculum().then(setData).catch(e => setErr(e.message)) }, [])

  if (err) return <StatePanel mood="confused" title="Couldn’t load the chapters">{err}</StatePanel>
  const o = data?.overall

  return (
    <div>
      <Breadcrumb items={[{ label: 'CBSE Class 10' }, { label: 'Mathematics' }]} />
      <PageTitle
        kicker="Challenges" mood="encouraging"
        title="CBSE Class 10 Chapter Challenges"
        sub="Pick a chapter, choose a topic and difficulty level, and write your working step by step — TIKO verifies every line."
        right={data && (
          <span className="chip border border-slate-border bg-white text-secondary py-1.5 px-3.5">
            <BookOpen size={14} className="text-violet-600" /> Syllabus {data.syllabus} · {data.units.length} units · {data.units.reduce((n, u) => n + u.chapters.length, 0)} chapters
          </span>
        )}
      />

      {o && (o.questions_attempted > 0 ? (
        <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <StatPill label="Chapters started" value={o.chapters_attempted} />
          <StatPill label="Topics practised" value={o.topics_practised} />
          <StatPill label="Completed" value={o.questions_completed} />
          <StatPill label="Mistakes found" value={o.mistakes_identified} />
          <StatPill label="Corrected" value={o.mistakes_corrected} />
          <StatPill label="First-try accuracy" value={o.accuracy != null ? `${o.accuracy}%` : '—'} />
          <StatPill label="Mastered" value={o.concepts_mastered} />
        </div>
      ) : (
        <div className="card mb-8 flex flex-wrap items-center gap-4 bg-gradient-to-r from-violet-50/80 via-white to-sky-50/40 p-5 sm:p-6">
          <Tiko mood="encouraging" size={88} />
          <div className="min-w-0 flex-1">
            <div className="font-bold text-ink text-base sm:text-lg">Your chapter mastery starts with one question</div>
            <p className="text-sm font-semibold text-secondary mt-0.5">
              Choose any chapter below. Write your steps — TIKO verifies them live with SymPy, circles the first slip if any, and coaches you to the fix.
            </p>
          </div>
        </div>
      ))}

      {!data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map(i => <div key={i} className="h-56 rounded-3xl shimmer" />)}
        </div>
      )}

      <div className="space-y-10">
        {data?.units.map(u => {
          const st = UNIT_STYLE[u.number] ?? UNIT_STYLE[1]
          const I = st.icon
          return (
            <section key={u.number} aria-labelledby={`unit-${u.number}`}>
              <div className="mb-4 flex items-center gap-3">
                <span className={`h-10 w-10 ${st.ring}`}>
                  <I size={19} />
                </span>
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Unit {u.number}</div>
                  <h2 id={`unit-${u.number}`} className="text-lg sm:text-xl font-bold leading-tight text-ink">{u.name}</h2>
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {u.chapters.map((c, i) => <ChapterTile key={c.slug} c={c} delay={i * 0.04} st={st} />)}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function ChapterTile({ c, delay, st }: { c: ChapterCard; delay: number; st: typeof UNIT_STYLE[number] }) {
  const p = c.progress
  const pct = c.question_count ? (100 * p.questions_completed) / c.question_count : 0
  const started = p.questions_attempted > 0
  const Icon = st.icon
  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className={`card-interactive flex h-full flex-col bg-gradient-to-br ${st.tint} via-white to-white p-5`}
    >
      <div className="flex items-center gap-2">
        <span className="chip bg-[var(--brand-fill)] text-white">Chapter {c.number}</span>
        <span className="ml-auto chip border border-slate-border bg-white text-secondary">
          <ListChecks size={13} className="text-violet-600" /> {c.question_count} Qs
        </span>
      </div>
      <div className="mt-3.5 flex items-start gap-2.5">
        <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl border ${st.border} bg-white ${st.text}`}>
          <Icon size={16} />
        </span>
        <div>
          <h3 className="text-lg font-bold leading-snug text-ink">{c.name}</h3>
          <p className="mt-1 text-xs sm:text-sm font-semibold text-secondary line-clamp-2">{c.description}</p>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap gap-1.5">
        {c.topics.map(t => (
          <span key={t.id} className="rounded-lg border border-slate-border/80 bg-white px-2.5 py-0.5 text-[11px] font-bold text-secondary">
            {t.name}
          </span>
        ))}
      </div>

      <div className="mt-auto pt-5">
        <div className="flex items-center justify-between text-xs font-bold text-secondary">
          <span>{progressLine(p, c.question_count)}</span>
          {p.mistakes_corrected > 0 && <span className="text-mint-600">{p.mistakes_corrected} fixed</span>}
        </div>
        <Bar value={pct} className="mt-2" />
        <Link to={`/app/practice/${c.slug}`} className="btn-primary mt-4 w-full !py-2.5 text-sm">
          {started ? 'Continue Chapter' : 'Start Chapter'} <ArrowRight size={16} />
        </Link>
      </div>
    </motion.article>
  )
}

// ================================================================== 2. Chapter → topic → difficulty → questions

export function ChapterPage() {
  const { chapter } = useParams()
  const [params, setParams] = useSearchParams()
  const topic = params.get('topic')
  const level = (params.get('level') as Difficulty | null) || null
  const [ch, setCh] = useState<ChapterDetail | null>(null)
  const [qs, setQs] = useState<{ key: string; list: PracticeQuestion[] } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const key = `${chapter}|${topic}|${level}`

  useEffect(() => { api.chapter(chapter!).then(setCh).catch(e => setErr(e.message)) }, [chapter])
  useEffect(() => {
    if (!topic) return
    api.chapterQuestions(chapter!, topic, level).then(r => setQs({ key, list: r.questions })).catch(e => setErr(e.message))
  }, [chapter, topic, level, key])

  const set = (k: 'topic' | 'level', v: string | null) => {
    const n = new URLSearchParams(params)
    if (v) n.set(k, v); else n.delete(k)
    if (k === 'topic') n.delete('level')
    setParams(n, { replace: k === 'level' })
  }

  if (err) return <StatePanel mood="confused" title="Couldn’t open this chapter" action={<Link to="/app/practice" className="btn-primary">All chapters</Link>}>{err}</StatePanel>
  if (!ch || ch.slug !== chapter) return <div className="space-y-4"><div className="h-40 rounded-3xl shimmer" /><div className="h-64 rounded-3xl shimmer" /></div>

  const t = ch.topics.find(x => x.id === topic) ?? null
  const list = qs && qs.key === key ? qs.list : null
  const mistakes = ch.misconceptions.filter(m => !topic || m.topic === topic)
  const st = UNIT_STYLE[ch.unit] ?? UNIT_STYLE[1]
  const total = ch.topics.reduce((n, x) => n + x.question_count, 0)

  return (
    <div>
      <Breadcrumb items={[...ROOT_CRUMBS, t ? { label: ch.name, to: `/app/practice/${ch.slug}` } : { label: ch.name }, ...(t ? [{ label: t.name }] : [])]} />

      <header className={`card mb-6 overflow-hidden bg-gradient-to-br ${st.tint} via-white to-white`}>
        <div className="flex flex-wrap items-center gap-5 p-6">
          <div className="min-w-0 flex-1">
            <div className={`text-xs font-extrabold uppercase tracking-wider ${st.text}`}>Unit {ch.unit} · {ch.unit_name} · Chapter {ch.number}</div>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl text-ink">{ch.name}</h1>
            <p className="mt-1 max-w-2xl text-sm sm:text-base font-semibold text-secondary">{ch.description}</p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
            {([
              ['Completed', `${ch.progress.questions_completed}/${total}`],
              ['Topics', `${ch.progress.topics_practised}/${ch.topics.length}`],
              ['Mistakes found', ch.progress.mistakes_identified],
              ['Corrected', ch.progress.mistakes_corrected],
              ['Accuracy', ch.progress.accuracy != null ? `${ch.progress.accuracy}%` : '—'],
            ] as [string, ReactNode][]).map(([k, v]) => (
              <div key={k} className="rounded-2xl border border-slate-border bg-white px-3 py-2.5 shadow-xs">
                <div className="font-display text-lg font-bold text-ink tabular">{v}</div>
                <div className="text-[11px] font-bold text-muted">{k}</div>
              </div>
            ))}
          </div>
        </div>
      </header>

      {/* TOPIC SELECTION */}
      <section aria-labelledby="topics">
        <h2 id="topics" className="mb-3 text-lg font-bold text-ink">{t ? '1. Topic selected' : '1. Choose a topic'}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ch.topics.map(x => {
            const active = x.id === topic
            const done = x.progress.questions_completed
            return (
              <button
                key={x.id}
                onClick={() => set('topic', active ? null : x.id)}
                aria-pressed={active}
                className={`card flex flex-col p-4 text-left transition cursor-pointer ${
                  active ? 'border-violet-500 ring-4 ring-violet-100 bg-violet-50/40' : 'hover:-translate-y-0.5 hover:border-violet-300'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${active ? 'bg-violet-600 text-white' : 'bg-paper border border-slate-border text-violet-600'}`}>
                    {active ? <Check size={14} strokeWidth={3} /> : <CircleDot size={14} />}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold leading-snug text-ink">{x.name}</div>
                    <div className="text-xs sm:text-sm font-semibold text-muted mt-0.5">{x.summary}</div>
                  </div>
                </div>
                <div className="mt-auto pt-3.5 text-xs font-bold text-muted">
                  {x.question_count} questions · {done ? `${done} completed` : 'not started'}
                  <Bar value={x.question_count ? (100 * done) / x.question_count : 0} className="mt-1.5" />
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {!t && (
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="card flex items-center gap-4 p-6">
            <Tiko mood="explaining" size={96} />
            <div>
              <div className="font-bold text-ink">Select a topic above to view questions</div>
              <p className="text-sm font-semibold text-secondary mt-1">
                Every question aligns with the 2026–27 CBSE Class 10 syllabus across Foundation, Board Exam Level, and Advanced Practice.
              </p>
            </div>
          </div>
          <SyllabusNotes ch={ch} />
        </div>
      )}

      {t && (
        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_320px]">
          <section aria-labelledby="questions">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h2 id="questions" className="text-lg font-bold text-ink">2. Choose difficulty & attempt · {t.name}</h2>
              <span className="text-xs font-bold text-muted">SymPy-verified step checking</span>
            </div>
            <div role="radiogroup" aria-label="Difficulty" className="mb-4 grid gap-2 sm:grid-cols-4">
              <button
                role="radio"
                aria-checked={!level}
                onClick={() => set('level', null)}
                className={`rounded-2xl border px-3.5 py-2.5 text-left transition cursor-pointer ${!level ? 'border-transparent bg-[var(--brand-fill)] text-white shadow-sm' : 'border-subtle bg-surface hover:border-violet-300'}`}
              >
                <div className="text-sm font-bold">All levels</div>
                <div className={`text-[11px] font-bold ${!level ? 'text-white/75' : 'text-muted'}`}>{t.question_count} questions</div>
              </button>
              {LEVELS.map(l => {
                const n = t.by_difficulty[l.id] ?? 0
                const on = level === l.id
                return (
                  <button
                    key={l.id}
                    role="radio"
                    aria-checked={on}
                    disabled={!n}
                    onClick={() => set('level', l.id)}
                    className={`rounded-2xl border px-3.5 py-2.5 text-left transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${on ? 'border-transparent bg-[var(--brand-fill)] text-white shadow-sm' : 'border-subtle bg-surface hover:border-violet-300'}`}
                  >
                    <div className="text-sm font-bold">{l.label}</div>
                    <div className={`text-[11px] font-bold ${on ? 'text-white/75' : 'text-muted'}`}>{n ? `${n} · ${l.blurb}` : 'None here'}</div>
                  </button>
                )
              })}
            </div>

            {!list && <div className="space-y-3">{[0, 1].map(i => <div key={i} className="h-28 rounded-3xl shimmer" />)}</div>}
            {list && list.length === 0 && <div className="card p-6 font-semibold text-secondary">No questions at this level for this topic — try another level.</div>}
            <ol className="space-y-3">
              {list?.map((q, i) => (
                <motion.li key={q.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                  <QuestionRow q={q} n={i + 1} />
                </motion.li>
              ))}
            </ol>
          </section>

          <aside className="space-y-4">
            <div className="card p-5">
              <h3 className="flex items-center gap-2 font-bold text-ink"><AlertTriangle size={18} className="text-coral-500" /> Common mistakes here</h3>
              <p className="mt-1 text-xs font-semibold text-muted">TIKO watches for these in your working and gives targeted trap questions when one appears.</p>
              {mistakes.length ? (
                <ul className="mt-3 space-y-2.5">
                  {mistakes.map(m => (
                    <li key={m.id} className="rounded-2xl border border-coral-100 bg-coral-50/50 p-3">
                      <div className="text-sm font-bold text-ink">{m.name}</div>
                      <div className="mt-0.5 text-xs font-semibold text-secondary">{m.rule}</div>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-3 text-sm font-semibold text-muted">General calculation checks apply to this topic.</p>}
            </div>
            <SyllabusNotes ch={ch} />
          </aside>
        </div>
      )}
    </div>
  )
}

function QuestionRow({ q, n }: { q: PracticeQuestion; n: number }) {
  return (
    <div className="card-interactive flex flex-wrap items-center gap-4 p-4 sm:p-5">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-paper border border-slate-border font-display font-bold text-violet-700">{n}</span>
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          <span className={`chip ${LEVEL_CHIP[q.difficulty]}`}>{q.difficulty_name}</span>
          {q.status === 'completed' && <span className="chip bg-mint-50 text-mint-600 border border-mint-100"><CheckCircle2 size={13} /> Completed</span>}
          {q.status === 'attempted' && <span className="chip bg-sun-50 text-secondary border border-sun-300/70"><History size={13} /> Attempted {q.attempts}×</span>}
        </div>
        <p className="font-semibold leading-snug text-ink">{q.prompt}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        {q.last_session && <Link to={`/app/session/${q.last_session}`} className="btn-ghost !px-3.5 !py-2 text-sm">Last attempt</Link>}
        <Link to={`/app/practice/${q.chapter}/q/${q.id}`} className="btn-primary !px-4 !py-2 text-sm">
          {q.status === 'new' ? 'Solve' : 'Solve again'} <ArrowRight size={15} />
        </Link>
      </div>
    </div>
  )
}

function SyllabusNotes({ ch }: { ch: ChapterDetail }) {
  if (!ch.proof_only.length && !ch.not_in_syllabus.length) return null
  return (
    <div className="card p-5 text-sm">
      <h3 className="flex items-center gap-2 font-bold text-ink"><Info size={17} className="text-sky-500" /> Syllabus notes · 2026–27</h3>
      {ch.proof_only.length > 0 && (
        <div className="mt-2.5">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted">In the syllabus — practise on paper</div>
          <ul className="mt-1 list-disc pl-5 font-semibold text-secondary">{ch.proof_only.map(x => <li key={x}>{x}</li>)}</ul>
          <p className="mt-1.5 text-xs font-semibold text-muted">Velocity checks calculations step by step; it doesn’t grade written proofs.</p>
        </div>
      )}
      {ch.not_in_syllabus.length > 0 && (
        <div className="mt-3">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Not in the current syllabus</div>
          <ul className="mt-1 list-disc pl-5 font-semibold text-muted">{ch.not_in_syllabus.map(x => <li key={x}>{x}</li>)}</ul>
        </div>
      )}
    </div>
  )
}

// ================================================================== 3. Solve a question

export function DataTable({ t }: { t: QTable }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-border">
      <table className="w-full text-sm">
        <thead className="bg-paper"><tr>{t.headers.map((h, i) => <th key={i} className="px-3.5 py-2.5 text-left font-extrabold text-secondary">{h}</th>)}</tr></thead>
        <tbody>{t.rows.map((r, i) => <tr key={i} className="border-t border-slate-border/70">{r.map((c, j) => <td key={j} className={`px-3.5 py-2.5 ${j === 0 ? 'font-bold text-secondary' : 'math text-ink'}`}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

export function QuestionPage() {
  const { chapter, qid } = useParams()
  const [params] = useSearchParams()
  const from = params.get('from')
  const nav = useNavigate()
  const { language, bump } = useApp()
  const [q, setQ] = useState<QuestionDetail | null>(null)
  const [lines, setLines] = useState<string[]>(['', '', ''])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => { api.question(qid!).then(setQ).catch(e => setErr(e.message)) }, [qid])
  useEffect(() => {
    if (from) api.session(from).then(s => setLines([...s.extraction.steps.map(x => x.text), ''])).catch(() => { /* start blank */ })
  }, [from])

  const filled = useMemo(() => lines.map(l => l.trim()).filter(Boolean), [lines])
  if (err && !q) return <StatePanel mood="confused" title="Question not found" action={<Link to={`/app/practice/${chapter}`} className="btn-primary">Back to the chapter</Link>}>{err}</StatePanel>
  if (!q || q.id !== qid) return <div className="h-72 rounded-3xl shimmer" />

  const submit = async () => {
    if (!filled.length) return
    setBusy(true); setErr(null)
    try {
      const s = await api.attempt(q.id, filled, language)
      bump()
      nav(`/app/session/${s.session_id}`)
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  const setLine = (i: number, v: string) => setLines(ls => ls.map((x, j) => (j === i ? v : x)))

  return (
    <div>
      <Breadcrumb items={[
        ...ROOT_CRUMBS,
        { label: q.chapter_name, to: `/app/practice/${q.chapter}` },
        { label: q.topic_name, to: `/app/practice/${q.chapter}?topic=${q.topic}` },
        { label: q.difficulty_name },
      ]} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
        <div className="card p-6 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip bg-[var(--brand-fill)] text-white">Chapter {q.chapter_number}</span>
            <span className="chip bg-violet-50 text-violet-700 border border-violet-100">{q.topic_name}</span>
            <span className={`chip ${LEVEL_CHIP[q.difficulty]}`}>{q.difficulty_name}</span>
            {q.status === 'completed' && <span className="chip bg-mint-50 text-mint-600 border border-mint-100"><CheckCircle2 size={13} /> Completed before</span>}
          </div>
          <h1 className="mt-4 text-xl font-bold leading-snug sm:text-2xl text-ink">{q.prompt}</h1>
          {q.table && <div className="mt-4"><DataTable t={q.table} /></div>}

          {q.names.length > 0 && (
            <div className="mt-5 rounded-2xl border border-violet-100 bg-violet-50/50 p-3.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-violet-700">Symbols TIKO understands for this question</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {q.names.map(n => <span key={n} className="math rounded-lg border border-slate-border bg-white px-2.5 py-0.5 text-sm text-ink">{n}</span>)}
              </div>
            </div>
          )}

          <form className="mt-6" onSubmit={e => { e.preventDefault(); submit() }}>
            <div className="flex items-baseline justify-between">
              <span className="font-bold text-ink">Your step-by-step working</span>
              <span className="text-xs font-bold text-muted">One step per line · Enter adds a step</span>
            </div>
            <ol className="mt-3 space-y-2.5">
              {lines.map((l, i) => (
                <li key={i} className="flex items-center gap-2.5">
                  <span className="w-14 shrink-0 text-xs font-extrabold text-muted">Step {i + 1}</span>
                  <input
                    value={l}
                    onChange={e => setLine(i, e.target.value)}
                    aria-label={`Step ${i + 1}`}
                    maxLength={160}
                    onKeyDown={e => { if (e.key === 'Enter' && i === lines.length - 1 && l.trim()) { e.preventDefault(); setLines(ls => [...ls, '']) } }}
                    className="math w-full rounded-xl border-2 border-slate-border bg-white px-3.5 py-2.5 outline-none transition focus:border-violet-500 focus:ring-4 focus:ring-violet-100"
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines(ls => ls.filter((_, j) => j !== i))}
                      aria-label={`Remove step ${i + 1}`}
                      className="rounded-xl p-2 text-ink/35 hover:bg-coral-50 hover:text-coral-600 cursor-pointer"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" className="btn-ghost !py-2 !px-3.5 text-sm" disabled={lines.length >= 14} onClick={() => setLines(ls => [...ls, ''])}>
                <Plus size={16} /> Add step
              </button>
              <button type="submit" className="btn-primary ml-auto px-6" disabled={busy || !filled.length}>
                <Send size={17} /> {busy ? 'Checking every line…' : 'Check My Working'}
              </button>
            </div>
            {err && <p className="mt-3 font-bold text-coral-600">{err}</p>}
          </form>
        </div>

        <aside className="space-y-4">
          <TikoSays mood="explaining" size={110} side="bottom">
            <div className="font-bold text-ink">Show me how you think, step by step.</div>
            <p className="mt-1 text-sm text-secondary">
              I verify each step with SymPy. If something slips, I highlight the <b>first</b> broken line and coach you to fix it yourself.
            </p>
          </TikoSays>
          <div className="card p-5 text-sm">
            <h3 className="flex items-center gap-2 font-bold text-ink"><Lightbulb size={17} className="text-[var(--highlight-text)]" /> Formatting tips</h3>
            <ul className="mt-2.5 space-y-1.5 font-semibold text-secondary">
              <li>Write each step clearly, e.g. <span className="math text-ink">EC = 2</span> or <span className="math text-ink">x = 3 or x = 1/2</span>.</li>
              <li>Use <span className="math text-ink">^</span> for powers, <span className="math text-ink">√</span> or <span className="math text-ink">sqrt( )</span> for roots, and <span className="math text-ink">π</span> or <span className="math text-ink">pi</span>.</li>
              <li>Angles are in degrees: <span className="math text-ink">sin 30 = 1/2</span>.</li>
              <li>Units like <span className="math text-ink">6 cm</span> are handled automatically.</li>
            </ul>
          </div>
          <div className="card flex items-center gap-3 p-4 text-sm font-semibold text-secondary">
            <Target size={18} className="shrink-0 text-violet-600" />
            {q.misconception ? <span>Watch out for: <b className="text-ink">{q.misconception}</b></span> : <span>Take it one step at a time.</span>}
          </div>
          {q.last_session && <Link to={`/app/session/${q.last_session}`} className="btn-soft w-full text-sm"><History size={16} /> View my last attempt</Link>}
        </aside>
      </div>
    </div>
  )
}
