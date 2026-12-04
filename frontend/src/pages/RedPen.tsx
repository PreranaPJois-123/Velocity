import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowDown, ArrowRight, Brain, Calculator, Check, CircleDashed, Lightbulb, ListTree, Search, X } from 'lucide-react'
import { useSession } from '../lib/sessionCtx'
import { BranchTreeCard, CounterexampleCard, Notebook, ReadCheck, TikoTeacherPanel, UncertainStepsBanner } from '../components/session'
import { MathText, ReadAloud, TikoSays } from '../components/ui'
import Tiko from '../components/Tiko'
import { api } from '../lib/api'
import { useArea } from '../lib/app'

export default function RedPen() {
  const { s, setS } = useSession()
  const { search } = useLocation()
  const { base, evaluator } = useArea()
  const [busy, setBusy] = useState(false)
  const [inspect, setInspect] = useState<number | null>(null)
  const [editTarget, setEditTarget] = useState<number | null>(null)
  const readCheckRef = useRef<HTMLDivElement | null>(null)
  const r = s.report
  const p = s.practice
  const wrong = r.steps.find(a => a.index === r.first_error_index)
  const counts = {
    correct: r.steps.filter(a => a.status === 'correct').length,
    error: r.steps.filter(a => a.status === 'first_error').length,
    pending: r.steps.filter(a => a.status === 'carried' || a.status === 'another_error' || a.status === 'pending').length,
  }
  const practiceUrl = s.misconception?.practice
    ? `${base}/practice/${s.misconception.practice.chapter}?topic=${s.misconception.practice.topic}`
    : null

  const recheck = async (steps: string[]) => {
    setBusy(true)
    try {
      setS(await api.clarify(s.session_id, steps))
      setEditTarget(null)
    } finally { setBusy(false) }
  }

  const jumpToEditStep = (stepIdx: number) => {
    setEditTarget(stepIdx)
    setInspect(stepIdx)
    readCheckRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT: NOTEBOOK + EDIT STEPS */}
      <div className="lg:col-span-6 space-y-5">
        <Notebook s={s} selected={inspect} onSelect={setInspect} />
        <div ref={readCheckRef}>
          <ReadCheck
            key={`${JSON.stringify(s.extraction.steps)}-${editTarget ?? 'none'}`}
            extraction={s.extraction}
            highlight={editTarget ?? r.clarify_index}
            onSubmit={recheck}
            busy={busy}
          />
        </div>
      </div>

      {/* RIGHT: AT-A-GLANCE DIAGNOSIS + TEACHER EXPLANATION + COUNTEREXAMPLE + TUTOR CTA */}
      <div className="lg:col-span-6 space-y-5">
        {r.uncertain_steps && r.uncertain_steps.length > 0 && (
          <UncertainStepsBanner steps={r.uncertain_steps} onEditStep={jumpToEditStep} />
        )}

        {r.status === 'mistake_found' && wrong && (
          <>
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
              <div className="relative flex flex-col sm:flex-row sm:items-center gap-4 overflow-hidden bg-gradient-to-br from-coral-100 via-coral-50 to-surface p-5 sm:p-6 border-b border-coral-200/80">
                <div className="orb -right-10 -top-10 h-40 w-40 bg-coral-300/40" />
                <div className="relative shrink-0 flex justify-center"><Tiko mood="mistake" size={112} /></div>
                <div className="relative">
                  <span className="chip bg-coral-500 text-white shadow-md shadow-coral-500/30">First incorrect step identified</span>
                  <h2 className="mt-2 font-display text-[1.7rem] font-extrabold leading-tight text-ink">Step {r.first_error_index} is where your thinking broke</h2>
                  <p className="mt-1 text-sm font-semibold text-secondary">
                    {r.uncertain_steps && r.uncertain_steps.length > 0
                      ? `TIKO verified your readable steps and spotted a confirmed slip at Step ${r.first_error_index}. Confirm any unclear step above to finish checking.`
                      : counts.pending === 0
                        ? `Every line before Step ${r.first_error_index} is mathematically sound — let's fix this step together.`
                        : `Every line before Step ${r.first_error_index} is mathematically sound. Steps below it are paused as pending.`}
                  </p>
                </div>
              </div>

              <div className="space-y-5 p-5 sm:p-6">
                {/* Evidence timeline: every step is a selectable evidence marker */}
                <div className="flex items-center justify-between gap-2"><span className="kicker !text-coral-600"><Search size={12} /> Evidence timeline</span><span className="text-[11px] font-bold text-muted">Tap a marker to inspect it</span></div>
                <div className="flex items-center gap-1.5 overflow-x-auto scroll-thin pb-1" aria-label="Step-by-step status">
                  {r.steps.map((st, i) => {
                    const c = st.status === 'first_error' ? 'bg-coral-500 text-white ring-4 ring-coral-200 scale-110'
                      : st.status === 'correct' || st.status === 'given' ? 'bg-mint-500 text-white'
                        : 'bg-sun-100 text-sun-600 border border-dashed border-sun-400'
                    return (
                      <div key={st.index} className="flex items-center gap-1.5">
                        {i > 0 && <span className={`h-0.5 w-5 sm:w-8 rounded-full ${st.status === 'correct' || st.status === 'given' ? 'bg-mint-300' : st.status === 'first_error' ? 'bg-coral-300' : 'bg-sun-300'}`} />}
                        <motion.button initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: i * 0.08, type: 'spring' }}
                          title={`Step ${st.index}: ${st.status.replace('_', ' ')}`} aria-pressed={inspect === st.index}
                          onClick={() => setInspect(inspect === st.index ? null : st.index)}
                          className={`grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-xs font-extrabold transition ${c} ${inspect === st.index ? 'outline-2 outline-offset-2 outline-violet-500' : ''}`}>
                          {st.status === 'first_error' ? <X size={15} strokeWidth={3} /> : st.status === 'correct' || st.status === 'given' ? <Check size={14} strokeWidth={3} /> : st.index}
                        </motion.button>
                      </div>
                    )
                  })}
                </div>
                {inspect != null && (() => {
                  const st = r.steps.find(x => x.index === inspect)
                  if (!st) return null
                  const tone = st.status === 'first_error' ? 'border-coral-200 bg-coral-50/70' : st.status === 'correct' || st.status === 'given' ? 'border-mint-200 bg-mint-50/60' : 'border-sun-200 bg-sun-50/60'
                  const verdict: Record<string, string> = { given: 'Given: the starting equation', correct: 'Valid: SymPy confirms this follows from the line above', first_error: 'Broken: this is the first step that changes the answer', carried: 'Carried: follows the broken step, so it inherits the error', another_error: 'Another slip after the first one', unreadable: 'Unreadable: TIKO couldn’t read this line', unverified: 'Not machine-checked', pending: 'Paused: waiting for the first mistake to be fixed' }
                  return (
                    <motion.div key={inspect} initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className={`rounded-2xl border p-4 ${tone}`}>
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Evidence #{st.index}</div>
                      <div className="mt-1 text-lg"><MathText text={st.text} /></div>
                      <div className="mt-1 text-sm font-bold text-secondary">{verdict[st.status] ?? st.status}</div>
                      {st.note && <div className="mt-1 text-sm font-semibold text-secondary">{st.note}</div>}
                      {st.rule && <span className="chip mt-2 bg-white/70 text-secondary border border-slate-border">{st.rule}</span>}
                    </motion.div>
                  )
                })()}

                {/* At-a-glance status bar */}
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="rounded-2xl border border-mint-100 bg-mint-50/60 px-3 py-2.5">
                    <div className="flex items-center justify-center gap-1 text-mint-600 font-display text-lg font-bold tabular">
                      <Check size={16} strokeWidth={3} /> {counts.correct}
                    </div>
                    <div className="text-[11px] font-bold text-secondary">Correct steps</div>
                  </div>
                  <div className="rounded-2xl border border-coral-100 bg-coral-50/80 px-3 py-2.5">
                    <div className="flex items-center justify-center gap-1 text-coral-600 font-display text-lg font-bold tabular">
                      <X size={16} strokeWidth={3} /> {counts.error}
                    </div>
                    <div className="text-[11px] font-bold text-coral-600">First mistake</div>
                  </div>
                  <div className="rounded-2xl border border-sun-300/70 bg-sun-50/70 px-3 py-2.5">
                    <div className="flex items-center justify-center gap-1 text-[var(--highlight-text)] font-display text-lg font-bold tabular">
                      <CircleDashed size={15} /> {counts.pending}
                    </div>
                    <div className="text-[11px] font-bold text-secondary">Dependent pending</div>
                  </div>
                </div>

                {/* Highlighted broken line */}
                <div className="overflow-hidden rounded-3xl border border-slate-border">
                  {r.previous_text && (
                    <div className="flex flex-wrap items-center gap-2.5 bg-mint-50/70 px-4 py-3">
                      <span className="chip bg-mint-500 text-white"><Check size={12} strokeWidth={3} /> Correct so far</span>
                      <MathText text={r.previous_text} className="text-lg text-secondary" />
                    </div>
                  )}
                  {r.previous_text && <div className="flex justify-center bg-white py-1 text-coral-400"><ArrowDown size={16} /></div>}
                  <div className="relative bg-coral-50/80 px-4 py-4">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-coral-600">Where your thinking broke</div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                      <span className="chip bg-coral-500 text-white">Step {r.first_error_index}</span>
                      <span className="relative inline-block">
                        <MathText text={wrong.text} className="text-2xl text-coral-600" />
                        <svg className="pointer-events-none absolute -inset-x-3 -inset-y-2 h-[calc(100%+16px)] w-[calc(100%+24px)]" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden>
                          <motion.ellipse cx="50" cy="20" rx="48" ry="17" fill="none" stroke="var(--accent-error)" strokeWidth="1.8" vectorEffect="non-scaling-stroke"
                            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.4, duration: 0.8, ease: 'easeInOut' }} />
                        </svg>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Clear explanation */}
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted">Why this step is incorrect</div>
                  <p className="mt-1.5 text-[15px] font-semibold leading-relaxed text-secondary">
                    {s.misconception?.explanation}
                    {r.detail && r.detail !== s.misconception?.explanation && (
                      <span className="text-secondary"> ({r.detail})</span>
                    )}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-violet-100 bg-violet-50/60 p-3.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-violet-700">
                      <Brain size={14} /> Concept
                    </div>
                    <div className="mt-1 font-bold text-ink">{r.concept}</div>
                  </div>
                  <div className="rounded-2xl border border-sun-300/60 bg-sun-50/70 p-3.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-secondary">
                      <Calculator size={14} /> Error Category
                    </div>
                    <div className="mt-1 font-bold text-ink">{r.category === 'calculation' ? 'Calculation slip' : 'Concept mix-up'}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <ReadAloud text={`${s.misconception?.explanation} ${r.detail}`} lang={s.language} />
                  <Link to={`map${search}`} className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-700 hover:underline">
                    <ListTree size={14} /> View full step-by-step reasoning →
                  </Link>
                </div>
              </div>
            </motion.div>

            {r.teacher_explanation && (
              <TikoTeacherPanel
                teacher={r.teacher_explanation}
                stepIndex={r.first_error_index}
                correctCount={counts.correct}
                practiceUrl={practiceUrl}
              />
            )}

            {r.branch_groups && r.branch_groups.length > 0 && (
              <BranchTreeCard groups={r.branch_groups} selected={inspect} onSelect={setInspect} />
            )}

            {r.counterexample && r.previous_text && (
              <CounterexampleCard ce={r.counterexample} prevText={r.previous_text} wrongText={wrong.text} />
            )}

            <div className="surface-hero !rounded-3xl p-5 flex flex-wrap items-center gap-4">
              <div className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/15 text-sun-300">
                <Lightbulb size={22} />
              </div>
              <div className="relative flex-1 min-w-[200px]">
                <div className="font-bold">Ready to fix Step {r.first_error_index} yourself?</div>
                <p className="text-xs sm:text-sm font-semibold text-white/70">TIKO won’t spoil the answer — it coaches you with hints & visuals until it clicks.</p>
              </div>
              <Link to={`tutor${search}`} className="relative btn-sun !py-2.5 !px-5 text-sm shrink-0">
                Start TIKO Tutoring <ArrowRight size={17} />
              </Link>
            </div>
          </>
        )}

        {r.status === 'all_correct' && (
          <div className="space-y-5">
            <div className="card p-6 sm:p-7">
              <TikoSays mood="celebrating" size={140} side="bottom">
                <div className="font-display text-xl font-bold text-ink">
                  {r.note
                    ? 'Looking good so far!'
                    : r.branch_groups && r.branch_groups.length > 0
                      ? 'Both branches check out!'
                      : 'Every single step checks out!'}
                </div>
                <p className="mt-1 text-secondary">
                  {r.note ?? (
                    r.branch_groups && r.branch_groups.length > 0
                      ? 'Great! You split the equation into alternative cases, and SymPy verified every branch and final root against the original equation.'
                      : 'TIKO verified each line mathematically with SymPy and found zero mistakes. Great reasoning!'
                  )}
                </p>
              </TikoSays>
              {r.solution && !r.note && (
                <div className="mt-5 rounded-2xl border border-mint-100 bg-mint-50 p-4">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-mint-600">Verified Final Answer</div>
                  <MathText text={r.solution[r.solution.length - 1]} className="mt-1 block text-xl text-ink" />
                </div>
              )}
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to={`map${search}`} className="btn-soft">View Step Analysis</Link>
                {p && r.note && (
                  <Link to={`${base}/practice/${p.chapter}/q/${p.question_id}?from=${s.session_id}`} className="btn-primary">
                    Continue this solution
                  </Link>
                )}
                {p ? (
                  <Link to={`${base}/practice/${p.chapter}?topic=${p.topic}`} className={r.note ? 'btn-ghost' : 'btn-primary'}>
                    More {p.topic_name} questions
                  </Link>
                ) : (
                  <Link to={evaluator ? base : `${base}/upload`} className="btn-primary">
                    Analyse another notebook
                  </Link>
                )}
              </div>
            </div>
            {r.branch_groups && r.branch_groups.length > 0 && (
              <BranchTreeCard groups={r.branch_groups} selected={inspect} onSelect={setInspect} />
            )}
          </div>
        )}

        {r.status === 'needs_clarification' && (
          <div className="space-y-5">
            <div className="card p-6 sm:p-7">
              <TikoSays mood="confused" size={130} side="bottom">
                <div className="font-display text-xl font-bold text-ink">TIKO needs a quick check</div>
                <p className="mt-1 text-secondary">{r.clarification}</p>
                <p className="mt-2 text-xs sm:text-sm text-muted">
                  TIKO prefers asking rather than guessing — a misread symbol could hide your real working.
                  {counts.correct > 0 && ` Meanwhile, TIKO already verified ${counts.correct} other readable step${counts.correct === 1 ? '' : 's'} below.`}
                </p>
              </TikoSays>
              <p className="mt-5 text-center text-sm font-bold text-violet-700">
                ← Fix the highlighted step on the left, then press “Re-check my work”.
              </p>
            </div>
            {r.teacher_explanation && (
              <TikoTeacherPanel
                teacher={r.teacher_explanation}
                stepIndex={r.first_error_index}
                correctCount={counts.correct}
                practiceUrl={practiceUrl}
              />
            )}
            {r.branch_groups && r.branch_groups.length > 0 && (
              <BranchTreeCard groups={r.branch_groups} selected={inspect} onSelect={setInspect} />
            )}
          </div>
        )}
      </div>
    </div>
  )
}
