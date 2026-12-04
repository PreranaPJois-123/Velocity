import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle, ArrowLeft, Camera, CheckCircle2, Compass, FileText, FlaskConical, GitBranch, History, Keyboard,
  Lightbulb, ListOrdered, Loader2, RefreshCw, Send, ShieldCheck, Sparkles, Target, Trash2, UploadCloud, X, XCircle,
} from 'lucide-react'
import { api, ApiError, type SolverHistoryItem, type SolverMode, type SolverSession, type Verification } from '../lib/api'
import { useAuth } from '../lib/auth'
import { MathText, Reveal, StatePanel } from '../components/ui'
import Tiko from '../components/Tiko'

const EXAMPLES = ['Solve 2(x + 3) = 14', 'Solve x² − 5x + 6 = 0', 'Find the 10th term of the AP 3, 7, 11, …', 'Solve x + y = 10 and x − y = 2']

function LabShell({ children }: { children: React.ReactNode }) {
  return <div className="relative">{children}</div>
}

// =====================================================================
// Start a question
// =====================================================================

export function SolverHome() {
  const nav = useNavigate()
  const [tab, setTab] = useState<'type' | 'photo' | 'pdf'>('type')
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [hist, setHist] = useState<{ sessions: SolverHistoryItem[]; ai_available: boolean } | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => { api.solverHistory().then(setHist).catch(() => setHist({ sessions: [], ai_available: false })) }, [])

  const pick = (f?: File | null) => {
    setErr(null)
    if (!f) return
    const pdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    if (tab === 'pdf' && !pdf) return setErr('Choose a PDF worksheet.')
    if (tab === 'photo' && !/^image\/(jpeg|png|webp)$/.test(f.type)) return setErr('Choose a JPG, PNG or WEBP image.')
    if (f.size > (pdf ? 10 : 8) * 1024 * 1024) return setErr(`That file is too large (max ${pdf ? 10 : 8} MB).`)
    setFile(f)
  }
  const go = async () => {
    setBusy(true); setErr(null)
    try {
      const s = await api.solverStart(tab === 'type' ? { text } : { file: file ?? undefined })
      nav(`/app/solver/${s.id}`)
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Something went wrong.'); setBusy(false) }
  }
  const ready = tab === 'type' ? text.trim().length >= 3 : !!file

  return (
    <LabShell>
      <section className="page-title relative overflow-hidden rounded-[2rem] border border-subtle p-6 sm:p-9">
        <div className="notebook-grid absolute inset-0 opacity-50 [mask-image:linear-gradient(120deg,transparent_12%,black_62%)]" />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <span className="kicker !text-[var(--interactive-text)]"><FlaskConical size={13} /> AI Solver · Solution laboratory</span>
            <h1 className="mt-3 text-3xl sm:text-[2.6rem] font-extrabold leading-[1.08]">Any maths question.<br /><span className="text-gradient">Three ways to crack it.</span></h1>
            <p className="mt-3 max-w-xl font-semibold text-secondary">Type it, snap it or upload a worksheet. TIKO explains, and <b className="text-secondary">SymPy independently checks the answer</b>, so the maths is never just the AI’s word.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {([['guide', Compass, 'Guide me', 'bg-mint-100 text-mint-700'], ['steps', ListOrdered, 'Step-by-step', 'bg-violet-100 text-violet-700'], ['answer', Target, 'Just the answer', 'bg-sun-100 text-sun-600']] as const).map(([k, I, l, c]) => (
                <span key={k} className={`chip !py-1.5 !px-3 ${c}`}><I size={14} /> {l}</span>
              ))}
            </div>
          </div>
          <div className="hidden lg:flex justify-center"><Tiko mood="thinking" size={190} orbit /></div>
        </div>
      </section>

      <section className="card mt-6 p-5 sm:p-7">
        <div className="glass mb-5 inline-flex gap-1 rounded-2xl p-1.5">
          {([['type', Keyboard, 'Type it'], ['photo', Camera, 'Photo / screenshot'], ['pdf', FileText, 'PDF worksheet']] as const).map(([k, I, l]) => (
            <button key={k} onClick={() => { setTab(k); setFile(null); setErr(null) }}
              className={`relative flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold cursor-pointer ${tab === k ? 'text-white' : 'text-secondary hover:text-ink'}`}>
              {tab === k && <motion.span layoutId="solver-src" className="absolute inset-0 rounded-xl bg-gradient-to-r from-[var(--interactive-fill)] to-[var(--brand-fill)]" />}
              <I size={15} className="relative" /><span className="relative">{l}</span>
            </button>
          ))}
        </div>

        {tab === 'type' ? (
          <div>
            <textarea value={text} onChange={e => setText(e.target.value)} maxLength={1500} rows={4} placeholder="e.g. Solve 3x − 7 = 2x + 5"
              className="field notebook-grid !rounded-3xl !py-4 math !text-lg !font-semibold resize-none" aria-label="Your question" />
            <div className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES.map(e => <button key={e} onClick={() => setText(e)} className="chip border border-slate-border bg-white !py-1.5 text-secondary hover:border-violet-300 hover:text-violet-700 cursor-pointer">{e}</button>)}
            </div>
          </div>
        ) : (
          <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files?.[0]) }}
            onClick={() => input.current?.click()} role="button" tabIndex={0} onKeyDown={e => { if (e.key === 'Enter') input.current?.click() }}
            className="flex cursor-pointer flex-col items-center rounded-3xl border-2 border-dashed border-sky-200 bg-gradient-to-br from-sky-50/60 to-violet-50/60 px-6 py-10 text-center transition hover:border-sky-400">
            {file ? (
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-sky-100 text-sky-600">{tab === 'pdf' ? <FileText size={22} /> : <Camera size={22} />}</span>
                <div className="text-left"><div className="font-bold">{file.name}</div><div className="text-xs font-semibold text-muted">{(file.size / 1024).toFixed(0)} KB · tap to change</div></div>
                <button onClick={e => { e.stopPropagation(); setFile(null) }} className="rounded-xl p-2 text-muted hover:bg-white cursor-pointer" aria-label="Remove"><X size={18} /></button>
              </div>
            ) : (
              <>
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-sky-500 to-violet-600 text-white shadow-[var(--shadow-glow)]"><UploadCloud size={26} /></span>
                <div className="mt-3 font-display font-bold">{tab === 'pdf' ? 'Drop a PDF worksheet' : 'Drop a photo or screenshot'}</div>
                <div className="text-sm font-semibold text-muted">{tab === 'pdf' ? 'Up to 10 MB · TIKO lists the questions, you pick one' : 'JPG, PNG or WEBP up to 8 MB · handwriting or textbook'}</div>
              </>
            )}
            <input ref={input} type="file" className="hidden" accept={tab === 'pdf' ? 'application/pdf,.pdf' : 'image/jpeg,image/png,image/webp'} onChange={e => pick(e.target.files?.[0])} />
          </div>
        )}
        {err && <div className="mt-3 rounded-2xl border border-coral-100 bg-coral-50 px-4 py-3 text-sm font-bold text-coral-600">{err}</div>}
        {hist && !hist.ai_available && <div className="mt-3 rounded-2xl border border-sun-200 bg-sun-50 px-4 py-3 text-sm font-bold text-secondary">The AI Solver is unavailable right now (AI is off or this week’s AI allowance is used up). Alternate Universe and Challenges still work.</div>}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button onClick={go} disabled={!ready || busy} className="btn-primary !px-7">{busy ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={18} />} {busy ? 'TIKO is working it out…' : 'Solve with TIKO'}</button>
          <Link to="/app/universe" className="btn-ghost"><GitBranch size={17} /> Try Alternate Universe</Link>
        </div>
        <AnimatePresence>{busy && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="mt-5 flex items-center gap-4 rounded-3xl tint-sky p-4"><Tiko mood="analysing" size={70} />
              <div className="text-sm font-semibold text-secondary">{tab === 'type' ? 'Writing the solution, then checking it with SymPy…' : 'Reading your question, solving it, then checking the answer with SymPy…'}<div className="mt-2 h-1.5 w-48 overflow-hidden rounded-full bg-white/60"><motion.div className="h-full w-1/3 rounded-full bg-gradient-to-r from-sky-500 to-violet-600" animate={{ x: ['-100%', '300%'] }} transition={{ repeat: Infinity, duration: 1.2 }} /></div></div>
            </div>
          </motion.div>)}</AnimatePresence>
      </section>

      {hist && hist.sessions.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><History size={18} className="text-violet-600" /> Your recent questions</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {hist.sessions.slice(0, 8).map((s, i) => (
              <Reveal key={s.id} i={i}><Link to={`/app/solver/${s.id}`} className="card-interactive flex items-center gap-3 p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-sky-400 to-violet-600 text-white">{s.source === 'pdf' ? <FileText size={17} /> : s.source === 'image' ? <Camera size={17} /> : <Keyboard size={17} />}</span>
                <div className="min-w-0 flex-1"><div className="truncate font-bold"><MathText text={s.question} className="!font-bold" /></div>
                  <div className="text-xs font-semibold text-muted">{new Date(s.created * 1000).toLocaleDateString([], { day: 'numeric', month: 'short' })}</div></div>
                <VerifyChip status={s.verified} />
              </Link></Reveal>
            ))}
          </div>
        </section>
      )}
    </LabShell>
  )
}

