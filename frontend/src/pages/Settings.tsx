import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Check, Gauge, Languages, Laptop, Lock, LogOut, Moon, Palette, ShieldCheck, Sparkles, Sun, UserRound } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useTheme } from '../lib/theme'
import { LANGS, useApp } from '../lib/app'
import type { Lang, Prefs, ThemePref } from '../lib/api'
import Tiko from '../components/Tiko'

function Section({ icon, title, sub, children, tone = 'tone-brand' }: { icon: ReactNode; title: string; sub: string; children: ReactNode; tone?: string }) {
  return (
    <section className="card p-6 sm:p-7">
      <div className="mb-5 flex items-center gap-3.5">
        <span className={`icon-tile h-11 w-11 ${tone}`}>{icon}</span>
        <div><h2 className="text-lg font-bold text-ink">{title}</h2><p className="text-sm font-semibold text-muted">{sub}</p></div>
      </div>
      {children}
    </section>
  )
}

function Choice<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string; hint?: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {options.map(o => (
        <button key={o.v} onClick={() => onChange(o.v)}
          className={`relative rounded-2xl border-2 px-4 py-3 text-left transition cursor-pointer ${value === o.v ? 'border-[var(--brand-primary)] bg-violet-50' : 'border-subtle bg-surface hover:border-strong'}`}>
          <div className="font-bold text-sm text-ink">{o.label}</div>
          {o.hint && <div className="mt-0.5 text-xs font-semibold text-muted">{o.hint}</div>}
          {value === o.v && <Check size={16} className="absolute right-3 top-3 text-[var(--brand-text)]" />}
        </button>
      ))}
    </div>
  )
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-t border-subtle py-5 first:border-0 first:pt-0 sm:flex-row sm:items-start sm:justify-between">
      <div className="sm:max-w-xs"><div className="font-bold text-ink">{label}</div>{hint && <div className="text-sm font-semibold text-muted">{hint}</div>}</div>
      <div className="sm:w-[34rem]">{children}</div>
    </div>
  )
}

const THEMES: { v: ThemePref; label: string; icon: typeof Sun; preview: string; accent: string }[] = [
  { v: 'light', label: 'Light · Warm Paper', icon: Sun, preview: 'from-[#F7F4EE] to-[#E6DFD1]', accent: 'from-[#0F766E] to-[#115E59]' },
  { v: 'dark', label: 'Dark · Obsidian', icon: Moon, preview: 'from-[#0D1114] to-[#1C232A]', accent: 'from-[#2DD4BF] to-[#0E746B]' },
  { v: 'system', label: 'System default', icon: Laptop, preview: 'from-[#F7F4EE] via-[#0F766E] to-[#0D1114]', accent: 'from-[#F4C04E] to-[#0F766E]' },
]

