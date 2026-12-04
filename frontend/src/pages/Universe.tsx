import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, CheckCircle2, FlaskConical, GitBranch, Loader2, Orbit, Play, Scale, Sparkles, XCircle } from 'lucide-react'
import { api, type Experiment, type Universe, type UniverseBranch } from '../lib/api'
import { MathText } from '../components/ui'
import Tiko from '../components/Tiko'

const VERDICT: Record<UniverseBranch['verdict'], { label: string; cls: string; ring: string }> = {
  valid: { label: 'Valid universe', cls: 'bg-mint-50 text-mint-700 border-mint-200', ring: 'from-mint-400 to-sky-500' },
  wrong: { label: 'Broken universe', cls: 'bg-coral-50 text-coral-600 border-coral-200', ring: 'from-coral-400 to-sun-400' },
  incomplete: { label: 'Lost a solution', cls: 'bg-sun-50 text-sun-600 border-sun-200', ring: 'from-sun-400 to-coral-400' },
}

/** SVG map: one root, a branch per universe. Clicking a node selects that universe. */
function BranchMap({ u, sel, onSel }: { u: Universe; sel: number; onSel: (i: number) => void }) {
  const n = u.branches.length
  const W = 640, H = 92, rowH = 64
  const h = Math.max(H, n * rowH + 24)
  const rootY = h / 2
  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="w-full" role="img" aria-label="Universe branches">
      <defs>
        <linearGradient id="ok" x1="0" x2="1"><stop offset="0" stopColor="var(--brand-primary)" /><stop offset="1" stopColor="var(--accent-success)" /></linearGradient>
        <linearGradient id="bad" x1="0" x2="1"><stop offset="0" stopColor="var(--brand-primary)" /><stop offset="1" stopColor="var(--accent-error)" /></linearGradient>
      </defs>
      <g>
        <circle cx={40} cy={rootY} r={18} fill="var(--brand-fill)" />
        <text x={40} y={rootY + 4} textAnchor="middle" fontSize="12" fontWeight="800" fill="#fff">=</text>
      </g>
      {u.branches.map((b, i) => {
        const y = 12 + i * rowH + rowH / 2
        const good = b.verdict === 'valid'
        const on = i === sel
        return (
          <g key={b.id} onClick={() => onSel(i)} className="cursor-pointer" role="button" tabIndex={0} aria-label={b.title}
            onKeyDown={e => { if (e.key === 'Enter') onSel(i) }}>
            <motion.path d={`M58 ${rootY} C 180 ${rootY}, 180 ${y}, 300 ${y}`} fill="none" stroke={`url(#${good ? 'ok' : 'bad'})`}
              strokeWidth={on ? 4 : 2.5} strokeDasharray={good ? undefined : '7 6'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: i * 0.08 }} />
            <rect x={300} y={y - 22} width={W - 310} height={44} rx={14}
              fill={on ? (good ? 'var(--color-mint-100)' : 'var(--color-coral-100)') : 'var(--surface-primary)'} stroke={on ? (good ? 'var(--accent-success)' : 'var(--accent-error)') : 'var(--border-subtle)'} strokeWidth={on ? 2 : 1} />
            <circle cx={322} cy={y} r={8} fill={good ? 'var(--accent-success)' : b.verdict === 'incomplete' ? 'var(--accent-warning)' : 'var(--accent-error)'} />
            <text x={340} y={y - 3} fontSize="13" fontWeight="800" fill="currentColor">{b.title}</text>
            <text x={340} y={y + 13} fontSize="11" fontWeight="600" fill="currentColor" opacity={0.55}>{b.answers.join(', ') || 'no solution'}</text>
          </g>
        )
      })}
    </svg>
  )
}

