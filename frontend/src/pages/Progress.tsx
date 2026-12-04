import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Brain, CheckCircle2, Flame, NotebookPen, Search, Sprout, Upload } from 'lucide-react'
import { api, type Analytics } from '../lib/api'
import { useApp } from '../lib/app'
import { useAuth } from '../lib/auth'
import { EmptyState, StatusChip } from './Dashboard'
import { MathText, PageTitle, Progress as Bar, StatCard, StatePanel, TikoSays } from '../components/ui'
import WeeklyChart from '../components/WeeklyChart'

const LABEL_STYLE = {
  Mastered: 'bg-mint-50 text-mint-600 border border-mint-100',
  Improving: 'bg-sky-50 text-sky-600 border border-sky-100',
  'Needs practice': 'bg-sun-50 text-secondary border border-sun-300/70',
}

export default function ProgressPage() {
  const { refreshKey } = useApp()
  const { user } = useAuth()
  const [a, setA] = useState<Analytics | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { api.progress().then(setA).catch(e => setErr(e.message)) }, [refreshKey])

  if (err) return <StatePanel mood="confused" title="Progress unavailable">{err}</StatePanel>
  if (!a) return <div className="h-64 rounded-3xl shimmer" />

  const rate = a.mistakes_found ? Math.round((a.mistakes_corrected / a.mistakes_found) * 100) : 0
  const message = a.questions_attempted === 0
    ? 'Your learning journey starts with one notebook or chapter question. I’ll track every real win right here!'
    : rate >= 80
      ? `You’ve corrected ${rate}% of the mistakes you found — by yourself! That’s real conceptual progress.`
      : a.mistakes_corrected > 0
        ? 'Every mistake you fix makes the next question sharper and faster. Keep going!'
        : 'Spotting your first mistake is the hardest part. Let’s fix one together next.'

  return (
    <div className="space-y-6">
      <PageTitle
        kicker="Your growth" mood="celebrating" icon={<Brain size={26} />}
        title="Learning progress"
        sub={user ? `${user.full_name} · real mastery metrics from your own solved sessions` : undefined}
      />

      <div className="card tint-violet p-5 sm:p-6">
        <TikoSays mood={a.mistakes_corrected > 0 ? 'celebrating' : 'encouraging'} size={115}>
          <span className="text-base sm:text-lg text-ink">{message}</span>
        </TikoSays>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Questions attempted" value={a.questions_attempted} icon={<NotebookPen size={22} />} tint="bg-violet-50 text-violet-700" />
        <StatCard label="Mistakes identified" value={a.mistakes_found} icon={<Search size={22} />} tint="bg-coral-50 text-coral-600" />
        <StatCard label="Mistakes corrected" value={a.mistakes_corrected} sub={a.mistakes_found ? `${rate}% fixed by you` : undefined} icon={<CheckCircle2 size={22} />} tint="bg-mint-50 text-mint-600" />
        <StatCard label="Concepts mastered" value={a.concepts_mastered} icon={<Brain size={22} />} tint="bg-sky-50 text-sky-600" />
        <StatCard label="Areas in progress" value={a.concepts_practising} icon={<Sprout size={22} />} tint="icon-tile tone-gold" />
        <StatCard label="Chapters practised" value={`${a.chapters_practised} of 14`} icon={<BookOpen size={22} />} tint="icon-tile tone-brand" />
        <StatCard label="Active-day streak" value={`${a.streak} day${a.streak === 1 ? '' : 's'}`} icon={<Flame size={22} />} tint="icon-tile tone-coral" />
      </div>

      {a.questions_attempted === 0 ? (
        <div className="card p-6">
          <EmptyState
            mood="thinking"
            title="No learning data yet"
            action={
              <>
                <Link to="/app/practice" className="btn-primary !py-2.5 text-sm"><BookOpen size={16} /> Choose a chapter</Link>
                <Link to="/app/upload" className="btn-soft !py-2.5 text-sm"><Upload size={16} /> Analyse a notebook</Link>
              </>
            }
          >
            Your weekly activity chart, chapter progress, areas needing improvement, and activity log are built strictly from your real attempts.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="card p-6">
              <h2 className="text-lg font-bold text-ink">Weekly activity</h2>
              <p className="text-xs font-semibold text-muted">Questions attempted vs mistakes corrected each day</p>
              <WeeklyChart data={a.weekly} />
            </div>

            <div className="card p-6">
              <h2 className="text-lg font-bold text-ink">Misconception & improvement map</h2>
              <p className="text-xs sm:text-sm font-semibold text-muted">Tracks every concept you’ve worked through — from Needs practice to Mastered.</p>
              {a.profile.length === 0 ? (
                <p className="mt-4 font-semibold text-muted">No mistakes analysed yet — every solution so far was clean!</p>
              ) : (
                <ul className="mt-4 space-y-4">
                  {a.profile.map(p => (
                    <li key={p.id} className="rounded-2xl border border-slate-border/70 bg-paper/50 p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-ink">{p.name}</span>
                        <span className={`chip ${LABEL_STYLE[p.label]}`}>{p.label}</span>
                        <span className="ml-auto text-xs font-bold text-muted tabular">seen {p.seen}×</span>
                      </div>
                      <Bar
                        value={p.progress}
                        tint={p.label === 'Mastered' ? 'bg-mint-500' : p.label === 'Improving' ? 'bg-sky-500' : 'bg-sun-400'}
                        className="mt-2"
                      />
                      {p.label !== 'Mastered' && p.practice && (
                        <Link to={`/app/practice/${p.practice.chapter}?topic=${p.practice.topic}`} className="mt-2 inline-block text-xs font-bold text-violet-700 hover:underline">
                          Practise {p.practice.topic_name} →
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {a.chapters.length > 0 && (
            <div className="card p-6">
              <h2 className="text-lg font-bold text-ink">Chapter-wise progress</h2>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="text-left text-xs font-extrabold uppercase tracking-wider text-muted border-b border-slate-border">
                      <th className="py-2.5">Chapter</th>
                      <th>Completed</th>
                      <th>Mistakes found</th>
                      <th>Corrected</th>
                      <th>First-try accuracy</th>
                      <th>Mastered</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-border/60 font-semibold">
                    {a.chapters.map(c => (
                      <tr key={c.slug} className="hover:bg-paper/60">
                        <td className="py-3"><Link to={`/app/practice/${c.slug}`} className="font-bold text-ink hover:text-violet-700">{c.number}. {c.name}</Link></td>
                        <td className="tabular">{c.questions_completed} of {c.questions_attempted}</td>
                        <td className="tabular">{c.mistakes_identified}</td>
                        <td className="tabular text-mint-600 font-bold">{c.mistakes_corrected}</td>
                        <td className="tabular">{c.accuracy != null ? `${c.accuracy}%` : '—'}</td>
                        <td className="tabular">{c.concepts_mastered}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="card p-6">
            <h2 className="text-lg font-bold text-ink">Recent activity</h2>
            <ul className="mt-3 divide-y divide-slate-border/70">
              {a.recent.map(r => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="text-xs font-bold text-muted w-32 shrink-0 tabular">
                    {new Date(r.created * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                  {r.chapter && <span className="chip bg-violet-50 text-violet-700">{r.chapter}</span>}
                  <Link to={`/app/session/${r.id}`} className="min-w-0 flex-1 hover:text-violet-700">
                    <MathText text={r.question} className="!font-semibold text-ink" />
                  </Link>
                  {r.misconception && <span className="text-xs sm:text-sm font-semibold text-muted">— {r.misconception}</span>}
                  <span className="ml-auto"><StatusChip r={r} /></span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}
