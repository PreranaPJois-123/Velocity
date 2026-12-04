import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Activity, AlertTriangle, Clock, Gauge, RefreshCw, ShieldAlert } from 'lucide-react'
import { api, type UsageGroup, type UsageReport } from '../lib/api'
import { useAuth } from '../lib/auth'
import { StatePanel } from '../components/ui'

const n = (v: number) => v.toLocaleString()
const mb = (b: number) => b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`
const when = (ts: number) => new Date(ts * 1000).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const ALERT = {
  ok: ['Within budget', 'bg-mint-50 text-mint-700 border-mint-200', 'var(--accent-success)'],
  warning: ['Over 80% of weekly cap', 'bg-sun-50 text-sun-600 border-sun-200', 'var(--accent-warning)'],
  critical: ['Over 95% of weekly cap', 'bg-coral-50 text-coral-600 border-coral-200', 'var(--accent-error)'],
  blocked: ['Cap reached: AI calls blocked', 'bg-coral-100 text-coral-700 border-coral-300', 'var(--color-coral-600)'],
} as const

function Table({ title, rows, k }: { title: string; rows: UsageGroup[]; k: 'model' | 'feature' }) {
  return (
    <section className="card p-5">
      <h2 className="font-extrabold">{title}</h2>
      {rows.length === 0 ? <p className="mt-2 text-sm font-semibold text-muted">No AI requests this week.</p> : (
        <div className="mt-3 overflow-x-auto"><table className="w-full text-sm tabular">
          <thead><tr className="text-left text-xs font-extrabold uppercase tracking-wide text-muted"><th className="pb-2">{k}</th><th className="pb-2 text-right">Requests</th><th className="pb-2 text-right">Input</th><th className="pb-2 text-right">Output</th><th className="pb-2 text-right">Charged</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r[k]} className="border-t border-slate-border/60 font-semibold"><td className="py-2 font-mono text-[13px]">{r[k]}</td><td className="py-2 text-right">{n(r.requests)}</td><td className="py-2 text-right">{n(r.input)}</td><td className="py-2 text-right">{n(r.output)}</td><td className="py-2 text-right font-bold">{n(r.tokens)}</td></tr>)}</tbody>
        </table></div>
      )}
    </section>
  )
}

export default function AdminUsage() {
  const { user } = useAuth()
  const [r, setR] = useState<UsageReport | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const load = () => api.adminUsage().then(x => { setR(x); setErr(null) }).catch(e => setErr(e.message))
  useEffect(() => { if (user?.is_admin) { void load(); const t = window.setInterval(load, 30000); return () => window.clearInterval(t) } }, [user?.is_admin])
  if (!user?.is_admin) return <Navigate to="/app" replace />
  if (err) return <StatePanel mood="confused" title="Couldn’t load AI usage">{err}</StatePanel>
  if (!r) return <div className="h-80 rounded-[2rem] shimmer" />
  const [label, chip, color] = ALERT[r.alert]
  const pct = Math.min(100, r.weekly_percent)

  return (
    <div className="space-y-6">
      <section className="surface-hero surface-space p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="chip bg-white/10 text-white ring-1 ring-white/20"><Activity size={13} /> Admin · AI token usage</span>
            <h1 className="mt-3 text-3xl font-extrabold">Gemini token budget</h1>
            <p className="mt-1 text-sm font-semibold text-white/60">Visible to admins only. Students never see these numbers. Database: {r.database}.</p>
          </div>
          <button onClick={load} className="btn-white !py-2.5 text-sm"><RefreshCw size={15} /> Refresh</button>
        </div>
        {r.ai_state !== 'ok' && (
          <div className="mt-6 rounded-2xl bg-coral-500/20 p-4 font-semibold ring-1 ring-coral-400/40"><ShieldAlert size={18} className="mr-2 inline" />
            {r.ai_state === 'no_key' && 'AI is off: GEMINI_API_KEY is not set in backend/.env.'}
            {r.ai_state === 'revoked_key' && 'AI is off: the configured Gemini key is on the revoked (leaked) list. Put a NEW key in backend/.env and restart.'}
            {r.ai_state === 'no_budget' && 'AI is off: WEEKLY_TOKEN_BUDGET is not set. Choose your own weekly safety budget (tokens) in backend/.env and restart.'}
            {' '}Non-AI features keep working.
          </div>
        )}
        {r.configured && (
          <div className="mt-6 grid items-center gap-6 md:grid-cols-[auto_1fr]">
            <div className="relative h-36 w-36">
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90"><circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="10" />
                <circle cx="50" cy="50" r="42" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={`${pct * 2.639} 263.9`} /></svg>
              <div className="absolute inset-0 grid place-items-center text-center"><div><div className="font-display text-2xl font-extrabold tabular">{r.weekly_percent}%</div><div className="text-[10px] font-bold text-white/60">of weekly cap</div></div></div>
            </div>
            <div className="space-y-2">
              <span className={`chip border ${chip}`}>{r.alert !== 'ok' && <AlertTriangle size={12} />} {label}</span>
              <div className="grid gap-3 sm:grid-cols-3">
                {[['Weekly cap', `${n(r.weekly_cap)}`, `${Math.round(r.cap_fraction * 100)}% of your ${n(r.weekly_budget)} safety budget`], ['Used this week', n(r.weekly_used), `${n(r.weekly_remaining)} remaining`], ['Today', n(r.daily_used), r.daily_limit ? `of ${n(r.daily_limit)} daily limit` : 'no daily limit set']].map(([a, b, c]) => (
                  <div key={a} className="rounded-2xl bg-white/5 p-3.5 ring-1 ring-white/10"><div className="text-xs font-bold text-white/55">{a}</div><div className="font-display text-xl font-extrabold tabular">{b}</div><div className="text-xs font-semibold text-white/50">{c}</div></div>
                ))}
              </div>
              <div className="flex flex-wrap gap-4 text-xs font-semibold text-white/60"><span><Clock size={12} className="mr-1 inline" />Week resets {when(r.week_resets)} your time (Monday 00:00 UTC)</span><span>Day resets {when(r.day_resets)} (00:00 UTC)</span></div>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[['Input tokens', n(r.input_tokens)], ['Output tokens', n(r.output_tokens)], ['Actual (from provider)', n(r.actual_tokens)], ['Estimated (no metadata)', n(r.estimated_tokens)]].map(([a, b]) => (
          <div key={a} className="card p-4"><div className="text-xs font-bold text-muted">{a}</div><div className="font-display text-2xl font-extrabold tabular">{b}</div></div>
        ))}
      </div>
      <section className="card flex flex-wrap gap-3 p-5">
        <Gauge size={18} className="text-violet-600" />
        {(['done', 'failed', 'cached', 'reserved'] as const).map(k => <span key={k} className="chip bg-paper text-secondary border border-slate-border">{k}: {n(r.requests[k] ?? 0)}</span>)}
        <span className="text-xs font-semibold text-muted">“Estimated” rows are charged at their reservation because the provider returned no usage metadata. Cached answers cost 0 tokens.</span>
      </section>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2"><Table title="By model (all models share one cap)" rows={r.by_model} k="model" /><Table title="By feature (all features share one cap)" rows={r.by_feature} k="feature" /></div>
      <section className="card p-5">
        <h2 className="font-extrabold">Database storage</h2>
        <p className="mt-1 text-sm font-semibold text-muted">{r.storage.engine}{r.storage.provider ? ` (${r.storage.provider}${r.storage.pooled_endpoint ? ', pooled endpoint' : ''})` : ''}. Compute usage is shown in the Neon console, not here.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[['Database size', mb(r.storage.database_bytes)], ['Uploaded files', `${r.storage.files.count} · ${mb(r.storage.files.bytes)}`], ['Files share of database', r.storage.files_share != null ? `${r.storage.files_share}%` : 'on local disk']].map(([a, b]) => (
            <div key={a} className="rounded-2xl bg-paper p-3.5"><div className="text-xs font-bold text-muted">{a}</div><div className="font-display text-xl font-extrabold tabular">{b}</div></div>))}
        </div>
        {r.storage.warning && <div className="mt-3 rounded-2xl bg-coral-50 px-4 py-2.5 text-sm font-bold text-coral-600">Database is above your DB_STORAGE_WARN_MB ({r.storage.warn_mb} MB). Plan the move of uploaded files to object storage.</div>}
        <div className="mt-3 flex flex-wrap gap-2">{r.storage.tables.filter(t => t.rows).map(t => <span key={t.table} className="chip bg-paper text-secondary border border-slate-border">{t.table}: {n(t.rows)} rows{t.bytes != null ? ` · ${mb(t.bytes)}` : ''}</span>)}</div>
      </section>
      <section className="card p-5">
        <h2 className="font-extrabold">Google’s own limits</h2>
        <p className="mt-1 text-sm font-semibold text-muted">{r.budget_note} An API key can’t read your project’s quotas, so the only real numbers are the ones Google reports when a limit is hit. Check AI Studio → Usage / Rate limits for the full list.</p>
        {r.provider_limits.length === 0 ? <p className="mt-3 text-sm font-semibold text-muted">Google hasn’t reported hitting any limit yet.</p> : (
          <div className="mt-3 overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="text-left text-xs font-extrabold uppercase tracking-wide text-muted"><th className="pb-2">Model</th><th className="pb-2">Quota (as Google reported it)</th><th className="pb-2 text-right">Limit</th><th className="pb-2">Status</th></tr></thead>
            <tbody>{r.provider_limits.map(l => (
              <tr key={l.model + l.quota_id} className="border-t border-slate-border/60 font-semibold">
                <td className="py-2 font-mono text-[13px]">{l.model}</td><td className="py-2 font-mono text-[12px]">{l.quota_id}</td>
                <td className="py-2 text-right tabular">{l.quota_value ?? '?'}</td>
                <td className="py-2">{l.cooling && l.retry_until ? <span className="chip bg-coral-50 text-coral-600">skipped until {when(l.retry_until)}</span> : <span className="chip bg-mint-50 text-mint-700">available</span>}</td>
              </tr>))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  )
}