function BranchDetail({ b }: { b: UniverseBranch }) {
  const v = VERDICT[b.verdict]
  return (
    <motion.div key={b.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
      <div className={`h-1.5 bg-gradient-to-r ${v.ring}`} />
      <div className="p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`chip border ${v.cls}`}>{b.verdict === 'valid' ? <CheckCircle2 size={12} /> : b.verdict === 'wrong' ? <XCircle size={12} /> : <AlertTriangle size={12} />} {v.label}</span>
          {b.misconception && <span className="chip bg-violet-50 text-violet-700 border border-violet-100">{b.misconception}</span>}
        </div>
        <h2 className="mt-3 text-xl font-extrabold">{b.title}</h2>
        <p className="mt-1 text-sm font-semibold text-muted">Decision: {b.decision}</p>
        <ol className="mt-4 space-y-2">
          {b.steps.map((s, i) => (
            <motion.li key={i} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08 }}
              className={`flex items-center gap-3 rounded-2xl border px-4 py-2.5 ${i === 1 && b.kind === 'mistake' ? 'border-coral-200 bg-coral-50/60' : 'border-slate-border bg-paper/60'}`}>
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white text-[11px] font-extrabold text-secondary ring-1 ring-slate-border">{i + 1}</span>
              <MathText text={s} className="text-lg" />
            </motion.li>
          ))}
        </ol>
        {b.checks.length > 0 && (
          <div className="mt-4 rounded-2xl border border-slate-border p-4">
            <div className="flex items-center gap-2 text-sm font-extrabold"><Scale size={15} className="text-violet-600" /> Substitute back into the original (SymPy)</div>
            <div className="mt-2 space-y-1.5">
              {b.checks.map((c, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  <MathText text={c.value} /> <span className="text-muted">→</span> left <MathText text={c.left} />, right <MathText text={c.right} />
                  {c.holds ? <span className="chip bg-mint-50 text-mint-700">balances</span> : <span className="chip bg-coral-50 text-coral-600">does not balance</span>}
                </div>
              ))}
            </div>
            {b.missing.length > 0 && <div className="mt-2 text-sm font-bold text-sun-600">Missing solution: {b.missing.join(', ')}</div>}
          </div>
        )}
        <p className="mt-4 flex gap-2 rounded-2xl tint-violet p-4 text-[15px] font-semibold text-secondary"><Sparkles size={17} className="mt-0.5 shrink-0 text-violet-600" />{b.explanation}</p>
      </div>
    </motion.div>
  )
}

function Lab({ equation }: { equation: string }) {
  const [op, setOp] = useState('subtract')
  const [val, setVal] = useState('')
  const [where, setWhere] = useState<'both' | 'left'>('both')
  const [res, setRes] = useState<Experiment | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const needs = ['add', 'subtract', 'multiply', 'divide'].includes(op)
  const run = async () => {
    setErr(null)
    try { setRes(await api.experiment({ equation, operation: op, value: val, where })) } catch (e) { setErr((e as Error).message); setRes(null) }
  }
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 text-lg font-extrabold"><FlaskConical size={19} className="text-violet-600" /> Experiment lab</h2>
      <p className="text-sm font-semibold text-muted">Do something to <MathText text={equation} /> and see if the solutions survive.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select value={op} onChange={e => setOp(e.target.value)} className="field !w-auto !py-2.5" aria-label="Operation">
          {[['add', 'Add'], ['subtract', 'Subtract'], ['multiply', 'Multiply by'], ['divide', 'Divide by'], ['square', 'Square'], ['expand', 'Expand']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {needs && <input value={val} onChange={e => setVal(e.target.value)} placeholder="e.g. 6 or x" className="field math !w-32 !py-2.5" aria-label="Value" maxLength={20} />}
        <select value={where} onChange={e => setWhere(e.target.value as 'both' | 'left')} className="field !w-auto !py-2.5" aria-label="Where">
          <option value="both">on both sides</option><option value="left">on the left side only</option>
        </select>
        <button onClick={run} disabled={needs && !val.trim()} className="btn-primary !py-2.5"><Play size={16} /> Run</button>
      </div>
      {err && <div className="mt-3 rounded-2xl bg-coral-50 px-4 py-2.5 text-sm font-bold text-coral-600">{err}</div>}
      <AnimatePresence>{res && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
          className={`mt-4 rounded-3xl border p-5 ${res.equivalent ? 'border-mint-200 bg-mint-50/60' : 'border-coral-200 bg-coral-50/60'}`}>
          <div className="flex flex-wrap items-center gap-3 text-lg"><MathText text={res.before} /><span className="text-muted">⟶</span><MathText text={res.after} /></div>
          <div className="mt-2 text-sm font-semibold text-secondary">Solutions: {res.solutions_before.join(', ') || 'none'} ⟶ {res.solutions_after.join(', ') || 'none'}</div>
          <div className={`mt-2 font-bold ${res.equivalent ? 'text-mint-700' : 'text-coral-600'}`}>{res.equivalent ? 'Same universe: the solutions survived.' : 'A different universe!'} {res.why}</div>
          {res.gained.length > 0 && <div className="text-sm font-bold text-sun-600">Extra (false) solutions: {res.gained.join(', ')}</div>}
          {res.lost.length > 0 && <div className="text-sm font-bold text-sun-600">Lost: {res.lost.join(', ')}</div>}
        </motion.div>)}</AnimatePresence>
    </section>
  )
}

