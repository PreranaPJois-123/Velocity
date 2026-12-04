import { useEffect, useState, type ReactNode } from 'react'
import { motion } from 'framer-motion'
import {
  Award, Check, Compass, Heart, Languages, RotateCcw, Search, Shield, Sparkles, Trophy, Volume2, VolumeX,
} from 'lucide-react'
import Tiko, { type TikoMood } from './Tiko'
import { LANGS } from '../lib/app'
import type { Lang } from '../lib/api'

/** Renders student algebra nicely: x^2 → x², * → ×, - → −. */
export function MathText({ text, className = '' }: { text: string; className?: string }) {
  const parts: ReactNode[] = []
  const t = text.replace(/\*\*/g, '^').replace(/(\d)\*(?=[a-zA-Z(])/g, '$1').replace(/\*/g, '×').replace(/=>/g, '⇒').replace(/(?<=[\s\d)a-z])-(?=[\s\d(a-z])/g, '−').replace(/^-/, '−')
  const re = /\^(\([^)]*\)|-?[0-9a-z]+)/g
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  while ((m = re.exec(t))) {
    parts.push(t.slice(last, m.index))
    parts.push(<sup key={k++} className="text-[0.7em]">{m[1].replace(/^\(|\)$/g, '')}</sup>)
    last = m.index + m[0].length
  }
  parts.push(t.slice(last))
  return <span className={`math ${className}`}>{parts}</span>
}

/** TIKO with a speech bubble. */
export function TikoSays({ mood, children, size = 120, side = 'right', className = '', actions }: {
  mood: TikoMood; children: ReactNode; size?: number; side?: 'right' | 'bottom'; className?: string; actions?: ReactNode
}) {
  return (
    <div className={`flex ${side === 'bottom' ? 'flex-col items-center text-center' : 'flex-col sm:flex-row sm:items-end'} gap-4 ${className}`}>
      <div className="shrink-0 flex justify-center"><Tiko mood={mood} size={size} /></div>
      <motion.div
        key={String(children).slice(0, 40) + mood}
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25 }}
        className={`relative rounded-3xl border border-subtle bg-surface px-5 py-4 text-[15px] leading-relaxed font-semibold shadow-[var(--shadow-card)] ${side === 'bottom' ? '' : 'sm:mb-4'}`}
      >
        {side === 'right' && (
          <span className="hidden sm:block absolute -left-2 bottom-6 h-4 w-4 rotate-45 bg-surface border-l border-b border-subtle" />
        )}
        {side === 'bottom' && (
          <span className="absolute left-1/2 -top-2 h-4 w-4 -translate-x-1/2 rotate-45 bg-surface border-l border-t border-subtle" />
        )}
        <div className="relative">{children}</div>
        {actions && <div className="relative mt-3 flex flex-wrap gap-2">{actions}</div>}
      </motion.div>
    </div>
  )
}

export function ReadAloud({ text, lang }: { text: string; lang: Lang }) {
  const [speaking, setSpeaking] = useState(false)
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window
  useEffect(() => () => { if (supported) window.speechSynthesis.cancel() }, [supported])
  if (!supported) return null
  const toggle = () => {
    if (speaking) { window.speechSynthesis.cancel(); setSpeaking(false); return }
    const u = new SpeechSynthesisUtterance(text.replace(/×/g, ' times ').replace(/−/g, ' minus ').replace(/\^2/g, ' squared'))
    u.lang = LANGS[lang].speech
    const voice = window.speechSynthesis.getVoices().find(v => v.lang === u.lang)
    if (voice) u.voice = voice
    u.rate = 0.95
    u.onend = () => setSpeaking(false)
    u.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(u)
  }
  return (
    <button
      onClick={toggle}
      className={`chip border transition cursor-pointer ${speaking ? 'border-transparent bg-[var(--brand-fill)] text-white' : 'border-subtle bg-surface text-[var(--brand-text)] hover:bg-hover'}`}
      aria-label={speaking ? 'Stop reading' : 'Read aloud'}
    >
      {speaking ? <VolumeX size={14} /> : <Volume2 size={14} />} {speaking ? 'Stop' : 'Read aloud'}
    </button>
  )
}