function VerifyChip({ status }: { status: string | null | undefined }) {
  if (status === 'verified') return <span className="chip bg-mint-50 text-mint-700 border border-mint-100"><ShieldCheck size={12} /> SymPy verified</span>
  if (status === 'corrected') return <span className="chip bg-sun-50 text-sun-600 border border-sun-200"><AlertTriangle size={12} /> Corrected by SymPy</span>
  if (status === 'unverified') return <span className="chip bg-paper text-muted border border-slate-border">Not machine-checked</span>
  return null
}

// =====================================================================
// A solved question: three modes
// =====================================================================

export function SolverSessionPage() {
  const { id = '' } = useParams()
  const nav = useNavigate()
  const { user } = useAuth()
  const [s, setS] = useState<SolverSession | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<SolverMode>(user?.prefs?.solver_mode ?? 'steps')

  useEffect(() => { api.solverGet(id).then(setS).catch(e => setErr(e.message)) }, [id])

  const act = async (fn: () => Promise<SolverSession>) => {
    setBusy(true); setErr(null)
    try { setS(await fn()) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  if (err && !s) return <StatePanel mood="confused" title="TIKO couldn’t open this question" action={<Link to="/app/solver" className="btn-primary">Back to the Solver</Link>}>{err}</StatePanel>
  if (!s) return <div className="space-y-4"><div className="h-40 rounded-[2rem] shimmer" /><div className="h-96 rounded-[1.6rem] shimmer" /></div>
  const r = s.result
  const back = <Link to="/app/solver" className="inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-violet-700"><ArrowLeft size={16} /> New question</Link>

  if (s.stage === 'choose') return <div className="space-y-5">{back}<Choose s={s} busy={busy} onChoose={(i, t) => act(() => api.solverChoose(s.id, i, t))} />{err && <ErrBox msg={err} />}</div>
  if (s.stage !== 'solved' || !r) {
    return <div className="space-y-5">{back}<StatePanel mood="confused" title="This question wasn’t solved" action={<button onClick={() => act(() => api.solverRetry(s.id))} className="btn-primary" disabled={busy}><RefreshCw size={16} /> Try again</button>}>{s.error ?? err ?? 'Something went wrong.'}</StatePanel></div>
  }

  return (
    <div className="space-y-5">
      {back}
      {/* question card */}
      <section className="relative overflow-hidden rounded-[2rem] border border-sky-100 bg-gradient-to-br from-white via-sky-50/70 to-violet-50/70 p-6 sm:p-8" style={{ boxShadow: 'var(--shadow-card)' }}>
        <div className="notebook-grid absolute inset-0 opacity-50 [mask-image:linear-gradient(90deg,transparent,black)]" />
        <div className="relative flex flex-wrap items-start gap-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="kicker !text-sky-600"><FlaskConical size={13} /> {r.topic || 'Question'}</span>
              <VerifyChip status={s.verification?.status} />
            </div>
            <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold leading-snug"><MathText text={r.question || s.question} className="!font-extrabold" /></h1>
          </div>
          <button onClick={async () => { if (window.confirm('Delete this question?')) { await api.solverDelete(s.id); nav('/app/solver') } }} className="rounded-xl p-2.5 text-ink/35 hover:bg-coral-50 hover:text-coral-600 cursor-pointer" aria-label="Delete"><Trash2 size={17} /></button>
        </div>
      </section>

      {!r.supported ? (
        <StatePanel mood="confused" title="This one is outside what the Solver handles">{r.unsupported_reason}</StatePanel>
      ) : r.needs_clarification ? (
        <Clarify s={s} />
      ) : (
        <>
          {/* mode switch */}
          <div className="grid gap-2 sm:grid-cols-3">
            {([['guide', Compass, 'Guide me', 'One hint at a time. You do the thinking.', 'from-mint-500 to-sky-500'],
              ['steps', ListOrdered, 'Step-by-step', 'Every step, the rule, and why.', 'from-[var(--brand-fill)] to-[var(--interactive-fill)]'],
              ['answer', Target, 'Just the answer', 'Final answer with a quick check.', 'from-[var(--warning-text)] to-[var(--error-fill)]']] as const).map(([k, I, l, d, g]) => (
              <button key={k} onClick={() => setMode(k)}
                className={`relative overflow-hidden rounded-3xl border-2 p-4 text-left transition cursor-pointer ${mode === k ? 'border-transparent text-white shadow-[var(--shadow-glow)]' : 'border-subtle bg-surface hover:border-strong'}`}>
                {mode === k && <motion.span layoutId="solver-mode" className={`absolute inset-0 bg-gradient-to-br ${g}`} transition={{ type: 'spring', stiffness: 380, damping: 32 }} />}
                <div className="relative flex items-center gap-2 font-display font-bold"><I size={18} /> {l}</div>
                <div className={`relative mt-1 text-xs font-semibold ${mode === k ? 'text-white/85' : 'text-muted'}`}>{d}</div>
              </button>
            ))}
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={mode} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              {mode === 'steps' && <Steps s={s} />}
              {mode === 'answer' && <Answer s={s} onSteps={() => setMode('steps')} />}
              {mode === 'guide' && <Guide s={s} setS={setS} onSteps={() => setMode('steps')} />}
            </motion.div>
          </AnimatePresence>
        </>
      )}
      {err && <ErrBox msg={err} />}
    </div>
  )
}

function ErrBox({ msg }: { msg: string }) {
  return <div className="rounded-2xl border border-coral-100 bg-coral-50 px-4 py-3 text-sm font-bold text-coral-600">{msg}</div>
}

function Choose({ s, busy, onChoose }: { s: SolverSession; busy: boolean; onChoose: (i: number, text?: string) => void }) {
  const [edits, setEdits] = useState<string[]>(s.choices.map(c => c.text))
  return (
    <div className="card p-6">
      <div className="flex items-center gap-4"><Tiko mood="thinking" size={90} />
        <div><h1 className="text-xl font-extrabold">{s.choices.length > 1 ? `TIKO found ${s.choices.length} questions` : 'Did TIKO read this right?'}</h1>
          <p className="text-sm font-semibold text-muted">Check the wording (fix anything misread), then pick the one to solve.</p></div></div>
      <div className="mt-5 space-y-3">
        {s.choices.map((c, i) => (
          <div key={i} className={`rounded-2xl border p-3 ${c.unclear ? 'border-sun-300 bg-sun-50' : 'border-slate-border bg-paper/60'}`}>
            {c.unclear && <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-sun-600"><AlertTriangle size={13} /> Part of this was hard to read. Please check it.</div>}
            <div className="flex gap-2">
              <input value={edits[i]} onChange={e => setEdits(x => x.map((v, j) => j === i ? e.target.value : v))} className="field math !py-2.5" aria-label={`Question ${i + 1}`} />
              <button disabled={busy} onClick={() => onChoose(i, edits[i] !== c.text ? edits[i] : undefined)} className="btn-primary !py-2.5 shrink-0">{busy ? <Loader2 size={16} className="animate-spin" /> : 'Solve'}</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Clarify({ s }: { s: SolverSession }) {
  const nav = useNavigate()
  const [q, setQ] = useState(s.question)
  const [busy, setBusy] = useState(false)
  return (
    <div className="card p-6">
      <div className="flex items-center gap-4"><Tiko mood="confused" size={90} />
        <div><h2 className="text-xl font-extrabold">TIKO needs a quick check</h2><p className="font-semibold text-secondary">{s.result?.clarification}</p></div></div>
      <div className="mt-4 flex gap-2"><input value={q} onChange={e => setQ(e.target.value)} className="field math" aria-label="Corrected question" />
        <button disabled={busy} onClick={async () => { setBusy(true); try { const n = await api.solverStart({ text: q }); nav(`/app/solver/${n.id}`) } finally { setBusy(false) } }} className="btn-primary shrink-0">{busy ? <Loader2 size={16} className="animate-spin" /> : 'Solve this'}</button></div>
    </div>
  )
}

function VerificationPanel({ v }: { v: Verification | null }) {
  if (!v) return null
  return (
    <div className={`rounded-3xl border p-5 ${v.status === 'verified' ? 'border-mint-200 bg-mint-50/70' : v.status === 'corrected' ? 'border-sun-200 bg-sun-50/80' : 'border-slate-border bg-paper/70'}`}>
      <div className="flex items-center gap-2 font-display font-bold">
        {v.status === 'verified' ? <ShieldCheck size={18} className="text-mint-600" /> : v.status === 'corrected' ? <AlertTriangle size={18} className="text-sun-600" /> : <ShieldCheck size={18} className="text-muted" />}
        {v.status === 'verified' ? 'Verified by SymPy' : v.status === 'corrected' ? 'SymPy corrected the answer' : 'Not machine-checked'}
      </div>
      {v.method && <div className="mt-1 text-sm font-semibold text-secondary">{v.method}{v.sympy_answers.length > 0 && <>: <MathText text={v.sympy_answers.join('; ')} className="text-ink" /></>}</div>}
      {v.note && <div className="mt-1 text-sm font-semibold text-secondary">{v.note}</div>}
      {v.checks.length > 0 && (
        <div className="mt-3 overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="text-left text-xs font-extrabold uppercase tracking-wide text-muted"><th className="pb-1.5 pr-3">Substitute</th><th className="pb-1.5 pr-3">Into</th><th className="pb-1.5 pr-3">Left</th><th className="pb-1.5 pr-3">Right</th><th /></tr></thead>
          <tbody>{v.checks.map((c, i) => (
            <tr key={i} className="border-t border-slate-border/60 font-semibold"><td className="py-1.5 pr-3"><MathText text={c.assignment} /></td><td className="py-1.5 pr-3"><MathText text={c.equation} /></td>
              <td className="py-1.5 pr-3 tabular"><MathText text={c.left} /></td><td className="py-1.5 pr-3 tabular"><MathText text={c.right} /></td>
              <td>{c.holds ? <CheckCircle2 size={16} className="text-mint-600" /> : <XCircle size={16} className="text-coral-500" />}</td></tr>))}</tbody>
        </table></div>
      )}
    </div>
  )
}

function FinalAnswer({ s }: { s: SolverSession }) {
  const v = s.verification
  const corrected = v?.status === 'corrected'
  return (
    <div className="surface-hero flex flex-wrap items-center gap-5 p-6">
      <Tiko mood="celebrating" size={86} />
      <div className="relative min-w-0 flex-1">
        <div className="text-xs font-extrabold uppercase tracking-[0.14em] text-white/70">{corrected ? 'Answer (checked by SymPy)' : 'Final answer'}</div>
        <div className="mt-1 font-display text-2xl sm:text-3xl font-extrabold">
          <MathText text={corrected && v ? v.sympy_answers.join(',  ') : (s.result?.answers.length ? s.result.answers.join(',  ') : s.result?.final_answer ?? '')} className="!font-extrabold" />
        </div>
        {!corrected && s.result?.final_answer && s.result.answers.length > 0 && <div className="mt-1 text-sm font-semibold text-white/80">{s.result.final_answer}</div>}
      </div>
    </div>
  )
}

function Steps({ s }: { s: SolverSession }) {
  const steps = s.result?.steps ?? []
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <ol className="relative space-y-3 pl-6 before:absolute before:left-[15px] before:top-4 before:bottom-4 before:w-0.5 before:bg-gradient-to-b before:from-violet-300 before:via-sky-300 before:to-mint-300">
        {steps.map((st, i) => (
          <motion.li key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 8) * 0.07 }} className="relative">
            <span className="absolute -left-6 top-5 grid h-8 w-8 -translate-x-[3px] place-items-center rounded-full bg-gradient-to-br from-violet-600 to-sky-500 text-xs font-extrabold text-white ring-4 ring-canvas">{i + 1}</span>
            <div className="card ml-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2"><div className="font-display font-bold">{st.title}</div>{st.rule && <span className="chip bg-violet-50 text-violet-700 border border-violet-100">{st.rule}</span>}</div>
              <div className="mt-3 overflow-x-auto rounded-2xl notebook-grid border border-violet-100 px-4 py-3 text-lg"><MathText text={st.work} /></div>
              <p className="mt-3 flex gap-2 text-[15px] font-semibold leading-relaxed text-secondary"><Lightbulb size={17} className="mt-0.5 shrink-0 text-[var(--highlight-text)]" />{st.why}</p>
            </div>
          </motion.li>
        ))}
      </ol>
      <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <FinalAnswer s={s} />
        <VerificationPanel v={s.verification} />
        <Link to="/app/universe" className="card-interactive flex items-center gap-3 p-4"><GitBranch size={20} className="text-violet-600" /><div><div className="font-bold">What if a step went differently?</div><div className="text-xs font-semibold text-muted">Explore mistake paths in Alternate Universe</div></div></Link>
      </div>
    </div>
  )
}

function Answer({ s, onSteps }: { s: SolverSession; onSteps: () => void }) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <FinalAnswer s={s} />
      <VerificationPanel v={s.verification} />
      <button onClick={onSteps} className="btn-soft"><ListOrdered size={16} /> Show me how</button>
    </div>
  )
}

function Guide({ s, setS, onSteps }: { s: SolverSession; setS: (s: SolverSession) => void; onSteps: () => void }) {
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const started = useRef(false)
  const send = async (text: string) => {
    setBusy(true); setErr(null)
    try { setS(await api.solverGuide(s.id, text)); setMsg('') } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  useEffect(() => {
    if (!started.current && s.guide.length === 0) { started.current = true; void send('') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [s.guide.length, busy])
  const last = [...s.guide].reverse().find(t => t.role === 'tiko')
  const done = !!last?.finished

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="card flex h-[min(68vh,40rem)] flex-col overflow-hidden">
        <div className="flex-1 space-y-3 overflow-y-auto scroll-thin p-5">
          {s.guide.map((t, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`flex gap-2.5 ${t.role === 'student' ? 'justify-end' : ''}`}>
              {t.role === 'tiko' && <div className="shrink-0"><Tiko mood={t.mood ?? 'explaining'} size={42} still /></div>}
              <div className={`max-w-[82%] rounded-3xl px-4 py-3 text-[15px] font-semibold leading-relaxed ${t.role === 'student' ? 'rounded-br-lg bg-gradient-to-br from-violet-600 to-sky-500 text-white' : 'rounded-bl-lg border border-slate-border/70 bg-paper text-secondary'}`}>
                <MathText text={t.text} className="!font-semibold" />
                {t.role === 'student' && t.verdict != null && (
                  <div className={`mt-1.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${t.verdict ? 'bg-mint-500' : 'bg-coral-500'}`}>{t.verdict ? <><CheckCircle2 size={12} /> SymPy: correct</> : <><XCircle size={12} /> SymPy: not yet</>}</div>
                )}
              </div>
            </motion.div>
          ))}
          {busy && <div className="flex items-center gap-2 text-sm font-bold text-muted"><Loader2 size={16} className="animate-spin" /> TIKO is thinking…</div>}
          <div ref={end} />
        </div>
        {err && <div className="mx-5 mb-2 rounded-xl bg-coral-50 px-3 py-2 text-sm font-bold text-coral-600">{err}</div>}
        {done ? (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-border p-4 tint-mint"><Sparkles size={18} className="text-mint-700" /><span className="flex-1 font-bold">You solved it yourself!</span><button onClick={onSteps} className="btn-soft !py-2 text-sm">Compare with full solution</button></div>
        ) : (
          <form onSubmit={e => { e.preventDefault(); if (msg.trim()) void send(msg) }} className="flex gap-2 border-t border-slate-border p-3">
            <input value={msg} onChange={e => setMsg(e.target.value)} maxLength={600} placeholder="Your next step, or your answer like x = 4" className="field math flex-1" aria-label="Your reply" />
            <button type="submit" disabled={busy || !msg.trim()} className="btn-primary !px-4" aria-label="Send"><Send size={18} /></button>
          </form>
        )}
      </div>
      <div className="space-y-3">
        <div className="rounded-3xl tint-mint p-5">
          <div className="kicker !text-mint-700"><Compass size={12} /> Guide me</div>
          <p className="mt-2 text-sm font-semibold text-secondary">TIKO gives one hint at a time and adapts to your replies. When you write a final answer like <b>x = 4</b>, SymPy checks it, not the AI.</p>
        </div>
        <button onClick={onSteps} className="btn-ghost w-full text-sm">I’m stuck, show the full solution</button>
      </div>
    </div>
  )
}