export default function UniversePage() {
  const [presets, setPresets] = useState<{ equation: string; label: string }[]>([])
  const [eq, setEq] = useState('2(x + 3) = 14')
  const [u, setU] = useState<Universe | null>(null)
  const [sel, setSel] = useState(0)
  const [busy, setBusy] = useState(true) // the first universe loads on mount
  const [err, setErr] = useState<string | null>(null)

  const explore = async (e = eq) => {
    setBusy(true); setErr(null)
    try { const r = await api.universe(e); setU(r); setSel(Math.min(1, r.branches.length - 1)) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  useEffect(() => {
    let alive = true
    api.universePresets().then(r => alive && setPresets(r.presets)).catch(() => {})
    api.universe('2(x + 3) = 14')
      .then(r => { if (alive) { setU(r); setSel(Math.min(1, r.branches.length - 1)) } })
      .catch(x => alive && setErr((x as Error).message))
      .finally(() => alive && setBusy(false))
    return () => { alive = false }
  }, [])

  return (
    <div className="space-y-6">
      <section className="surface-hero surface-space p-6 sm:p-9">
        <svg className="absolute inset-0 h-full w-full opacity-30" aria-hidden>{Array.from({ length: 40 }).map((_, i) => <circle key={i} cx={`${(i * 37) % 100}%`} cy={`${(i * 53) % 100}%`} r={(i % 3) + 0.6} fill="#fff" />)}</svg>
        <div className="relative grid items-center gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <span className="chip bg-white/10 text-white ring-1 ring-white/20"><Orbit size={13} /> Alternate Universe</span>
            <h1 className="mt-3 text-3xl sm:text-[2.5rem] font-extrabold leading-tight">One equation.<br />Every way it can go.</h1>
            <p className="mt-2 max-w-lg font-semibold text-white/75">See the correct path beside the classic mistakes, where each one splits off, and why its answer fails. Every branch is solved and checked by SymPy, no AI involved.</p>
          </div>
          <div className="hidden justify-center lg:flex"><Tiko mood="thinking" size={170} orbit /></div>
        </div>
        <form onSubmit={e => { e.preventDefault(); void explore() }} className="relative mt-6 flex flex-wrap gap-2">
          <input value={eq} onChange={e => setEq(e.target.value)} maxLength={80} className="field math !w-full sm:!w-96 !text-lg !font-bold" aria-label="Equation" />
          <button className="btn-white" disabled={busy || eq.trim().length < 3}>{busy ? <Loader2 size={17} className="animate-spin" /> : <GitBranch size={17} />} Split the universe</button>
        </form>
        <div className="relative mt-3 flex flex-wrap gap-2">
          {presets.map(p => <button key={p.equation} onClick={() => { setEq(p.equation); void explore(p.equation) }} className="chip bg-white/10 text-white/85 ring-1 ring-white/15 hover:bg-white/20 cursor-pointer">{p.label}: <MathText text={p.equation} /></button>)}
        </div>
      </section>
      {err && <div className="rounded-2xl border border-coral-100 bg-coral-50 px-4 py-3 text-sm font-bold text-coral-600">{err}</div>}
      {u && (
        <>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <section className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-extrabold"><MathText text={u.equation} className="!font-extrabold" /></h2>
                <span className="chip bg-mint-50 text-mint-700 border border-mint-100"><CheckCircle2 size={12} /> True answer: {u.solutions.join(', ')}</span>
              </div>
              <div className="mt-3 overflow-x-auto text-ink scroll-thin"><div className="min-w-[540px]"><BranchMap u={u} sel={sel} onSel={setSel} /></div></div>
              <p className="mt-2 text-xs font-semibold text-muted">Tap a universe. Solid line = every step keeps the solutions; dashed = a mistake changed them.</p>
            </section>
            <AnimatePresence mode="wait">{u.branches[sel] && <BranchDetail b={u.branches[sel]} />}</AnimatePresence>
          </div>
          <Lab equation={u.equation} />
        </>
      )}
    </div>
  )
}
