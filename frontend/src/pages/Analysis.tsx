import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Check, Loader2, RefreshCw, Sparkles, X } from 'lucide-react'
import Tiko, { type TikoMood } from '../components/Tiko'
import { StatePanel } from '../components/ui'
import { api, type Job, type JobStage } from '../lib/api'
import { useApp, useArea } from '../lib/app'

// Each stage stays on screen at least this long so a fast stage is still readable.
// Stage states themselves come from the backend job — nothing here is simulated.
const MIN_STAGE_MS = 550
const MAX_POLL_MS = 150_000

const MOOD: Record<string, TikoMood> = { read: 'analysing', understand: 'thinking', check: 'analysing', find: 'analysing', hints: 'explaining' }
const MICRO = [
  'TIKO is carefully reading every handwritten line…',
  'Checking each mathematical step against the previous line with SymPy…',
  'Preparing your Red Pen highlights and personalised hints…',
]

export default function Analysis() {
  const { jobId } = useParams()
  return <AnalysisView key={jobId} jobId={jobId!} />
}

function AnalysisView({ jobId }: { jobId: string }) {
  const nav = useNavigate()
  const { bump } = useApp()
  const { base, evaluator } = useArea()
  const [job, setJob] = useState<Job | null>(null)
  const [shown, setShown] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const lastReveal = useRef<number | null>(null) // when the last stage appeared; set on first use
  const startedAt = useRef<number>(0)

  useEffect(() => {
    startedAt.current = Date.now()
    if (job?.state === 'done' || job?.state === 'failed' || error) return
    const iv = window.setInterval(() => setElapsedSec(Math.floor((Date.now() - startedAt.current) / 1000)), 1000)
    return () => clearInterval(iv)
  }, [job?.state, error])

  useEffect(() => {
    let alive = true
    let t: number
    startedAt.current ||= Date.now()
    const tick = async () => {
      try {
        const j = await api.job(jobId)
        if (!alive) return
        setJob(j)
        if (j.state === 'running') {
          if (Date.now() - startedAt.current > MAX_POLL_MS) {
            setError('Handwriting analysis timed out while waiting for the server. Your photo is safe — please try again.')
            return
          }
          t = window.setTimeout(tick, 500)
        }
      } catch (e) {
        if (alive) setError((e as Error).message)
      }
    }
    tick()
    return () => { alive = false; clearTimeout(t) }
  }, [jobId])

  useEffect(() => {
    if (!job) return
    const doneCount = job.stages.filter(s => s.state === 'done' || s.state === 'skipped').length
    if (shown >= doneCount) return
    lastReveal.current ??= Date.now()
    const wait = Math.max(0, MIN_STAGE_MS - (Date.now() - lastReveal.current))
    const t = window.setTimeout(() => { lastReveal.current = Date.now(); setShown(s => s + 1) }, wait)
    return () => clearTimeout(t)
  }, [job, shown])

  useEffect(() => {
    if (job?.state === 'done' && shown >= job.stages.length && job.session_id) {
      bump()
      const t = window.setTimeout(() => nav(`${base}/session/${job.session_id}`, { replace: true }), 500)
      return () => clearTimeout(t)
    }
  }, [job, shown, nav, bump, base])

  if (error) {
    return (
      <StatePanel mood="confused" title="TIKO lost the case file" action={<Link to={evaluator ? base : `${base}/upload`} className="btn-primary">Try again</Link>}>
        {error}
      </StatePanel>
    )
  }

  const retrySaved = async () => {
    if (!job || retrying) return
    setRetrying(true)
    try {
      const next = await api.retryJob(job.job_id)
      nav(`${base}/analyse/${next.job_id}`, { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setRetrying(false)
    }
  }

  const stages: JobStage[] = job?.stages ?? []
  const failed = job?.state === 'failed'
  const activeIdx = Math.min(shown, Math.max(0, stages.length - 1))
  const active = stages[activeIdx]
  // Real stage-based progress: reflects both completed stages and active in-stage progress (never frozen at 0% while reading).
  const activePartial = active && active.state === 'running'
    ? (active.detail?.toLowerCase().includes('fallback') ? 0.65
      : active.detail?.toLowerCase().includes('reading') || active.detail?.toLowerCase().includes('sending') ? 0.45
        : 0.25)
    : 0
  const pct = stages.length
    ? Math.min(100, Math.round(((shown + (job?.state === 'running' ? activePartial : 0)) / stages.length) * 100))
    : 0

  if (failed && shown >= stages.filter(s => s.state === 'done').length) {
    return (
      <StatePanel
        mood="confused"
        title="Handwriting analysis didn’t finish"
        action={
          <>
            {job?.retryable && !evaluator && (
              <button type="button" disabled={retrying} onClick={retrySaved} className="btn-primary">
                <RefreshCw size={16} className={retrying ? 'animate-spin' : ''} /> {retrying ? 'Retrying…' : 'Retry with saved photo'}
              </button>
            )}
            <Link to={evaluator ? base : `${base}/upload`} className={job?.retryable && !evaluator ? 'btn-soft' : 'btn-primary'}>
              {job?.retryable && !evaluator ? 'Choose another photo' : 'Try again'}
            </Link>
            <Link to={base} className="btn-ghost">Back</Link>
          </>
        }
      >
        {job?.error}
      </StatePanel>
    )
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="card overflow-hidden">
        <div className="surface-hero !rounded-none px-6 pb-8 pt-9 text-center">
          <span className="chip bg-white/10 text-sun-300 border border-white/15">
            <Sparkles size={13} /> SymPy Verification Pipeline
          </span>
          <div className="mt-3 flex justify-center">
            <Tiko mood={MOOD[active?.key ?? 'read'] ?? 'analysing'} size={175} />
          </div>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold">
            {active ? active.label : 'Opening your notebook'}…
          </h1>
          <p className="mt-1.5 text-sm sm:text-base font-semibold text-white/80">
            {active?.detail || MICRO[Math.min(MICRO.length - 1, Math.floor(shown / 2))]}
          </p>

          <div className="mx-auto mt-6 max-w-md">
            <div className="h-3 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <motion.div
                className="h-full rounded-full bg-gradient-to-r from-sun-400 via-sky-400 to-mint-500"
                animate={{ width: `${Math.max(8, pct)}%` }}
                transition={{ duration: 0.4 }}
              />
            </div>
            <div className="mt-2 text-xs font-extrabold tracking-wider text-white/75 tabular">
              {pct}% COMPLETE{elapsedSec > 0 ? ` · ${elapsedSec}s` : ''}
            </div>
          </div>
        </div>

        <ol className="space-y-2.5 p-6 sm:p-8">
          {stages.map((s, i) => {
            const isDone = i < shown && s.state !== 'skipped'
            const isActive = i === shown && !failed
            const isFailed = s.state === 'failed'
            return (
              <motion.li
                key={s.key}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                className={`flex items-center gap-3.5 rounded-2xl border px-4 py-3.5 transition ${
                  isActive
                    ? 'border-violet-200 bg-violet-50/70'
                    : isDone
                      ? 'border-mint-100 bg-mint-50/40'
                      : 'border-slate-border/70 bg-white'
                }`}
              >
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-extrabold ${
                    isDone
                      ? 'bg-mint-500 text-white'
                      : isFailed
                        ? 'bg-coral-500 text-white'
                        : isActive
                          ? 'bg-violet-600 text-white'
                          : 'bg-paper border border-slate-border text-muted'
                  }`}
                >
                  {isDone ? <Check size={16} strokeWidth={3} /> : isFailed ? <X size={16} /> : isActive ? <Loader2 size={16} className="animate-spin" /> : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className={`font-bold ${isDone || isActive || isFailed ? 'text-ink' : 'text-muted'}`}>{s.label}</div>
                  {(isDone || isActive || isFailed) && s.detail && <div className="text-xs font-semibold text-secondary mt-0.5">{s.detail}</div>}
                </div>
                {isDone && <span className="chip bg-mint-50 text-mint-600">Done</span>}
                {isActive && <span className="chip bg-violet-100 text-violet-700">Running</span>}
              </motion.li>
            )
          })}
        </ol>
      </div>
    </div>
  )
}