export function StatCard({ label, value, icon, tint, sub }: { label: string; value: ReactNode; icon: ReactNode; tint: string; sub?: string }) {
  return (
    <motion.div
      whileHover={{ y: -3 }}
      transition={{ duration: 0.2 }}
      className="card relative overflow-hidden p-5 flex items-center gap-4 transition-shadow hover:shadow-[var(--shadow-lift)]"
    >
      <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${tint}`}>{icon}</div>
      <div className="min-w-0">
        <div className="font-display text-[1.7rem] font-extrabold leading-none tabular">{value}</div>
        <div className="mt-1.5 text-sm font-bold text-secondary">{label}</div>
        {sub && <div className="text-xs font-semibold text-muted mt-0.5">{sub}</div>}
      </div>
    </motion.div>
  )
}

export function Progress({ value, tint = 'bg-gradient-to-r from-[var(--brand-fill)] to-[var(--interactive)]', className = '' }: { value: number; tint?: string; className?: string }) {
  return (
    <div className={`h-2.5 w-full rounded-full bg-[var(--border-subtle)] overflow-hidden ${className}`}>
      <motion.div
        className={`h-full rounded-full ${tint}`}
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
      />
    </div>
  )
}

/** Circular progress ring (0–100). */
export function Ring({ value, size = 88, stroke = 9, track = 'rgba(255,255,255,.2)', color = 'var(--accent-highlight)', children }: {
  value: number; size?: number; stroke?: number; track?: string; color?: string; children?: ReactNode
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(100, value))
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v / 100) }}
          transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1] }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  )
}

/** Fades and lifts children in as they appear; `i` staggers siblings. */
export function Reveal({ children, i = 0, className = '' }: { children: ReactNode; i?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: Math.min(i, 10) * 0.05, ease: [0.2, 0.8, 0.2, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

/** Section heading used inside cards: icon tile + title + optional link on the right.
 *  The tile is neutral brand by default; pass a tone only when the colour carries meaning. */
export function SectionHead({ icon, title, sub, right, tint = 'icon-tile tone-brand' }: {
  icon?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode; tint?: string
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        {icon && <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tint}`}>{icon}</span>}
        <div className="min-w-0">
          <h2 className="text-[17px] font-bold text-ink leading-tight">{title}</h2>
          {sub && <p className="text-xs font-semibold text-muted mt-0.5">{sub}</p>}
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  )
}

const BADGE_ICONS: Record<string, typeof Award> = {
  search: Search, sparkles: Sparkles, heart: Heart, shield: Shield, rotate: RotateCcw, award: Award,
  compass: Compass, trophy: Trophy, check: Check, languages: Languages,
}

export function BadgeIcon({ icon, earned, size = 22 }: { icon: string; earned: boolean; size?: number }) {
  const I = BADGE_ICONS[icon] ?? Award
  return (
    <div
      className={`grid place-items-center rounded-2xl transition ${earned ? 'surface-gold ring-1 ring-[color-mix(in_oklab,var(--accent-highlight)_60%,transparent)]' : 'bg-surface-2 text-muted opacity-60 ring-1 ring-[var(--border-subtle)]'}`}
      style={{ width: size * 2.35, height: size * 2.35 }}
    >
      <I size={size} strokeWidth={2.3} />
    </div>
  )
}

export function StatePanel({ mood, title, children, action }: { mood: TikoMood; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.35 }}
      className="card relative mx-auto max-w-lg overflow-hidden p-8 text-center"
    >
      <div className="orb -top-16 -left-10 h-40 w-40 bg-violet-200/35" />
      <div className="relative">
        <div className="flex justify-center"><Tiko mood={mood} size={148} /></div>
        <h2 className="mt-3 text-xl font-bold">{title}</h2>
        {children && <div className="mt-2 text-secondary font-semibold leading-relaxed">{children}</div>}
        {action && <div className="mt-6 flex justify-center gap-3 flex-wrap">{action}</div>}
      </div>
    </motion.div>
  )
}

/** Page header: a light glass banner with a kicker, title, subtitle and optional TIKO. */
export function PageTitle({ title, sub, right, kicker, mood, icon }: {
  title: ReactNode; sub?: ReactNode; right?: ReactNode; kicker?: ReactNode; mood?: TikoMood; icon?: ReactNode
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}
      className="page-title relative mb-7 overflow-hidden rounded-[2rem] border border-subtle px-6 py-6 sm:px-8 sm:py-7"
    >
      <div className="relative flex flex-wrap items-center justify-between gap-5">
        <div className="flex min-w-0 items-center gap-4">
          {icon && <span className="icon-tile tone-brand hidden sm:grid h-14 w-14">{icon}</span>}
          <div className="min-w-0">
            {kicker && <div className="kicker mb-1.5">{kicker}</div>}
            <h1 className="text-2xl sm:text-[2rem] font-extrabold tracking-tight text-ink leading-tight">{title}</h1>
            {sub && <p className="mt-1.5 text-[15px] text-secondary font-semibold max-w-2xl">{sub}</p>}
          </div>
        </div>
        <div className="flex items-center gap-4">
          {right}
          {mood && <div className="hidden md:block -my-4"><Tiko mood={mood} size={96} /></div>}
        </div>
      </div>
    </motion.div>
  )
}

export { PageLoader } from './PageLoader'
