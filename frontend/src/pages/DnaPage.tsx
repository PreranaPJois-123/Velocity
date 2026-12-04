import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, Dna, Repeat, Search, Sparkles, TrendingUp } from 'lucide-react'
import { api, type Dna as DnaT, type StrandState } from '../lib/api'
import { StatePanel } from '../components/ui'
import Tiko from '../components/Tiko'

const STATE: Record<StrandState, { label: string; color: string; chip: string }> = {
  not_seen: { label: 'No data yet', color: 'var(--border-strong)', chip: 'bg-paper text-muted border-slate-border' },
  needs_practice: { label: 'Needs practice', color: 'var(--accent-error)', chip: 'bg-coral-50 text-coral-600 border-coral-200' },
  improving: { label: 'Improving', color: 'var(--accent-highlight)', chip: 'bg-sun-50 text-sun-600 border-sun-200' },
  mastered: { label: 'Mastered', color: 'var(--accent-success)', chip: 'bg-mint-50 text-mint-700 border-mint-200' },
}

/** A double helix: one rung per strand. Rung length = how often it occurs; colour = current state. */
function Helix({ d, sel, onSel }: { d: DnaT; sel: string | null; onSel: (id: string) => void }) {
  const W = 760, H = 260, n = d.strands.length
  const max = Math.max(1, ...d.strands.map(s => s.occurrences))
  const xs = d.strands.map((_, i) => 60 + i * ((W - 120) / Math.max(1, n - 1)))
  const curve = (phase: number) => Array.from({ length: 81 }, (_, k) => {
    const x = 30 + (k / 80) * (W - 60)
    return `${k ? 'L' : 'M'}${x.toFixed(1)} ${(H / 2 + Math.sin((x / (W - 60)) * Math.PI * 3 + phase) * 70).toFixed(1)}`
  }).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Misconception DNA helix">
      <path d={curve(0)} fill="none" stroke="var(--brand-primary)" strokeWidth={3} opacity={0.75} />
      <path d={curve(Math.PI)} fill="none" stroke="var(--interactive)" strokeWidth={3} opacity={0.75} />
      {d.strands.map((s, i) => {
        const x = xs[i]
        const yA = H / 2 + Math.sin((x / (W - 60)) * Math.PI * 3) * 70
        const yB = H / 2 + Math.sin((x / (W - 60)) * Math.PI * 3 + Math.PI) * 70
        const st = STATE[s.state]
        const frac = s.occurrences / max
        const mid = (yA + yB) / 2, half = Math.abs(yB - yA) / 2 * Math.max(0.18, frac)
        return (
          <g key={s.id} onClick={() => onSel(s.id)} className="cursor-pointer" role="button" tabIndex={0} aria-label={`${s.name}: ${st.label}`}
            onKeyDown={e => { if (e.key === 'Enter') onSel(s.id) }}>
            <line x1={x} x2={x} y1={yA} y2={yB} stroke="currentColor" strokeOpacity={0.12} strokeWidth={2} />
            <motion.line x1={x} x2={x} y1={mid - half} y2={mid + half} stroke={st.color} strokeLinecap="round"
              strokeWidth={sel === s.id ? 14 : 10} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: i * 0.08 }} />
            <circle cx={x} cy={yA} r={6} fill="var(--brand-primary)" /><circle cx={x} cy={yB} r={6} fill="var(--interactive)" />
            <text x={x} y={H - 6} textAnchor="middle" fontSize="11" fontWeight="800" fill="currentColor" opacity={sel === s.id ? 1 : 0.55}>{s.name.split(' ')[0]}</text>
          </g>
        )
      })}
    </svg>
  )
}

