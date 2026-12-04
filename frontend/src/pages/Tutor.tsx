import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BookOpenCheck, Check, Frown, Lightbulb, MessageCircleQuestion,
  Play, Send, SkipForward, Sparkles, Trophy, X,
} from 'lucide-react'
import { useSession } from '../lib/sessionCtx'
import { CounterexampleCard, HintCards, Notebook, ThinkingMap, VisualAid } from '../components/session'
import { MathText, ReadAloud, TikoSays } from '../components/ui'
import Tiko from '../components/Tiko'
import { api, type Session } from '../lib/api'
import { scriptFor, type DemoMove } from '../lib/demo'
import { useArea } from '../lib/app'

const VERDICT_TONE: Record<string, string> = {
  correct: 'bg-mint-50 text-mint-600 border border-mint-100',
  trap_passed: 'bg-mint-50 text-mint-600 border border-mint-100',
  same_mistake: 'bg-coral-50 text-coral-600 border border-coral-100',
  trap_fell: 'bg-coral-50 text-coral-600 border border-coral-100',
  different_mistake: 'bg-sun-50 text-secondary border border-sun-300/70',
  trap_other: 'bg-sun-50 text-secondary border border-sun-300/70',
}

export default function Tutor() {
  const { s, setS } = useSession()
  const [params] = useSearchParams()
  const t = s.tutor
  const r = s.report
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [askOpen, setAskOpen] = useState(false)
  const [confirmReveal, setConfirmReveal] = useState(false)
  const wrong = r.steps.find(a => a.index === r.first_error_index)
  const inputRef = useRef<HTMLInputElement>(null)

  // ---------- reproducible demo (Student A / Student B) — evaluator area only ----------
  const { base, evaluator } = useArea()
  const demoParam = params.get('demo')
  const script = evaluator && (demoParam === 'a' || demoParam === 'b') ? demoParam : null
  const moves: DemoMove[] = script ? scriptFor(script, s.practice ? 'chapter' : 'notebook') : []
  const done = s.history.filter(h => h.role === 'student').length
  const next = moves[done]
  const [typing, setTyping] = useState(false)
  const [auto, setAuto] = useState(false)

  const run = async (fn: () => Promise<Session>) => {
    setBusy(true); setErr(null)
    try { setS(await fn()) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const submit = (text = answer) => {
    if (!text.trim()) return
    setAnswer('')
    return run(() => api.answer(s.session_id, text.trim()))
  }
  const act = (a: 'hint' | 'confused' | 'reveal') => run(() => api.action(s.session_id, a))

  const playNext = async () => {
    if (!next || busy || typing) return
    if (next.kind === 'answer') {
      setTyping(true)
      for (let i = 1; i <= next.value.length; i++) {
        setAnswer(next.value.slice(0, i))
        await new Promise(res => setTimeout(res, 55))
      }
      await new Promise(res => setTimeout(res, 350))
      setTyping(false)
      await submit(next.value)
    } else {
      await act(next.value)
    }
  }
  // Nothing left to play: switch auto-play off (adjusting state during render, not in an effect).
  if (auto && !next) setAuto(false)
  useEffect(() => {
    if (!auto || !next || busy || typing) return
    const tm = window.setTimeout(playNext, 2600)
    return () => clearTimeout(tm)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, next, busy, typing, s])

  if (r.status !== 'mistake_found') {
    return (
      <div className="mx-auto max-w-xl">
        <TikoSays mood={r.status === 'all_correct' ? 'celebrating' : 'confused'} size={140} side="bottom">
          {r.status === 'all_correct' ? 'Nothing to fix here — every step is already verified correct!' : r.clarification}
        </TikoSays>
        <div className="mt-5 text-center">
          <Link to=".." relative="path" className="btn-soft">Back to Red Pen</Link>
        </div>
      </div>
    )
  }

  const finished = t.phase === 'mastered' || t.phase === 'revealed'
  const inTrap = t.phase === 'trap'
  const level = Math.max(...t.hints.map(h => h.level), 1)
  const journey = [
    { k: 'Found', on: true },
    { k: 'Clue', on: true },
    { k: 'Fixed', on: inTrap || t.phase === 'mastered' },
    { k: 'Trap', on: t.phase === 'mastered' },
    { k: 'Mastered', on: t.phase === 'mastered' },
  ]

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* LEFT: NOTEBOOK + STEP CONTEXT */}
      <div className="space-y-5 lg:col-span-5 order-2 lg:order-1">
        <Notebook s={s} compact />
        <div className="card p-5">
          <h3 className="mb-3 font-bold text-ink">Step Reasoning Overview</h3>
          <ThinkingMap steps={r.steps} compact />
        </div>
      </div>

      {/* RIGHT: GUIDED TIKO COACHING WORKSPACE */}
      <div className="space-y-5 lg:col-span-7 order-1 lg:order-2">
        {script && (
          <div className="card flex flex-wrap items-center gap-3 border-sky-200 bg-sky-50/80 p-4">
            <span className="chip bg-sky-500 text-white">
              Evaluator Demo · {script === 'a' ? 'Student A (Quick learner)' : 'Student B (Needs scaffolding)'}
            </span>
            <span className="text-sm font-semibold text-secondary">
              {next ? <>Next move: <b>{next.kind === 'answer' ? `types “${next.value}”` : next.label}</b></> : 'Demo finished — TIKO reacted live to every move.'}
            </span>
            <div className="ml-auto flex gap-2">
              <button disabled={!next || busy || typing} onClick={playNext} className="btn-ghost !py-2 !px-3.5 text-sm">
                <SkipForward size={15} /> Next move
              </button>
              <button disabled={!next} onClick={() => setAuto(a => !a)} className="btn-primary !py-2 !px-4 text-sm">
                <Play size={15} /> {auto ? 'Pause' : 'Auto-play'}
              </button>
            </div>
          </div>
        )}

        {/* MASTERY JOURNEY STEPPER */}
        <div className="card p-3 sm:p-4">
          <div className="flex items-center gap-1.5">
            {journey.map((j, i) => (
              <div key={j.k} className="flex flex-1 items-center gap-1.5">
                <div
                  className={`flex-1 flex items-center justify-center gap-1 rounded-full py-1.5 text-[11px] sm:text-xs font-extrabold transition ${
                    j.on ? 'bg-[var(--brand-fill)] text-white shadow-sm' : 'bg-surface-2 text-muted border border-subtle'
                  }`}
                >
                  {j.on && <Check size={11} strokeWidth={3} className="text-sun-300 hidden sm:inline" />}
                  {j.k}
                </div>
                {i < journey.length - 1 && <div className={`h-0.5 w-2 rounded-full ${j.on ? 'bg-violet-400' : 'bg-slate-border'}`} />}
              </div>
            ))}
          </div>
        </div>

        {/* TIKO MENTOR SPOTLIGHT */}
        <div className="card overflow-hidden">
          <div className="bg-gradient-to-br from-violet-50/70 via-white to-sky-50/40 p-5 sm:p-6">
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
              <div className="shrink-0 rounded-3xl bg-white p-2 border border-slate-border/80 shadow-xs">
                <Tiko mood={t.mood} size={136} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-violet-700 mb-2">
                  <Sparkles size={13} /> TIKO · Your Maths Coach
                </div>
                <AnimatePresence mode="wait">
                  <motion.div
                    key={t.message + t.verdict}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="rounded-2xl border border-slate-border/80 bg-white px-5 py-4 shadow-xs"
                  >
                    <p className="text-base sm:text-[17px] font-bold leading-relaxed text-ink">{t.message}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {t.verdict && VERDICT_TONE[t.verdict] && (
                        <span className={`chip ${VERDICT_TONE[t.verdict]}`}>{t.verdict.replace(/_/g, ' ')}</span>
                      )}
                      {t.xp_gained > 0 && (
                        <span className="chip bg-sun-50 text-[var(--highlight-text)] border border-sun-300/70">
                          <Sparkles size={12} className="text-[var(--highlight-text)]" /> +{t.xp_gained} XP
                        </span>
                      )}
                      {t.badges.map(b => (
                        <span key={b} className="chip bg-[var(--brand-fill)] text-white">
                          <Trophy size={12} /> {b.replace(/_/g, ' ')}
                        </span>
                      ))}
                      {t.support_level === 'simple' && (
                        <span className="chip bg-paper border border-slate-border text-violet-700">Simpler mode active</span>
                      )}
                      {t.ai_polished && (
                        <span className="chip bg-paper border border-slate-border text-muted">Adapted by Gemini</span>
                      )}
                      <ReadAloud text={t.message} lang={s.language} />
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>

        {/* COUNTEREXAMPLE & VISUAL AIDS */}
        {wrong && r.counterexample && r.previous_text && !finished && (
          <CounterexampleCard ce={r.counterexample} prevText={r.previous_text} wrongText={wrong.text} reveal={level >= 1} />
        )}

        {t.visual && !finished && <VisualAid v={t.visual} />}

        {/* PROGRESSIVE HINTS */}
        {!finished && t.hints.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-muted px-1">Progressive Hints</div>
            <HintCards hints={t.hints} />
          </div>
        )}

        {/* STUDENT RESPONSE AREA */}
        {!finished && (
          <div className="card p-5 sm:p-6">
            {inTrap && t.trap ? (
              <div className="mb-4 rounded-2xl border border-sun-300/70 bg-gradient-to-r from-sun-50 to-white p-4">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-secondary">
                  Misconception Trap #{t.trap.number} · Prove you mastered the rule
                </div>
                <div className="mt-1.5 font-display text-xl font-bold text-ink">
                  <MathText text={t.trap.prompt} />
                </div>
                <div className="mt-1 text-sm font-semibold text-secondary">Type your answer below (e.g. x = 4).</div>
              </div>
            ) : (
              <div className="mb-4">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-violet-700">
                  Your Turn · Rewrite Step {r.first_error_index}
                </div>
                <div className="mt-1 text-sm font-semibold text-secondary">
                  Starting from <MathText text={r.previous_text ?? ''} className="text-ink bg-paper px-2 py-0.5 rounded-lg border border-slate-border" />, write the correct next step.
                </div>
              </div>
            )}

            <form onSubmit={e => { e.preventDefault(); submit() }} className="flex flex-col sm:flex-row gap-2.5">
              <input
                ref={inputRef}
                value={answer}
                onChange={e => setAnswer(e.target.value)}
                disabled={busy || typing}
                placeholder={inTrap ? 'Type your answer, e.g. x = …' : 'Type the corrected step, e.g. 2x = …'}
                aria-label="Your answer"
                className="math w-full rounded-2xl border-2 border-slate-border bg-white px-4 py-3 text-lg outline-none transition focus:border-violet-500 focus:ring-4 focus:ring-violet-100"
              />
              <button type="submit" disabled={busy || typing || !answer.trim()} className="btn-primary shrink-0 px-6">
                <Send size={17} /> <span>Check Step</span>
              </button>
            </form>
            {err && <p className="mt-2.5 text-sm font-bold text-coral-600">{err}</p>}

            <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-slate-border/70">
              <button onClick={() => act('hint')} disabled={busy || level >= 4} className="btn-soft !py-2 !px-3.5 text-sm">
                <Lightbulb size={15} /> {level >= 4 ? 'All hints shown' : 'Next hint'}
              </button>
              <button onClick={() => act('confused')} disabled={busy} className="btn-soft !py-2 !px-3.5 text-sm">
                <Frown size={15} /> I’m still confused
              </button>
              <button onClick={() => setAskOpen(true)} className="btn-soft !py-2 !px-3.5 text-sm">
                <MessageCircleQuestion size={15} /> Ask TIKO
              </button>
              <button onClick={() => setConfirmReveal(true)} disabled={busy} className="btn-ghost !py-2 !px-3.5 text-sm sm:ml-auto text-secondary">
                <BookOpenCheck size={15} /> Full solution
              </button>
            </div>

            {confirmReveal && (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-sun-300/70 bg-sun-50 p-3.5 text-sm font-bold text-ink">
                <span>You’re very close! Want one more try before revealing the solution?</span>
                <div className="flex gap-2 ml-auto">
                  <button className="btn-primary !py-1.5 !px-3.5 text-xs" onClick={() => { setConfirmReveal(false); inputRef.current?.focus() }}>
                    Try once more
                  </button>
                  <button className="btn-ghost !py-1.5 !px-3.5 text-xs" onClick={() => { setConfirmReveal(false); act('reveal') }}>
                    Show solution
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MASTERED / REVEALED COMPLETION */}
        {finished && (
          <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="card overflow-hidden">
            {t.phase === 'mastered' && (
              <div className="bg-gradient-to-r from-mint-100 via-mint-50 to-white p-6 text-center border-b border-mint-100">
                <span className="chip bg-mint-500 text-white">Concept Mastered</span>
                <div className="mt-2 font-display text-2xl font-bold text-ink">{s.misconception?.concept}</div>
                <p className="mt-1 text-sm font-semibold text-secondary">
                  You pinpointed the slip, fixed the step, and dodged the trap question.
                </p>
              </div>
            )}
            {t.solution && (
              <div className="p-6">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-muted">
                  Full Correct Solution · Verified with SymPy
                </div>
                <ol className="mt-3 space-y-2">
                  {t.solution.map((l, i) => (
                    <li key={i} className="flex items-center gap-3 rounded-xl bg-paper px-3.5 py-2 border border-slate-border/60">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-mint-50 text-xs font-extrabold text-mint-600">{i + 1}</span>
                      <MathText text={l} className="text-base sm:text-lg text-ink" />
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <div className="flex flex-wrap gap-3 border-t border-slate-border/70 bg-paper/50 p-5">
              {evaluator ? (
                <Link to={base} className="btn-primary">Back to Evaluator Demo</Link>
              ) : (
                <>
                  {s.practice ? (
                    <Link to={`${base}/practice/${s.practice.chapter}?topic=${s.practice.topic}`} className="btn-primary">
                      Next {s.practice.topic_name} question
                    </Link>
                  ) : (
                    <Link to={`${base}/upload`} className="btn-primary">Analyse another notebook</Link>
                  )}
                  {s.misconception?.practice && !s.practice && (
                    <Link to={`${base}/practice/${s.misconception.practice.chapter}?topic=${s.misconception.practice.topic}`} className="btn-soft">
                      Practise {s.misconception.practice.topic_name}
                    </Link>
                  )}
                  <Link to={`${base}/progress`} className="btn-ghost">View my progress</Link>
                </>
              )}
            </div>
          </motion.div>
        )}

        {/* CONVERSATION LOG */}
        {s.history.length > 1 && (
          <details className="card p-5">
            <summary className="cursor-pointer font-bold text-ink text-sm">Session coaching log ({s.history.length} turns)</summary>
            <ul className="mt-3 space-y-2">
              {s.history.map((h, i) => (
                <li key={i} className={`flex ${h.role === 'student' ? 'justify-end' : ''}`}>
                  <span className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm font-semibold ${h.role === 'student' ? 'bg-[var(--brand-fill)] text-white' : 'bg-surface-2 border border-subtle text-ink'}`}>
                    {h.text}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <AnimatePresence>{askOpen && <AskPanel sid={s.session_id} onClose={() => setAskOpen(false)} />}</AnimatePresence>
    </div>
  )
}

function AskPanel({ sid, onClose }: { sid: string; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [log, setLog] = useState<{ role: 'me' | 'tiko'; text: string; ai?: boolean }[]>([
    { role: 'tiko', text: 'Ask me anything about THIS question or the rule behind your mistake. I won’t spoil the answer, but I’ll help you spot it!' },
  ])
  const [busy, setBusy] = useState(false)
  const send = async () => {
    if (!q.trim()) return
    const question = q.trim()
    setQ(''); setLog(l => [...l, { role: 'me', text: question }]); setBusy(true)
    try {
      const r = await api.ask(sid, question)
      setLog(l => [...l, { role: 'tiko', text: r.reply, ai: r.ai }])
    } catch (e) {
      setLog(l => [...l, { role: 'tiko', text: (e as Error).message }])
    } finally { setBusy(false) }
  }
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs dark:bg-black/65" onClick={onClose}>
      <motion.aside
        initial={{ x: 40 }}
        animate={{ x: 0 }}
        exit={{ x: 40 }}
        onClick={e => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col bg-surface shadow-2xl border-l border-subtle"
        aria-label="Ask TIKO"
      >
        <div className="flex items-center gap-3 border-b border-subtle bg-surface-2 p-4">
          <Tiko mood="explaining" size={52} />
          <div>
            <div className="font-bold text-ink">Ask TIKO about this step</div>
            <div className="text-xs font-semibold text-muted">Context-aware guidance for your exact problem</div>
          </div>
          <button onClick={onClose} className="ml-auto btn-ghost !p-2" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {log.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'me' ? 'justify-end' : ''}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm font-semibold leading-relaxed ${m.role === 'me' ? 'bg-[var(--brand-fill)] text-white' : 'bg-surface-2 border border-subtle text-ink'}`}>
                {m.text}
                {m.role === 'tiko' && m.ai === false && i > 0 && (
                  <div className="mt-1 text-[11px] text-muted">offline reply (no Gemini key)</div>
                )}
              </div>
            </div>
          ))}
          {busy && (
            <div className="flex">
              <div className="rounded-2xl bg-paper border border-slate-border px-4 py-2.5"><Tiko mood="thinking" size={40} /></div>
            </div>
          )}
        </div>
        <form onSubmit={e => { e.preventDefault(); send() }} className="flex gap-2 border-t border-subtle p-4 bg-surface">
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            maxLength={400}
            placeholder="Why did the sign flip here?"
            className="field flex-1 !py-2.5 !text-sm"
          />
          <button className="btn-primary !px-4" disabled={busy || !q.trim()} aria-label="Send"><Send size={17} /></button>
        </form>
      </motion.aside>
    </motion.div>
  )
}
