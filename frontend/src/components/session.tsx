// Building blocks shared by the Red Pen, Thinking Map (Step Analysis) and TIKO Tutor screens.
import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle, BookOpen, Check, ChevronDown, ChevronUp, CircleDashed, CircleHelp, Eye, EyeOff, FlaskConical,
  GitBranch, GraduationCap, HeartHandshake, Lightbulb, Maximize2, Minus, Pencil, Plus, Send, ShieldCheck, Sparkles, X, Zap,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import type {
  AnalysedStep, BranchGroup, Counterexample, Extraction, HintCard, Session, StepStatus,
  TeacherExplanation, UncertainStep, Visual,
} from '../lib/api'
import { MathText } from './ui'

// ------------------------------------------------------------------ notebook with Red Pen

export function Notebook({ s, selected, onSelect, compact = false }: { s: Session; selected?: number | null; onSelect?: (i: number) => void; compact?: boolean }) {
  const [marked, setMarked] = useState(true)
  const [zoom, setZoom] = useState(false)
  const src = marked && s.annotated_url ? s.annotated_url : s.image_url
  if (!src) return <TypedWorking s={s} selected={selected} onSelect={onSelect} />

  const status = new Map(s.report.steps.map(a => [a.index, a.status]))
  const overlay = (scale = 1) => s.extraction.steps.map((st, i) => {
    if (!st.bbox) return null
    const [y0, x0, y1, x1] = st.bbox
    const idx = i + 1
    const sel = selected === idx
    const stepSt = status.get(idx)
    const isErr = stepSt === 'first_error'
    return (
      <button
        key={idx}
        onClick={() => onSelect?.(idx)}
        aria-label={`Step ${idx}: ${st.text}`}
        className={`absolute rounded-lg transition cursor-pointer ${
          sel
            ? 'ring-4 ring-violet-500/70 bg-violet-400/10'
            : isErr
              ? 'ring-2 ring-coral-400/70 hover:bg-coral-400/10'
              : 'hover:bg-violet-400/10 hover:ring-2 hover:ring-violet-300'
        }`}
        style={{
          top: `${y0 / 10}%`,
          left: `${x0 / 10 - 1}%`,
          height: `${(y1 - y0) / 10}%`,
          width: `${(x1 - x0) / 10 + 2}%`,
          transform: `scale(${scale})`,
        }}
      >
        <span className={`absolute -left-7 top-1/2 -translate-y-1/2 grid h-5 w-5 place-items-center rounded-full text-[10px] font-extrabold text-white shadow-sm ${dotColour(stepSt)}`}>
          {idx}
        </span>
      </button>
    )
  })

  return (
    <div className="card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-sm font-bold text-ink">{marked && s.annotated_url ? 'Red Pen Annotated Notebook' : 'Original Notebook Photo'}</span>
        </div>
        <div className="flex gap-1.5">
          {s.annotated_url && (
            <button
              onClick={() => setMarked(m => !m)}
              className={`chip border transition cursor-pointer ${marked ? 'border-coral-200 bg-coral-50 text-coral-600 hover:bg-coral-100' : 'border-slate-border bg-paper text-secondary hover:bg-violet-50'}`}
            >
              {marked ? <><EyeOff size={13} /> Show Original</> : <><Eye size={13} /> Show Red Pen</>}
            </button>
          )}
          <button onClick={() => setZoom(true)} className="chip border border-slate-border bg-paper text-secondary hover:bg-violet-50 cursor-pointer">
            <Maximize2 size={13} /> Zoom
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-border/80 bg-paper/70 p-3">
        <div className="relative mx-auto pl-6" style={{ maxWidth: compact ? 360 : 540 }}>
          <div className="relative">
            <img src={src} alt="Student's notebook with the first mistake circled" className="w-full rounded-xl border border-slate-border bg-white shadow-sm" />
            {overlay()}
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] font-bold text-secondary px-1">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-mint-500" /> Correct</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-coral-500" /> First mistake</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-sun-500" /> Pending (depends on earlier step)</span>
      </div>

      <AnimatePresence>{zoom && <ZoomModal src={src} onClose={() => setZoom(false)} />}</AnimatePresence>
    </div>
  )
}

