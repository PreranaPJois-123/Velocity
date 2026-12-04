import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Lock, Zap } from 'lucide-react'
import { api, type Analytics } from '../lib/api'
import { useApp } from '../lib/app'
import { BadgeIcon, PageTitle, Progress, StatePanel, TikoSays } from '../components/ui'

export default function Achievements() {
  const { refreshKey } = useApp()
  const [a, setA] = useState<Analytics | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { api.progress().then(setA).catch(e => setErr(e.message)) }, [refreshKey])
  if (err) return <StatePanel mood="confused" title="Badges unavailable">{err}</StatePanel>
  if (!a) return <div className="h-64 rounded-3xl shimmer" />
  const earned = a.badges.filter(b => b.earned).length

  return (
    <div className="space-y-6">
      <PageTitle kicker="Badges" mood="celebrating" icon={<Zap size={26} />} title="Achievement badges" sub="Velocity rewards persistence, curiosity, and self-correction — never speed or perfection." />

      <div className="card grid items-center gap-6 p-6 md:grid-cols-2">
        <TikoSays mood={earned ? 'mastered' : 'encouraging'} size={126}>
          {earned
            ? `You’ve unlocked ${earned} of ${a.badges.length} badges through your real problem solving!`
            : 'Your first badge is waiting — analyse a notebook or complete a chapter question to unlock it.'}
        </TikoSays>
        <div className="rounded-3xl border border-sun-300/70 bg-gradient-to-br from-sun-50 via-white to-white p-6">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Zap className="text-[var(--highlight-text)]" fill="currentColor" size={18} /> Level {a.level}
          </div>
          <div className="mt-1 font-display text-3xl font-bold text-ink tabular">{a.xp} XP</div>
          <Progress value={a.level_progress} tint="bg-gradient-to-r from-sun-400 to-sun-500" className="mt-3" />
          <div className="mt-2 text-xs font-bold text-muted">
            {100 - a.level_progress} XP to Level {a.level + 1} · earn XP by fixing broken steps and dodging traps
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {a.badges.map((b, i) => (
          <motion.div
            key={b.id}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.04 }}
            className={`card flex flex-col items-center p-5 text-center transition ${b.earned ? 'border-sun-300/70 bg-gradient-to-b from-sun-50/50 to-white' : 'opacity-65'}`}
          >
            <div className="relative">
              <BadgeIcon icon={b.icon} earned={b.earned} size={24} />
              {!b.earned && (
                <span className="absolute -right-1 -bottom-1 grid h-6 w-6 place-items-center rounded-full border border-slate-border bg-white text-muted shadow-xs">
                  <Lock size={12} />
                </span>
              )}
            </div>
            <div className="mt-3 font-bold text-ink text-sm">{b.name}</div>
            <div className="mt-1 text-xs font-semibold text-muted">{b.description}</div>
          </motion.div>
        ))}
      </div>
    </div>
  )
}