export default function DnaPage() {
  const [d, setD] = useState<DnaT | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  useEffect(() => { api.dna().then(r => { setD(r); setSel([...r.strands].sort((a, b) => b.occurrences - a.occurrences)[0]?.id ?? null) }).catch(e => setErr(e.message)) }, [])
  if (err) return <StatePanel mood="confused" title="TIKO couldn’t load your DNA">{err}</StatePanel>
  if (!d) return <div className="space-y-4"><div className="h-56 rounded-[2rem] shimmer" /><div className="h-72 rounded-[1.6rem] shimmer" /></div>
  const strand = d.strands.find(s => s.id === sel)
  const maxW = Math.max(1, ...d.weeks.map(w => w.found))

  return (
    <div className="space-y-6">
      <section className="page-title relative overflow-hidden rounded-[2rem] border border-subtle p-6 sm:p-9">
        <div className="relative flex flex-wrap items-center gap-6">
          <div className="min-w-0 flex-1">
            <span className="kicker"><Dna size={13} /> Misconception DNA</span>
            <h1 className="mt-3 text-3xl sm:text-[2.4rem] font-extrabold leading-tight text-ink">Your learning fingerprint</h1>
            <p className="mt-2 max-w-xl font-semibold text-secondary">Built only from mistakes Velocity actually found in your work. It describes your thinking <i>right now</i>, and it changes as you fix things.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            {[[d.sessions, 'notebooks'], [d.mistakes, 'mistakes found'], [d.strands.reduce((a, s) => a + s.corrected, 0), 'self-corrected']].map(([v, l]) => (
              <div key={l as string} className="rounded-3xl border border-subtle bg-surface px-5 py-4 text-center"><div className="font-display text-3xl font-extrabold text-ink tabular">{v}</div><div className="text-xs font-bold text-muted">{l}</div></div>
            ))}
          </div>
        </div>
      </section>

      {d.mistakes === 0 ? (
        <StatePanel mood="encouraging" title="Your DNA is still blank" action={<Link to="/app/upload" className="btn-primary"><Search size={17} /> Open a Crime Scene</Link>}>
          Velocity hasn’t found any mistakes in your work yet, so there’s nothing to map. Investigate a notebook and your fingerprint will start to form. No guesses, no made-up data.
        </StatePanel>
      ) : (
        <>
          <section className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold">Seven strands of algebra thinking</h2>
              <div className="flex flex-wrap gap-2">{(Object.keys(STATE) as StrandState[]).map(k => <span key={k} className="flex items-center gap-1.5 text-xs font-bold text-secondary"><span className="h-2.5 w-2.5 rounded-full" style={{ background: STATE[k].color }} />{STATE[k].label}</span>)}</div>
            </div>
            <div className="mt-3 overflow-x-auto text-ink"><div className="min-w-[560px]"><Helix d={d} sel={sel} onSel={setSel} /></div></div>
            <p className="text-xs font-semibold text-muted">Rung length shows how often that kind of mistake appeared; colour shows where you are now. Tap a rung.</p>
          </section>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            {strand && (
              <motion.section key={strand.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="card p-6">
                <div className="flex flex-wrap items-center gap-2"><h2 className="text-xl font-extrabold">{strand.name}</h2><span className={`chip border ${STATE[strand.state].chip}`}>{STATE[strand.state].label}</span></div>
                <p className="mt-1 text-sm font-semibold text-muted">{strand.occurrences ? `${strand.occurrences} time${strand.occurrences === 1 ? '' : 's'} · fixed ${strand.corrected}${strand.fix_rate != null ? ` (${strand.fix_rate}%)` : ''}` : 'No mistakes of this kind found yet.'}</p>
                <div className="mt-4 space-y-3">
                  {strand.misconceptions.map(m => (
                    <div key={m.id} className="rounded-2xl border border-slate-border p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2"><div className="font-bold">{m.name}</div><span className={`chip border ${STATE[m.state].chip}`}>{STATE[m.state].label}</span></div>
                      <div className="text-xs font-semibold text-muted">{m.concept} · first seen {new Date(m.first_seen * 1000).toLocaleDateString([], { day: 'numeric', month: 'short' })}</div>
                      <div className="mt-2 flex items-center gap-1.5" aria-label="Recent attempts">
                        {m.recent.map((r, i) => <span key={i} title={r ? 'corrected' : 'not corrected'} className={`h-3 w-6 rounded-full ${r ? 'bg-mint-400' : 'bg-coral-300'}`} />)}
                        <span className="ml-1 text-[11px] font-bold text-muted">recent →</span>
                      </div>
                      {m.practice && <Link to={`/app/practice/${m.practice.chapter}?topic=${m.practice.topic}`} className="mt-2 inline-flex items-center gap-1 text-sm font-bold text-violet-700 hover:underline">Practise this <ArrowRight size={14} /></Link>}
                    </div>
                  ))}
                </div>
              </motion.section>
            )}
            <div className="space-y-5">
              <section className="card p-6">
                <h2 className="flex items-center gap-2 font-extrabold"><TrendingUp size={18} className="text-mint-600" /> Last 8 weeks</h2>
                <div className="mt-4 flex h-32 items-end gap-2">
                  {d.weeks.map(w => (
                    <div key={w.week} className="flex flex-1 flex-col items-center gap-1" title={`Week of ${w.week}: ${w.found} found, ${w.corrected} corrected`}>
                      <div className="relative flex w-full flex-1 items-end">
                        <div className="w-full rounded-t-lg bg-coral-200" style={{ height: `${(w.found / maxW) * 100}%` }}>
                          <div className="w-full rounded-t-lg bg-mint-400" style={{ height: w.found ? `${(w.corrected / w.found) * 100}%` : 0, marginTop: 'auto' }} />
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-muted">{new Date(w.week).toLocaleDateString([], { day: 'numeric', month: 'short' })}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 flex gap-3 text-xs font-bold text-muted"><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-coral-200" /> found</span><span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-mint-400" /> corrected</span></div>
              </section>
              {d.recurring.length > 0 && (
                <section className="card p-6">
                  <h2 className="flex items-center gap-2 font-extrabold"><Repeat size={18} className="text-[var(--error-text)]" /> Recurring patterns</h2>
                  <ul className="mt-3 space-y-2">{d.recurring.map(r => <li key={r.id} className="flex items-center justify-between rounded-2xl bg-paper px-4 py-2.5 text-sm font-bold"><span>{r.name}</span><span className="chip bg-coral-50 text-coral-600">×{r.seen}</span></li>)}</ul>
                </section>
              )}
              <section className="rounded-[1.6rem] tint-violet p-6">
                <div className="flex items-start gap-3"><Tiko mood="explaining" size={64} />
                  <div><div className="kicker !text-violet-600"><Sparkles size={12} /> TIKO’s read</div>
                    <ul className="mt-2 space-y-1.5 text-sm font-semibold text-secondary">{d.insights.map(i => <li key={i}>{i}</li>)}</ul>
                    {d.recommended && <Link to={d.recommended.practice ? `/app/practice/${d.recommended.practice.chapter}?topic=${d.recommended.practice.topic}` : '/app/practice'} className="btn-primary mt-3 !py-2.5 text-sm">Next: {d.recommended.name} <ArrowRight size={15} /></Link>}
                  </div></div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