export default function SettingsPage() {
  const { user, updateProfile, logout } = useAuth()
  const { theme, setTheme, reducedMotion, setReducedMotion } = useTheme()
  const { language, setLanguage } = useApp()
  const nav = useNavigate()
  const [saved, setSaved] = useState<string | null>(null)
  if (!user) return null
  const prefs = user.prefs

  const save = async (p: Partial<Prefs>, what: string) => {
    try { await updateProfile({ prefs: p }); setSaved(what); window.setTimeout(() => setSaved(null), 1600) } catch { setSaved('Could not save. Try again.') }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* header: personalisation centre */}
      <section className="surface-hero flex flex-wrap items-center gap-6 px-6 py-7 sm:px-9">
        <div className="relative min-w-0 flex-1">
          <span className="chip bg-white/15 ring-1 ring-white/25"><Sparkles size={13} /> Personalisation centre</span>
          <h1 className="mt-3 text-3xl font-extrabold">Make Velocity yours</h1>
          <p className="mt-1.5 max-w-lg font-semibold text-white/80">Choose how Velocity looks, how TIKO teaches you, and manage your account.</p>
        </div>
        <div className="relative hidden sm:block"><Tiko mood="encouraging" size={120} /></div>
      </section>
      {saved && <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="fixed right-6 top-20 z-50 rounded-2xl bg-mint-500 px-4 py-2.5 text-sm font-bold text-white shadow-lg">{saved}</motion.div>}

      <Section icon={<Palette size={20} />} title="Appearance" sub="Applies to every page, on this device and your account" tone="tone-brand">
        <div className="grid gap-3 sm:grid-cols-3">
          {THEMES.map(t => (
            <button key={t.v} onClick={() => setTheme(t.v)}
              className={`group overflow-hidden rounded-3xl border-2 text-left transition cursor-pointer ${theme === t.v ? 'border-[var(--brand-primary)] shadow-[var(--shadow-glow)]' : 'border-subtle hover:border-strong'}`}>
              <div className={`relative h-24 bg-gradient-to-br ${t.preview}`}>
                <div className="absolute left-4 top-4 h-3 w-16 rounded-full bg-white/75" />
                <div className="absolute left-4 top-9 h-9 w-24 rounded-xl bg-white/55" />
                <div className={`absolute right-4 top-4 h-14 w-10 rounded-xl bg-gradient-to-b ${t.accent} opacity-95`} />
              </div>
              <div className="flex items-center gap-2 bg-surface px-4 py-3 font-bold text-ink"><t.icon size={16} /> {t.label}{theme === t.v && <Check size={16} className="ml-auto text-[var(--brand-text)]" />}</div>
            </button>
          ))}
        </div>
        <div className="mt-5 flex items-center justify-between rounded-2xl border border-subtle bg-surface-2 px-4 py-3">
          <div><div className="flex items-center gap-2 font-bold text-ink"><Gauge size={16} /> Reduce motion</div><div className="text-sm font-semibold text-muted">Turns off animations and moving decorations.</div></div>
          <button role="switch" aria-checked={reducedMotion} onClick={() => setReducedMotion(!reducedMotion)}
            className={`relative h-7 w-12 rounded-full transition cursor-pointer ${reducedMotion ? 'bg-[var(--brand-fill)]' : 'bg-strong'}`}>
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-[#fff] shadow transition-all ${reducedMotion ? 'left-6' : 'left-1'}`} />
          </button>
        </div>
      </Section>

      <Section icon={<Languages size={20} />} title="Learning preferences" sub="How TIKO explains and tutors you" tone="tone-blue">
        <Row label="Language" hint="TIKO’s hints, solver explanations and feedback">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(LANGS) as Lang[]).map(l => (
              <button key={l} onClick={() => setLanguage(l)} className={`rounded-2xl border-2 px-3 py-2.5 text-sm font-bold transition cursor-pointer ${language === l ? 'border-[var(--brand-primary)] bg-violet-50 text-ink' : 'border-subtle bg-surface text-secondary hover:border-strong'}`}>{LANGS[l].label}</button>
            ))}
          </div>
        </Row>
        <Row label="Default AI Solver mode" hint="The mode the AI Solver opens in. You can always switch.">
          <Choice value={prefs.solver_mode} onChange={v => save({ solver_mode: v }, 'Solver mode saved')}
            options={[{ v: 'guide', label: 'Guide me', hint: 'One hint at a time' }, { v: 'steps', label: 'Step-by-step', hint: 'Full worked solution' }, { v: 'answer', label: 'Just the answer', hint: 'Answer + check' }]} />
        </Row>
        <Row label="Explanation detail" hint="How much the AI Solver explains each step">
          <Choice value={prefs.detail} onChange={v => save({ detail: v }, 'Detail level saved')}
            options={[{ v: 'brief', label: 'Brief' }, { v: 'standard', label: 'Standard' }, { v: 'detailed', label: 'Detailed' }]} />
        </Row>
        <Row label="Hint size" hint="Used by Guide Me in the AI Solver">
          <div className="grid gap-2 sm:grid-cols-2">
            <Choice value={prefs.hint_size} onChange={v => save({ hint_size: v }, 'Hint size saved')}
              options={[{ v: 'small', label: 'Tiny steps', hint: 'Smallest possible hints' }, { v: 'normal', label: 'Normal', hint: 'One step per hint' }]} />
          </div>
        </Row>
      </Section>

      <Section icon={<UserRound size={20} />} title="Account" sub="Your Velocity profile" tone="tone-gold">
        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-subtle bg-surface-2 p-4">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--brand-fill)] font-display text-xl font-extrabold text-white">{user.full_name[0]?.toUpperCase()}</span>
          <div className="min-w-0 flex-1"><div className="truncate font-bold text-ink">{user.full_name}</div><div className="truncate text-sm font-semibold text-muted">{user.email}</div>
            <div className="text-xs font-semibold text-muted">Member since {new Date(user.created * 1000).toLocaleDateString([], { dateStyle: 'long' })}</div></div>
          <Link to="/app/profile" className="btn-ghost !py-2.5 text-sm">Edit profile</Link>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link to="/forgot-password" className="btn-soft !py-2.5 text-sm"><Lock size={15} /> Reset password</Link>
          <button onClick={async () => { await logout(); nav('/login', { replace: true }) }} className="btn !py-2.5 text-sm bg-coral-50 text-[var(--error-text)] border border-coral-200 hover:bg-coral-100"><LogOut size={15} /> Sign out</button>
        </div>
      </Section>

      <Section icon={<ShieldCheck size={20} />} title="Privacy" sub="What Velocity keeps, and who can see it" tone="tone-mint">
        <ul className="grid gap-3 text-sm font-semibold text-secondary sm:grid-cols-2">
          {[
            'Your notebooks, solver questions, Smart Notes PDFs and progress are saved to your account only. Other students can never see them.',
            'Photos, questions and PDFs you upload are sent to Google’s Gemini AI only when an AI feature needs them. The API key stays on the server.',
            'Mathematical checking is done by SymPy on Velocity’s own server, not by the AI.',
            'Your password is stored only as a secure hash. Signing out ends this browser’s session.',
          ].map(t => <li key={t} className="flex gap-2.5 rounded-2xl border border-subtle bg-surface-2 p-3.5"><ShieldCheck size={17} className="mt-0.5 shrink-0 text-[var(--success-text)]" />{t}</li>)}
        </ul>
      </Section>
    </div>
  )
}
