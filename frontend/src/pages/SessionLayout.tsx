import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom'
import { ChevronRight, GraduationCap, ListTree, PenTool } from 'lucide-react'
import { motion } from 'framer-motion'
import { api, type Session } from '../lib/api'
import { useApp } from '../lib/app'
import type { SessionCtx } from '../lib/sessionCtx'
import { StatePanel } from '../components/ui'
import Tiko from '../components/Tiko'

export default function SessionLayout() {
  const { sid } = useParams()
  const { search } = useLocation()
  const { language, bump } = useApp()
  const [s, setS] = useState<Session | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const reload = useCallback(() => { api.session(sid!).then(setS).catch(e => setErr(e.message)) }, [sid])
  useEffect(() => { reload() }, [reload])

  // keep the session language in sync with the header selector
  useEffect(() => {
    if (s && s.language !== language) api.language(s.session_id, language).then(setS).catch(() => { /* keep old */ })
  }, [language, s])

  const update = useCallback((n: Session) => { setS(n); bump() }, [bump])

  if (err) return <StatePanel mood="confused" title="TIKO couldn’t open this session">{err}</StatePanel>
  if (!s) return <div className="grid place-items-center py-20"><Tiko mood="thinking" size={140} /></div>

  const tabs = [
    { to: `.${search}`, label: 'Crime Scene', icon: PenTool, end: true },
    { to: `map${search}`, label: 'Step Analysis', icon: ListTree },
    { to: `tutor${search}`, label: 'TIKO Tutor', icon: GraduationCap },
  ]
  const p = s.practice

  return (
    <div>
      {p && (
        <nav aria-label="Breadcrumb" className="mb-3 flex flex-wrap items-center gap-1 text-sm font-bold text-muted">
          {[
            ['CBSE Class 10', '/app/practice'],
            ['Mathematics', '/app/practice'],
            [p.chapter_name, `/app/practice/${p.chapter}`],
            [p.topic_name, `/app/practice/${p.chapter}?topic=${p.topic}`],
          ].map(([l, to], i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight size={14} className="text-muted" />}
              <Link to={to} className="hover:text-[var(--brand-text)] hover:underline">{l}</Link>
            </span>
          ))}
        </nav>
      )}

      <div className="page-title relative mb-6 overflow-hidden rounded-[2rem] border border-subtle p-4 sm:p-6 flex flex-wrap items-center gap-4">
        <div className="relative min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="kicker">
              {p ? `Chapter ${p.chapter_number} · ${p.difficulty_name}` : 'Handwritten Solution Analysis'}
            </span>
            {s.demo && (
              <span className="chip bg-sky-50 text-[var(--interactive-text)] border border-sky-200/70" title="Handwriting from the sample's answer key; maths checking and tutoring are live.">
                Sample notebook
              </span>
            )}
            {s.extraction.source === 'gemini' && (
              <span className="chip bg-violet-50 text-[var(--brand-text)] border border-violet-200/70">Read by Gemini</span>
            )}
          </div>
          <h1 className="mt-1.5 text-xl font-extrabold sm:text-[1.7rem] leading-tight text-ink">{s.extraction.question_text}</h1>
        </div>

        <nav className="relative glass flex gap-1 rounded-2xl p-1.5 w-full sm:w-auto justify-between sm:justify-start">
          {tabs.map(t => (
            <NavLink
              key={t.label}
              to={t.to}
              end={t.end}
              relative="route"
              className={({ isActive }) =>
                `relative flex flex-1 sm:flex-initial items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold transition ${
                  isActive ? 'text-white' : 'text-secondary hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="session-tab" className="absolute inset-0 rounded-xl bg-[var(--brand-fill)] shadow-sm" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                  <t.icon size={15} className="relative" /> <span className="relative">{t.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      <Outlet context={{ s, setS: update, reload } satisfies SessionCtx} />
    </div>
  )
}