/** Red Pen for working typed in Challenges: each line marked with what SymPy found. */
function TypedWorking({ s, selected, onSelect }: { s: Session; selected?: number | null; onSelect?: (i: number) => void }) {
  const rep = s.report
  const mark: Record<string, { cls: string; chipCls: string; icon: ReactNode; label: string }> = {
    correct: { cls: 'border-mint-100 bg-mint-50/50', chipCls: 'bg-mint-100 text-mint-600', icon: <Check size={14} className="text-mint-600" />, label: 'Correct' },
    first_error: { cls: 'border-coral-400 bg-coral-50 ring-2 ring-coral-100', chipCls: 'bg-coral-500 text-white', icon: <X size={14} className="text-coral-600" />, label: 'First mistake' },
    carried: { cls: 'border-sun-300/70 bg-sun-50/60', chipCls: 'bg-sun-100 text-[var(--highlight-text)] border border-sun-300/60', icon: <CircleDashed size={14} className="text-[var(--highlight-text)]" />, label: 'Pending' },
    another_error: { cls: 'border-sun-300/70 bg-sun-50/60', chipCls: 'bg-sun-100 text-[var(--highlight-text)] border border-sun-300/60', icon: <CircleDashed size={14} className="text-[var(--highlight-text)]" />, label: 'Pending' },
    unverified: { cls: 'border-sun-300 bg-sun-50/50', chipCls: 'bg-sun-50 text-[var(--highlight-text)] border border-sun-300/60', icon: <CircleHelp size={14} className="text-[var(--highlight-text)]" />, label: 'Not checked' },
  }
  return (
    <div className="card p-5">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-bold text-ink">Your working steps</span>
        <span className="chip bg-violet-50 text-violet-700 border border-violet-100"><Pencil size={12} /> Typed solution</span>
      </div>
      {s.practice?.table && (
        <div className="mb-3 overflow-x-auto rounded-xl border border-slate-border text-xs">
          <table className="w-full"><tbody>
            {[s.practice.table.headers, ...s.practice.table.rows].map((r, i) => (
              <tr key={i} className={i === 0 ? 'bg-paper font-extrabold' : 'border-t border-slate-border/60'}>{r.map((c, j) => <td key={j} className="px-2.5 py-1.5">{c}</td>)}</tr>
            ))}
          </tbody></table>
        </div>
      )}
      <ol className="space-y-2">
        {rep.steps.filter(a => a.index > 0).map(a => {
          const m = mark[a.status] ?? mark.unverified
          return (
            <li key={a.index}>
              <button
                onClick={() => onSelect?.(a.index)}
                aria-label={`Step ${a.index}: ${a.text}, ${m.label}`}
                className={`flex w-full items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition cursor-pointer ${m.cls} ${selected === a.index ? 'ring-4 ring-violet-300' : ''}`}
              >
                <span className="w-12 shrink-0 text-xs font-extrabold text-muted">Step {a.index}</span>
                <MathText text={a.text} className={`flex-1 text-base sm:text-lg ${a.status === 'first_error' ? 'text-coral-600 underline decoration-coral-400 decoration-wavy underline-offset-4' : 'text-ink'}`} />
                <span className={`chip shrink-0 ${m.chipCls}`}>{m.icon}<span className="hidden sm:inline">{m.label}</span></span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function ZoomModal({ src, onClose }: { src: string; onClose: () => void }) {
  const [z, setZ] = useState(1.6)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Zoomed notebook" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 bg-[#090D10]/90 backdrop-blur-sm" onClick={onClose}>
      <div className="absolute right-4 top-4 flex gap-2" onClick={e => e.stopPropagation()}>
        <button className="btn-ghost !p-2.5" onClick={() => setZ(v => Math.max(1, v - 0.4))} aria-label="Zoom out"><Minus size={18} /></button>
        <button className="btn-ghost !p-2.5" onClick={() => setZ(v => Math.min(4, v + 0.4))} aria-label="Zoom in"><Plus size={18} /></button>
        <button className="btn-ghost !p-2.5" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </div>
      <div className="h-full w-full overflow-auto p-6 pt-20" onClick={e => e.stopPropagation()}>
        <img src={src} alt="Zoomed notebook" style={{ width: `${z * 50}%`, minWidth: 320 }} className="mx-auto rounded-2xl bg-[#FFFDF9] shadow-2xl" />
      </div>
    </motion.div>
  )
}

function dotColour(st?: StepStatus) {
  switch (st) {
    case 'correct': return 'bg-mint-500 text-white'
    case 'first_error': return 'bg-[var(--error-fill)] text-white'
    case 'another_error': return 'bg-[var(--error-fill)] text-white'
    case 'carried': return 'bg-sun-300 !text-[#161B1F]'
    case 'given': return 'bg-[var(--brand-fill)] text-white'
    default: return 'bg-slate-600 text-white'
  }
}

// ------------------------------------------------------------------ Thinking Map / Step Reasoning

const STATUS_LABEL: Record<StepStatus, string> = {
  given: 'Question',
  correct: 'Correct',
  first_error: 'First mistake',
  carried: 'Pending (depends on earlier mistake)',
  another_error: 'Pending',
  unreadable: 'Can’t read',
  unverified: 'Not verified',
  pending: 'Pending',
}

function StatusIcon({ st }: { st: StepStatus }) {
  if (st === 'correct' || st === 'given') return <Check size={15} strokeWidth={3} />
  if (st === 'first_error' || st === 'another_error') return <X size={15} strokeWidth={3} />
  if (st === 'carried') return <AlertTriangle size={14} strokeWidth={2.5} />
  if (st === 'unreadable') return <CircleHelp size={15} />
  return <CircleDashed size={15} />
}

export function ThinkingMap({ steps, selected, onSelect, compact = false }: { steps: AnalysedStep[]; selected?: number | null; onSelect?: (i: number) => void; compact?: boolean }) {
  return (
    <ol className="relative">
      {steps.map((a, i) => {
        const err = a.status === 'first_error'
        const ok = a.status === 'correct'
        const carried = a.status === 'carried' || a.status === 'pending'
        const sel = selected === a.index
        return (
          <li key={a.index} className="relative flex gap-3 pb-3 last:pb-0">
            {i < steps.length - 1 && (
              <span className={`absolute left-[15px] top-8 bottom-0 w-0.5 ${ok || a.status === 'given' ? 'bg-mint-500/45' : err ? 'bg-coral-400/45' : 'bg-slate-border'}`} />
            )}
            <span className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-white ${dotColour(a.status)} ${err ? 'ring-4 ring-coral-100' : ''}`}>
              <StatusIcon st={a.status} />
            </span>
            <button
              onClick={() => onSelect?.(a.index)}
              className={`flex-1 rounded-2xl border px-4 py-3 text-left transition cursor-pointer ${
                err
                  ? 'border-coral-400 bg-coral-50/85'
                  : ok
                    ? 'border-mint-100 bg-mint-50/35 hover:border-mint-500/40'
                    : carried
                      ? 'border-sun-300/70 bg-sun-50/45 hover:border-sun-400'
                      : sel
                        ? 'border-violet-400 bg-violet-50/60'
                        : 'border-slate-border bg-white hover:border-violet-300'
              } ${sel && !err ? 'ring-2 ring-violet-300' : ''}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-muted">{a.index === 0 ? 'Question' : `Step ${a.index}`}</span>
                {a.branch_label && (
                  <span className="chip bg-violet-50 text-[var(--brand-text)] border border-violet-200/70 !py-0.5 !px-2 !text-[11px]">
                    <GitBranch size={11} /> {a.branch_label}
                  </span>
                )}
                {a.branches && a.branches.length > 1 && (
                  <span className="chip bg-sky-50 text-[var(--interactive-text)] border border-sky-200/70 !py-0.5 !px-2 !text-[11px]">
                    <GitBranch size={11} /> {a.branches.length} branches
                  </span>
                )}
                <MathText text={a.text} className={`text-[15px] ${err ? 'text-coral-600' : 'text-ink'}`} />
                <span
                  className={`ml-auto chip ${
                    err
                      ? 'bg-coral-500 text-white'
                      : ok
                        ? 'bg-mint-50 text-mint-600 border border-mint-100'
                          : carried
                            ? 'bg-sun-100 text-[var(--highlight-text)] border border-sun-300/60'
                            : 'bg-surface-2 text-secondary border border-subtle'
                  }`}
                >
                  {STATUS_LABEL[a.status]}
                </span>
              </div>
              {!compact && (sel || err) && a.note && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="mt-2 text-sm font-semibold text-secondary">
                  {a.note}
                  {a.rule && (
                    <div className="mt-2 rounded-xl border border-slate-border/70 bg-white px-3 py-2 text-secondary text-xs sm:text-sm">
                      <span className="font-extrabold text-violet-700">Rule:</span> {a.rule}
                    </div>
                  )}
                </motion.div>
              )}
            </button>
          </li>
        )
      })}
    </ol>
  )
}

// ------------------------------------------------------------------ Mathematical Branching Tree

export function BranchTreeCard({ groups, selected, onSelect }: {
  groups: BranchGroup[]
  selected?: number | null
  onSelect?: (sourceIndex: number) => void
}) {
  if (!groups.length) return null
  return (
    <div className="space-y-4">
      {groups.map(grp => (
        <section key={`${grp.split_index}-${grp.source_text}`} className="card overflow-hidden" aria-label="Alternative mathematical branches">
          <div className="border-b border-subtle bg-surface-2 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="kicker"><GitBranch size={13} /> {grp.property_name}</span>
              <span className="chip border border-subtle bg-surface text-secondary">
                From Step {grp.split_index}
              </span>
            </div>
            <p className="mt-2 text-sm font-bold text-ink leading-relaxed">{grp.summary}</p>
          </div>

          <div className="p-5">
            {/* Parent factored / pre-split equation node */}
            <div className="flex flex-col items-center">
              <button
                type="button"
                onClick={() => onSelect?.(grp.parent_index)}
                className={`inline-flex flex-wrap items-center justify-center gap-2 rounded-2xl border px-4 py-2.5 text-center transition cursor-pointer ${
                  selected === grp.parent_index
                    ? 'border-[var(--brand-primary)] bg-violet-50 ring-2 ring-[var(--focus-ring)]'
                    : 'border-subtle bg-surface-2 hover:border-strong'
                }`}
              >
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
                  {grp.parent_index === 0 ? 'Question' : `Step ${grp.parent_index}`}
                </span>
                <MathText text={grp.parent_text} className="text-base sm:text-lg text-ink" />
              </button>

              {/* Tree fork stem */}
              <div className="h-5 w-0.5 bg-strong" aria-hidden />
              <div className="hidden sm:block h-0.5 w-1/2 bg-strong rounded-full" aria-hidden />
            </div>

            {/* Parallel independent branch columns (never sequential continuation) */}
            <div className={`mt-2 grid gap-4 ${grp.branches.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
              {grp.branches.map(b => {
                const hasErr = b.steps.some(st => st.status === 'first_error' || st.status === 'another_error')
                const allOk = !hasErr && b.steps.every(st => st.status === 'correct')
                return (
                  <div
                    key={b.id}
                    className={`rounded-2xl border p-4 ${
                      hasErr
                        ? 'border-coral-300 bg-coral-50/40'
                        : allOk
                          ? 'border-mint-200 bg-mint-50/30'
                          : 'border-subtle bg-surface-2'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-subtle">
                      <span className="inline-flex items-center gap-1.5 font-display text-sm font-extrabold text-ink">
                        <GitBranch size={14} className={hasErr ? 'text-[var(--error-text)]' : 'text-[var(--brand-text)]'} />
                        {b.label}
                      </span>
                      <span className={`chip !py-0.5 !px-2 !text-[11px] ${
                        hasErr
                          ? 'bg-[var(--error-fill)] text-white'
                          : allOk
                            ? 'bg-mint-50 text-[var(--success-text)] border border-mint-200'
                            : 'bg-sun-50 text-[var(--highlight-text)] border border-sun-300/60'
                      }`}>
                        {hasErr ? 'Check step' : allOk ? 'Verified ✓' : 'Pending'}
                      </span>
                    </div>

                    <ol className="mt-3 space-y-2">
                      {b.steps.map((st, idx) => {
                        const isErr = st.status === 'first_error' || st.status === 'another_error'
                        const isSel = selected === st.source_index
                        return (
                          <li key={`${b.id}-${st.source_index}-${idx}`}>
                            <button
                              type="button"
                              onClick={() => onSelect?.(st.source_index)}
                              className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                                isErr
                                  ? 'border-coral-400 bg-coral-50'
                                  : isSel
                                    ? 'border-[var(--brand-primary)] bg-surface ring-2 ring-[var(--focus-ring)]'
                                    : 'border-subtle bg-surface hover:border-strong'
                              }`}
                            >
                              <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-extrabold ${dotColour(st.status)}`}>
                                {isErr ? <X size={11} strokeWidth={3} /> : st.status === 'correct' ? <Check size={11} strokeWidth={3} /> : st.source_index}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted">Step {st.source_index}</span>
                                  <MathText text={st.text} className={`text-base ${isErr ? 'text-[var(--error-text)]' : 'text-ink'}`} />
                                </div>
                                {st.note && (
                                  <div className={`mt-0.5 text-xs font-semibold ${isErr ? 'text-[var(--error-text)]' : 'text-secondary'}`}>
                                    {st.note}
                                  </div>
                                )}
                              </div>
                            </button>
                          </li>
                        )
                      })}
                    </ol>

                    {b.root && b.root_check && (
                      <div className={`mt-3 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                        b.root_verified
                          ? 'border-mint-200 bg-mint-50 text-[var(--success-text)]'
                          : 'border-coral-200 bg-coral-50 text-[var(--error-text)]'
                      }`}>
                        <ShieldCheck size={14} className="mt-0.5 shrink-0" />
                        <span>{b.root_check}</span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="mt-3 text-center text-xs font-semibold text-muted">
              Original notebook line (Step {grp.split_index}): <MathText text={grp.source_text} className="text-secondary" />
            </div>
          </div>
        </section>
      ))}
    </div>
  )
}

// ------------------------------------------------------------------ Counterexample Detective

export function CounterexampleCard({ ce, prevText, wrongText, reveal = true }: { ce: Counterexample; prevText: string; wrongText: string; reveal?: boolean }) {
  const assign = Object.entries(ce.assignment).map(([k, v]) => `${k} = ${v}`).join(', ')
  const eq = ce.kind === 'equation'
  if (ce.kind === 'value') {
    return (
      <div className="rounded-3xl border border-sky-100 bg-gradient-to-br from-sky-50 via-surface to-surface p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-sky-600">
          <FlaskConical size={15} /> Check Each Side
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-border bg-white p-4">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Left side works out to</div>
            <MathText text={ce.prev_left} className="mt-1 block text-2xl text-ink" />
          </div>
          <div className="rounded-2xl border border-coral-100 bg-white p-4">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-coral-600">Right side works out to</div>
            <MathText text={ce.curr_left} className="mt-1 block text-2xl text-coral-600" />
          </div>
        </div>
        {reveal && (
          <p className="mt-3 text-sm font-bold text-secondary">
            These should be equal — so a calculation in <MathText text={wrongText} className="text-coral-600" /> needs another look.
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="rounded-3xl border border-sky-100 bg-gradient-to-br from-sky-50 via-white to-white p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-sky-600">
        <FlaskConical size={15} /> Counterexample Detective
      </div>
      <div className="mt-1 font-display text-lg font-bold text-ink">
        Testing your step with <span className="math text-sky-600">{assign}</span>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl bg-white p-4 border border-mint-100">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Line before</div>
          <MathText text={prevText} className="mt-1 block text-secondary" />
          <div className="mt-2 text-lg text-ink"><MathText text={eq ? `${ce.prev_left} ${ce.prev_holds ? '=' : '≠'} ${ce.prev_right}` : ce.prev_left} /></div>
          {eq && (
            <div className={`mt-2 chip ${ce.prev_holds ? 'bg-mint-50 text-mint-600' : 'bg-coral-50 text-coral-600'}`}>
              {ce.prev_holds ? 'Balances ✓' : 'Doesn’t balance ✗'}
            </div>
          )}
        </div>
        <div className="rounded-2xl bg-white p-4 border border-coral-100">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-coral-600">Your step</div>
          <MathText text={wrongText} className="mt-1 block text-secondary" />
          <div className="mt-2 text-lg text-coral-600"><MathText text={eq ? `${ce.curr_left} ${ce.curr_holds ? '=' : '≠'} ${ce.curr_right}` : ce.curr_left} /></div>
          {eq && (
            <div className={`mt-2 chip ${ce.curr_holds ? 'bg-mint-50 text-mint-600' : 'bg-coral-50 text-coral-600'}`}>
              {ce.curr_holds ? 'Balances ✓' : 'Doesn’t balance ✗'}
            </div>
          )}
        </div>
      </div>
      {reveal && (
        <p className="mt-3 text-sm font-bold text-secondary">
          {eq
            ? 'Both lines should hold for the same number. They don’t — so something changed unfairly in your step.'
            : 'We got two different numbers! That proves something is missing or changed in the rule.'}
        </p>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ hints

const HINT_TINT = ['', 'from-sun-50 border-sun-300/60', 'from-violet-50 border-violet-200', 'from-sky-50 border-sky-200', 'from-mint-50 border-mint-200']

export function HintCards({ hints }: { hints: HintCard[] }) {
  return (
    <div className="space-y-3">
      <AnimatePresence initial={false}>
        {hints.map(h => (
          <motion.div
            key={`${h.level}-${h.style}`}
            layout
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className={`rounded-2xl border bg-gradient-to-br ${HINT_TINT[h.level] ?? 'from-surface-2 border-subtle'} to-surface p-4 shadow-xs`}
          >
            <div className="flex items-center gap-2.5">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--brand-fill)] text-xs font-extrabold text-white shadow-xs">{h.level}</span>
              <span className="font-bold text-ink">{h.title}</span>
              {h.style === 'simple' && <span className="chip bg-sun-100 text-[var(--highlight-text)] border border-sun-300/60">Simpler version</span>}
            </div>
            <p className="mt-2 text-sm sm:text-[15px] font-semibold text-secondary leading-relaxed">{h.text}</p>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

// ------------------------------------------------------------------ visual learning mode

export function VisualAid({ v }: { v: Visual }) {
  return (
    <div className="card p-5">
      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-violet-700">
        <Sparkles size={14} /> Visual Intuition
      </div>
      {v.type === 'balance' && <Balance v={v} />}
      {v.type === 'area_square' && <AreaSquare />}
      {v.type === 'area_rect' && <AreaRect />}
      {v.type === 'table' && (
        <table className="mt-3 w-full text-left text-sm">
          <thead><tr className="text-muted"><th className="py-1">With {Object.entries(v.assignment).map(([k, val]) => `${k} = ${val}`).join(', ')}</th><th>Value</th><th /></tr></thead>
          <tbody>{v.rows.map(([label, val, ok], i) => (
            <tr key={i} className="border-t border-slate-border/60">
              <td className="py-2 font-bold text-ink">{label}</td>
              <td><MathText text={val} /></td>
              <td>{i === 0 ? null : <span className={`chip ${ok ? 'bg-mint-50 text-mint-600' : 'bg-coral-50 text-coral-600'}`}>{ok ? 'same' : 'different!'}</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <p className="mt-3 text-sm font-semibold text-secondary">{v.caption}</p>
    </div>
  )
}

function Balance({ v }: { v: Extract<Visual, { type: 'balance' }> }) {
  const l = Number(v.left), r = Number(v.right)
  const tilt = v.balanced || isNaN(l) || isNaN(r) ? 0 : l > r ? -9 : 9
  return (
    <div className="mt-2">
      <div className="text-center text-sm font-bold text-secondary">Put <span className="math text-ink">{v.var} = {v.value}</span> into <MathText text={v.line} /></div>
      <svg viewBox="0 0 320 170" className="mx-auto mt-1 w-full max-w-sm text-ink" role="img" aria-label={`Balance: left ${v.left}, right ${v.right}`}>
        <polygon points="160,150 140,166 180,166" fill="var(--brand-primary)" />
        <rect x="156" y="62" width="8" height="90" rx="4" fill="var(--brand-primary)" />
        <motion.g initial={{ rotate: 0 }} animate={{ rotate: tilt }} transition={{ type: 'spring', stiffness: 60, damping: 8, delay: 0.3 }} style={{ originX: '160px', originY: '62px' }}>
          <rect x="40" y="58" width="240" height="8" rx="4" fill="currentColor" />
          <line x1="60" y1="62" x2="60" y2="96" stroke="currentColor" strokeWidth="2" />
          <line x1="260" y1="62" x2="260" y2="96" stroke="currentColor" strokeWidth="2" />
          <path d="M20 96 Q60 124 100 96 Z" fill="var(--color-violet-100)" stroke="var(--brand-primary)" strokeWidth="2" />
          <path d="M220 96 Q260 124 300 96 Z" fill="var(--color-violet-100)" stroke="var(--brand-primary)" strokeWidth="2" />
          <text x="60" y="88" textAnchor="middle" fontFamily="Poppins" fontWeight="700" fontSize="22" fill="currentColor">{v.left}</text>
          <text x="260" y="88" textAnchor="middle" fontFamily="Poppins" fontWeight="700" fontSize="22" fill="currentColor">{v.right}</text>
        </motion.g>
        <circle cx="160" cy="62" r="7" fill="var(--accent-highlight)" />
      </svg>
      <div className="flex justify-between px-6 text-xs font-extrabold text-muted"><span>LEFT SIDE</span><span>RIGHT SIDE</span></div>
    </div>
  )
}

function AreaSquare() {
  return (
    <svg viewBox="0 0 260 200" className="mx-auto mt-2 w-full max-w-xs text-ink" role="img" aria-label="Square of side a plus b split into a squared, b squared and two a times b rectangles">
      <rect x="40" y="20" width="110" height="110" fill="var(--color-violet-200)" stroke="var(--brand-primary)" strokeWidth="2" />
      <rect x="150" y="20" width="60" height="110" fill="var(--color-sun-200)" stroke="var(--accent-highlight)" strokeWidth="2" />
      <rect x="40" y="130" width="110" height="60" fill="var(--color-sun-200)" stroke="var(--accent-highlight)" strokeWidth="2" />
      <rect x="150" y="130" width="60" height="60" fill="var(--color-sky-200)" stroke="var(--interactive)" strokeWidth="2" />
      {[['a²', 95, 82], ['ab', 180, 82], ['ab', 95, 167], ['b²', 180, 167]].map(([t, x, y]) => (
        <text key={`${x}${y}`} x={x as number} y={y as number} textAnchor="middle" fontFamily="Poppins" fontWeight="700" fontSize="20" fill="var(--text-primary)">{t}</text>
      ))}
      <text x="95" y="14" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--brand-text)">a</text>
      <text x="180" y="14" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--highlight-text)">b</text>
      <text x="26" y="80" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--brand-text)">a</text>
      <text x="26" y="165" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--highlight-text)">b</text>
    </svg>
  )
}

function AreaRect() {
  return (
    <svg viewBox="0 0 280 130" className="mx-auto mt-2 w-full max-w-sm text-ink" role="img" aria-label="Rectangle 3 by x plus 2 split into 3x and 6">
      <rect x="40" y="20" width="150" height="80" fill="var(--color-violet-200)" stroke="var(--brand-primary)" strokeWidth="2" />
      <rect x="190" y="20" width="60" height="80" fill="var(--color-sun-200)" stroke="var(--accent-highlight)" strokeWidth="2" />
      <text x="115" y="68" textAnchor="middle" fontFamily="Poppins" fontWeight="700" fontSize="22" fill="var(--text-primary)">3·x</text>
      <text x="220" y="68" textAnchor="middle" fontFamily="Poppins" fontWeight="700" fontSize="22" fill="var(--text-primary)">3·2</text>
      <text x="115" y="14" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--brand-text)">x</text>
      <text x="220" y="14" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--highlight-text)">2</text>
      <text x="26" y="66" textAnchor="middle" fontSize="15" fontWeight="800" fill="currentColor">3</text>
      <text x="145" y="122" textAnchor="middle" fontSize="13" fontWeight="700" fill="currentColor">= 3x + 6</text>
    </svg>
  )
}

// ------------------------------------------------------------------ Non-blocking Uncertain Steps Banner

export function UncertainStepsBanner({
  steps,
  onEditStep,
}: {
  steps: UncertainStep[]
  onEditStep?: (stepIndex: number) => void
}) {
  if (!steps.length) return null
  return (
    <section
      aria-label="Steps needing quick confirmation"
      className="rounded-3xl border border-sun-300/80 bg-gradient-to-br from-sun-50 via-surface to-surface p-5 shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="kicker !text-[var(--highlight-text)]">
          <CircleHelp size={13} /> Handwriting Check (Non-Blocking)
        </span>
        <span className="chip bg-sun-100 text-[var(--highlight-text)] border border-sun-300/70">
          {steps.length === 1 ? '1 line needs confirmation' : `${steps.length} lines need confirmation`}
        </span>
      </div>
      <p className="mt-2 text-sm font-semibold text-secondary leading-relaxed">
        TIKO never silently guesses unclear handwriting, and still verified your other independently readable steps.
      </p>
      <ul className="mt-3 space-y-2.5">
        {steps.map(u => (
          <li key={u.index} className="rounded-2xl border border-sun-300/60 bg-surface p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip bg-sun-100 text-[var(--highlight-text)] border border-sun-300/70">Step {u.index}</span>
                <span className="text-xs font-extrabold uppercase tracking-wider text-muted">TIKO read:</span>
                <MathText text={u.text} className="text-base text-ink" />
              </div>
              {onEditStep && (
                <button
                  type="button"
                  onClick={() => onEditStep(u.index)}
                  className="btn-soft !py-1.5 !px-3 text-xs cursor-pointer"
                >
                  <Pencil size={12} /> Confirm or edit Step {u.index}
                </button>
              )}
            </div>
            <div className="mt-2 text-xs sm:text-sm font-semibold text-secondary">
              <span className="font-extrabold text-ink">Uncertain part:</span> {u.uncertain_part} — {u.reason}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ------------------------------------------------------------------ TIKO Mathematics Teacher Explanation Panel

function normaliseCheckAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/−/g, '-')
    .replace(/\s+/g, '')
    .replace(/^[a-z]=/, '')
}

export function TikoTeacherPanel({
  teacher,
  stepIndex,
  correctCount = 0,
  practiceUrl,
  defaultPace = 'simple',
}: {
  teacher: TeacherExplanation
  stepIndex?: number | null
  correctCount?: number
  practiceUrl?: string | null
  defaultPace?: 'simple' | 'quick'
}) {
  const [pace, setPace] = useState<'simple' | 'quick'>(defaultPace)
  const [showConcept, setShowConcept] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [answer, setAnswer] = useState('')
  const [checkState, setCheckState] = useState<'idle' | 'correct' | 'wrong'>('idle')

  const isQuick = pace === 'quick'
  const practicePrompt = isQuick && teacher.harder_practice_prompt
    ? teacher.harder_practice_prompt
    : teacher.mini_practice_prompt
  const practiceAnswer = isQuick && teacher.harder_practice_answer
    ? teacher.harder_practice_answer
    : teacher.mini_practice_answer
  const walkthrough = isQuick ? teacher.how_to_arrive : (teacher.simple_steps.length ? teacher.simple_steps : teacher.how_to_arrive)

  const switchPace = (next: 'simple' | 'quick') => {
    setPace(next)
    setAnswer('')
    setCheckState('idle')
    setShowHint(false)
  }

  const checkMiniPractice = (e: React.FormEvent) => {
    e.preventDefault()
    if (!answer.trim()) return
    const got = normaliseCheckAnswer(answer)
    const want = normaliseCheckAnswer(practiceAnswer)
    setCheckState(got === want ? 'correct' : 'wrong')
  }

  return (
    <section aria-label="TIKO Teacher Explanation" className="card overflow-hidden">
      {/* Header & Adaptive Pace Switcher */}
      <div className="border-b border-subtle bg-gradient-to-br from-mint-50/75 via-surface-2 to-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="kicker">
            <GraduationCap size={14} /> TIKO Maths Teacher
          </span>
          <div className="inline-flex rounded-xl border border-subtle bg-surface p-0.5 text-xs font-bold" role="group" aria-label="Explanation pace">
            <button
              type="button"
              onClick={() => switchPace('simple')}
              aria-pressed={!isQuick}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition cursor-pointer ${
                !isQuick ? 'bg-[var(--brand-fill)] text-white shadow-xs' : 'text-secondary hover:text-ink'
              }`}
            >
              <Lightbulb size={12} /> Step-by-step
            </button>
            <button
              type="button"
              onClick={() => switchPace('quick')}
              aria-pressed={isQuick}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 transition cursor-pointer ${
                isQuick ? 'bg-[var(--brand-fill)] text-white shadow-xs' : 'text-secondary hover:text-ink'
              }`}
            >
              <Zap size={12} /> Quick learner
            </button>
          </div>
        </div>

        <h3 className="mt-3 font-display text-xl sm:text-[1.4rem] font-extrabold leading-snug text-ink">
          {teacher.headline}
        </h3>
        <p className="mt-2 text-sm sm:text-[15px] font-semibold leading-relaxed text-secondary">
          {teacher.overall_summary}
        </p>

        {correctCount > 0 && stepIndex != null && (
          <div className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
            <span className="chip bg-mint-50 text-[var(--success-text)] border border-mint-200">
              <Check size={12} strokeWidth={3} /> {correctCount} step{correctCount === 1 ? '' : 's'} verified correct
            </span>
            <span className="chip bg-coral-50 text-[var(--error-text)] border border-coral-200">
              <X size={12} strokeWidth={3} /> Focus: Step {stepIndex}
            </span>
          </div>
        )}
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        {/* 1 & 2: What the student wrote + Why it is incorrect vs Rule + Correct step */}
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="rounded-2xl border border-coral-200/80 bg-coral-50/50 p-4">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--error-text)]">
              1. What you wrote
            </div>
            <div className="mt-1.5 text-sm sm:text-base font-bold text-ink">
              <MathText text={teacher.what_student_wrote} />
            </div>
            <div className="mt-3 text-[11px] font-extrabold uppercase tracking-wider text-muted">
              2. Why it slipped
            </div>
            <p className="mt-1 text-sm font-semibold leading-relaxed text-secondary">
              {teacher.why_incorrect}
            </p>
          </div>

          <div className="rounded-2xl border border-mint-200/80 bg-mint-50/45 p-4">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--success-text)]">
              3. Mathematical rule
            </div>
            <p className="mt-1.5 text-sm font-bold leading-relaxed text-ink">
              {teacher.rule_violated}
            </p>
            <div className="mt-3 text-[11px] font-extrabold uppercase tracking-wider text-muted">
              4. Correct step
            </div>
            <div className="mt-1 rounded-xl border border-mint-200 bg-surface px-3 py-2 text-base font-bold text-[var(--success-text)]">
              <MathText text={teacher.correct_step} />
            </div>
          </div>
        </div>

        {/* 5: How to arrive at the correction (adapts between Step-by-step and Quick learner) */}
        <div className="rounded-2xl border border-subtle bg-surface-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-text)]">
              5. {isQuick ? 'Concise derivation' : 'Step-by-step breakdown'}
            </span>
            {!isQuick && (
              <span className="text-[11px] font-bold text-muted">Broken into smaller bites</span>
            )}
          </div>
          <ol className="mt-3 space-y-2">
            {walkthrough.map((line, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm font-semibold text-ink">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--brand-fill)] text-[11px] font-extrabold text-white">
                  {idx + 1}
                </span>
                <span className="leading-relaxed">{line}</span>
              </li>
            ))}
          </ol>
        </div>

        {/* 6: How to avoid this mistake next time */}
        <div className="rounded-2xl border border-violet-200/70 bg-violet-50/50 p-4">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-text)]">
            6. How to avoid this mistake next time
          </div>
          <p className="mt-1.5 text-sm font-semibold leading-relaxed text-ink">
            {teacher.how_to_avoid}
          </p>
        </div>

        {/* Interactive Mini Practice Check */}
        <div className="rounded-2xl border border-subtle bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--interactive-text)]">
              {isQuick && teacher.harder_practice_prompt ? 'Quick Learner Follow-Up Challenge' : 'Mini Practice Check'}
            </span>
            <span className="text-[11px] font-bold text-muted">Test yourself right now</span>
          </div>
          <div className="mt-1.5 text-base font-bold text-ink">
            <MathText text={practicePrompt} />
          </div>
          <form onSubmit={checkMiniPractice} className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              value={answer}
              onChange={e => { setAnswer(e.target.value); if (checkState !== 'idle') setCheckState('idle') }}
              placeholder="Type your answer…"
              aria-label="Mini practice answer"
              className="math flex-1 min-w-[160px] rounded-xl border border-subtle bg-surface-2 px-3.5 py-2 text-sm font-bold text-ink outline-none focus:border-[var(--brand-primary)] focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
            <button type="submit" className="btn-primary !py-2 !px-4 text-sm cursor-pointer">
              <Send size={14} /> Check
            </button>
          </form>
          {checkState === 'correct' && (
            <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-mint-200 bg-mint-50 px-3 py-2 text-xs sm:text-sm font-bold text-[var(--success-text)]">
              <Check size={15} strokeWidth={3} /> Spot on! The answer is {practiceAnswer}. You’ve locked in this rule!
            </div>
          )}
          {checkState === 'wrong' && (
            <div className="mt-2.5 space-y-2 rounded-xl border border-sun-300/70 bg-sun-50 px-3 py-2.5 text-xs sm:text-sm font-semibold text-secondary">
              <div>Not quite yet — apply the rule carefully and try once more!</div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowHint(h => !h)}
                  className="text-xs font-extrabold text-[var(--brand-text)] underline cursor-pointer"
                >
                  {showHint ? 'Hide worked example' : 'Show worked example & answer'}
                </button>
              </div>
              {showHint && (
                <div className="rounded-lg border border-subtle bg-surface px-3 py-2 text-xs text-ink">
                  <div><span className="font-extrabold">Example:</span> {teacher.concept_example}</div>
                  <div className="mt-1"><span className="font-extrabold">Expected answer:</span> <MathText text={practiceAnswer} /></div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* "Teach me this concept" button + expandable contextual concept coach */}
        <div>
          <button
            type="button"
            onClick={() => setShowConcept(v => !v)}
            aria-expanded={showConcept}
            className="btn-soft w-full justify-between !py-3 !px-4 text-sm font-extrabold cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <BookOpen size={16} /> Teach me this concept
            </span>
            {showConcept ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          <AnimatePresence initial={false}>
            {showConcept && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-3 rounded-2xl border border-violet-200/80 bg-surface-2 p-4 space-y-3">
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--brand-text)]">
                      Concept Deep-Dive
                    </div>
                    <h4 className="mt-1 font-display text-base font-extrabold text-ink">
                      {teacher.concept_title}
                    </h4>
                  </div>
                  <p className="text-sm font-semibold leading-relaxed text-secondary">
                    {teacher.concept_explanation}
                  </p>
                  <div className="rounded-xl border border-subtle bg-surface px-3.5 py-2.5 text-sm font-bold text-ink">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-muted">Worked Example</div>
                    <div className="mt-1"><MathText text={teacher.concept_example} /></div>
                  </div>
                  {practiceUrl && (
                    <Link to={practiceUrl} className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--brand-text)] hover:underline">
                      Practise more questions on this topic →
                    </Link>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Encouraging closing note */}
        <div className="flex items-start gap-3 rounded-2xl border border-mint-200/70 bg-mint-50/40 px-4 py-3.5">
          <HeartHandshake size={18} className="mt-0.5 shrink-0 text-[var(--success-text)]" />
          <p className="text-sm font-bold leading-relaxed text-ink">{teacher.encouragement}</p>
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ "Did I read this right?"

export function ReadCheck({ extraction, highlight, onSubmit, busy }: { extraction: Extraction; highlight?: number | null; onSubmit: (steps: string[]) => void; busy?: boolean }) {
  const [lines, setLines] = useState(extraction.steps.map(s => s.text))
  const [editing, setEditing] = useState(highlight != null)
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-ink">{extraction.source === 'typed' ? 'Edit your working' : 'Did TIKO read your steps right?'}</h3>
          <p className="text-xs sm:text-sm font-semibold text-muted">
            {extraction.source === 'gemini' ? 'Read from your photo by Gemini.' : extraction.source === 'demo_sidecar' ? 'Demo sample — read from its answer key.' : extraction.source === 'typed' ? 'Typed by you.' : 'Edited by you.'} Fix any line and TIKO re-checks.
          </p>
        </div>
        {!editing && (
          <button className="btn-soft !py-2 !px-3.5 text-sm shrink-0" onClick={() => setEditing(true)}>
            <Pencil size={14} /> Edit
          </button>
        )}
      </div>
      <div className="mt-4 space-y-2">
        <div className="flex items-center gap-2 text-sm rounded-xl bg-paper px-3 py-2 border border-slate-border/70">
          <span className="w-14 shrink-0 font-extrabold text-muted">Question</span>
          <MathText text={extraction.question_expression} />
        </div>
        {lines.map((l, i) => (
          <div key={i} className="flex items-center gap-2 px-1">
            <span className={`w-14 shrink-0 text-xs font-extrabold ${highlight === i + 1 ? 'text-coral-600' : 'text-muted'}`}>Step {i + 1}</span>
            {editing ? (
              <input
                value={l}
                onChange={e => setLines(ls => ls.map((x, j) => j === i ? e.target.value : x))}
                className={`math w-full rounded-xl border-2 px-3 py-2 outline-none focus:ring-4 focus:ring-violet-100 ${highlight === i + 1 ? 'border-coral-400 bg-coral-50' : 'border-slate-border bg-white focus:border-violet-500'}`}
                aria-label={`Step ${i + 1}`}
              />
            ) : <MathText text={l} />}
            {extraction.steps[i]?.unclear && <span className="chip bg-sun-50 text-secondary border border-sun-300/70 shrink-0">unclear</span>}
          </div>
        ))}
      </div>
      {editing && (
        <div className="mt-4 flex gap-2">
          <button className="btn-primary !py-2.5 text-sm" disabled={busy || lines.some(l => !l.trim())} onClick={() => onSubmit(lines)}>
            {busy ? 'Re-checking…' : 'Re-check my work'}
          </button>
          <button className="btn-ghost !py-2.5 text-sm" onClick={() => { setLines(extraction.steps.map(s => s.text)); setEditing(false) }}>
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}
