import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, Camera, Check, Search, Sparkles } from 'lucide-react'
import Tiko from '../components/Tiko'
import { Brand, FormAlert } from '../components/auth'
import { LANGS } from '../lib/app'
import { useAuth } from '../lib/auth'
import type { Lang } from '../lib/api'

const SAMPLE_LINE: Record<Lang, string> = {
  en: 'Let’s find where your thinking broke — together.',
  hinglish: 'Chalo saath mein dhoondte hain galti kahaan hui.',
  hi: 'चलो साथ मिलकर ढूँढते हैं कि गलती कहाँ हुई।',
  kn: 'ಬನ್ನಿ, ತಪ್ಪು ಎಲ್ಲಿ ಆಯಿತು ಎಂದು ಒಟ್ಟಿಗೆ ಹುಡುಕೋಣ.',
}

/** First-time experience: TIKO says hello and the student picks their tutoring language. */
export default function Welcome() {
  const { user, updateProfile } = useAuth()
  const nav = useNavigate()
  const [lang, setLang] = useState<Lang>(user?.language ?? 'en')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const first = user?.full_name.split(' ')[0] ?? 'there'

  const finish = async () => {
    setBusy(true); setErr(null)
    try { await updateProfile({ language: lang, onboarded: true }); nav('/app', { replace: true }) } catch (e) { setErr((e as Error).message); setBusy(false) }
  }

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-5xl items-center px-5 py-4"><Brand /></header>
      <main className="mx-auto max-w-3xl px-5 pb-16">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="card overflow-hidden">
          <div className="surface-hero !rounded-none px-6 pb-8 pt-9 text-center sm:px-10">
            <div className="flex justify-center"><Tiko mood="celebrating" size={180} /></div>
            <h1 className="mt-2 text-3xl font-bold">Welcome to Velocity, {first}!</h1>
            <p className="mx-auto mt-2 max-w-lg text-sm sm:text-base font-semibold text-white/75">
              I’m TIKO. Show me your working, I’ll pinpoint the <span className="text-sun-300 font-bold">first</span> step that went wrong, and guide you to fix it yourself.
            </p>
          </div>

          <div className="grid gap-4 border-b border-slate-border bg-paper/70 px-6 py-5 sm:grid-cols-3 sm:px-10">
            {[
              { icon: Camera, tint: 'bg-violet-100 text-violet-700', t: 'Snap your working', d: 'A photo of the question and every line.' },
              { icon: Search, tint: 'bg-coral-50 text-coral-600', t: 'I find the first slip', d: 'Each step is checked mathematically.' },
              { icon: Sparkles, tint: 'bg-mint-50 text-mint-600', t: 'You fix it yourself', d: 'Clues first; answers only if you ask.' },
            ].map(s => (
              <div key={s.t} className="flex gap-3 sm:flex-col sm:items-center sm:text-center">
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${s.tint}`}><s.icon size={20} /></span>
                <div><div className="font-bold text-ink">{s.t}</div><div className="text-xs sm:text-sm font-semibold text-muted">{s.d}</div></div>
              </div>
            ))}
          </div>

          <div className="px-6 py-7 sm:px-10">
            <h2 className="text-lg font-bold text-ink">Which language should TIKO explain things in?</h2>
            <p className="text-sm font-semibold text-muted">Maths stays the same in every language. You can change this any time from the top bar.</p>
            <div role="radiogroup" aria-label="Preferred language" className="mt-4 grid gap-3 sm:grid-cols-2">
              {(Object.keys(LANGS) as Lang[]).map(k => {
                const on = lang === k
                return (
                  <button
                    key={k}
                    role="radio"
                    aria-checked={on}
                    onClick={() => setLang(k)}
                    className={`flex items-center gap-3 rounded-2xl border-2 p-4 text-left transition cursor-pointer ${on ? 'border-violet-500 bg-violet-50/70' : 'border-slate-border bg-white hover:border-violet-300'}`}
                  >
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-violet-600 bg-violet-600 text-white' : 'border-slate-border'}`}>
                      {on && <Check size={14} strokeWidth={3} />}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-ink">
                        {LANGS[k].label} {LANGS[k].label !== LANGS[k].native && <span className="text-sm font-semibold text-muted">· {LANGS[k].native}</span>}
                      </div>
                      <div className="truncate text-xs sm:text-sm font-semibold text-muted">{SAMPLE_LINE[k]}</div>
                    </div>
                  </button>
                )
              })}
            </div>
            {err && <div className="mt-4"><FormAlert>{err}</FormAlert></div>}
            <button onClick={finish} disabled={busy} className="btn-primary mt-6 w-full py-3.5 text-base">
              {busy ? 'Setting things up…' : <>Go to my dashboard <ArrowRight size={18} /></>}
            </button>
          </div>
        </motion.div>
      </main>
    </div>
  )
}
