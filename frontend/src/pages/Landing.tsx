import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  ArrowRight, BarChart3, BookOpen, Brain, Camera, CheckCircle2, FileText, GitBranch, Layers, ListChecks,
  Menu, MessageCircle, Search, ShieldCheck, Sigma, Sparkles, Target, X, Zap,
} from 'lucide-react'
import Tiko, { type TikoMood } from '../components/Tiko'
import { ThemeToggle } from '../components/controls'
import { useAuth } from '../lib/auth'
import { Wordmark } from '../components/Brand'

const fade = { initial: { opacity: 0, y: 18 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.55, ease: [0.2, 0.8, 0.2, 1] as const } }

function Kicker({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`kicker justify-center ${className}`}>{children}</div>
}

/** Illustrative notebook: one line is wrong and gets the red-pen treatment. */
function NotebookVisual() {
  const lines = [
    { t: '3x + 5 = 20', s: 'ok' },
    { t: '3x = 20 + 5', s: 'bad' },
    { t: '3x = 25', s: 'carry' },
    { t: 'x = 25/3', s: 'carry' },
  ]
  return (
    <div className="relative mx-auto w-full max-w-[30rem]">
      <div className="absolute -inset-6 rounded-[2.5rem] bg-gradient-to-br from-violet-400/25 via-sky-300/20 to-sun-300/25 blur-2xl" />
      <motion.div initial={{ rotate: -2, y: 20, opacity: 0 }} animate={{ rotate: -2, y: 0, opacity: 1 }} transition={{ duration: 0.7 }}
        className="relative rounded-[2rem] border border-subtle bg-surface p-6 shadow-[var(--shadow-lift)]">
        <div className="flex items-center justify-between">
          <span className="chip bg-violet-50 text-[var(--brand-text)] border border-violet-200/70">Example · Linear equations</span>
          <span className="flex gap-1">{['bg-coral-400', 'bg-sun-400', 'bg-mint-400'].map(c => <span key={c} className={`h-2.5 w-2.5 rounded-full ${c}`} />)}</span>
        </div>
        <div className="notebook-grid mt-4 space-y-1 rounded-2xl border border-subtle px-5 py-4">
          {lines.map((l, i) => (
            <motion.div key={i} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.12 }}
              className="relative flex items-center justify-between py-1.5">
              <span className={`math text-xl ${l.s === 'carry' ? 'text-muted' : 'text-ink'}`} style={{ fontStyle: 'italic' }}>{l.t}</span>
              {l.s === 'ok' && <CheckCircle2 size={20} className="text-mint-500" />}
              {l.s === 'carry' && <span className="text-[11px] font-bold text-muted">carried error</span>}
              {l.s === 'bad' && (
                <>
                  <motion.svg className="pointer-events-none absolute -left-3 -top-1 h-[calc(100%+8px)] w-[11rem]" viewBox="0 0 180 50" preserveAspectRatio="none">
                    <motion.ellipse cx="90" cy="25" rx="86" ry="21" fill="none" stroke="var(--accent-error)" strokeWidth="3" strokeLinecap="round"
                      initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.8, duration: 0.7 }} />
                  </motion.svg>
                  <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.3, type: 'spring' }} className="chip bg-[var(--error-fill)] text-white">First broken step</motion.span>
                </>
              )}
            </motion.div>
          ))}
        </div>
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.4 }}
          className="mt-4 rounded-2xl border border-coral-100 bg-coral-50 px-4 py-3 text-sm font-semibold text-secondary">
          <span className="font-extrabold text-coral-600">+5 changed sides but kept its sign.</span> When a term moves across “=”, its sign flips: 3x = 20 − 5.
        </motion.div>
      </motion.div>

      <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.6 }}
        className="glass absolute -right-3 -top-6 hidden items-center gap-2 rounded-2xl px-3.5 py-2.5 text-sm font-bold sm:flex float-slow">
        <ShieldCheck size={17} className="text-mint-600" /> Verified by SymPy
      </motion.div>
      <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.8 }}
        className="glass absolute -left-8 bottom-16 hidden items-center gap-2 rounded-2xl px-3.5 py-2.5 text-sm font-bold sm:flex float-slower">
        <Zap size={16} className="text-[var(--highlight-text)]" fill="currentColor" /> Earn XP for fixing it
      </motion.div>
      <div className="absolute -bottom-10 -right-6 hidden sm:block"><Tiko mood="explaining" size={130} /></div>
    </div>
  )
}

const FEATURES = [
  { icon: Search, t: 'Red Pen analysis', d: 'Every line of your handwritten working is checked. TIKO circles the exact first step where the maths broke.', tone: 'tone-coral', span: 'lg:col-span-2' },
  { icon: GitBranch, t: 'Thinking Map', d: 'See your solution as a path, with correct steps, the broken step and every step that carried the error.', tone: 'tone-blue', span: '' },
  { icon: MessageCircle, t: 'Adaptive TIKO tutor', d: 'Hints that get more specific only when you need them, then a trap question to prove you’ve got it.', tone: 'tone-brand', span: '' },
  { icon: FileText, t: 'Smart Notes', d: 'Upload any chapter PDF and get a simple summary, formula sheet, important questions, a quiz and flashcards.', tone: 'tone-mint', span: 'lg:col-span-2', fresh: true },
  { icon: BookOpen, t: 'CBSE chapter challenges', d: 'All 14 Class 10 chapters with foundation, board and advanced questions.', tone: 'tone-gold', span: '' },
  { icon: Brain, t: 'Misconception tracking', d: 'Velocity names the habit behind the slip, like a sign error or a wrong distribution, and tracks when you master it.', tone: 'tone-brand', span: '' },
  { icon: BarChart3, t: 'Real progress', d: 'Streaks, XP, badges and concept mastery from your own work. Never fake numbers.', tone: 'tone-blue', span: '' },
]

const MOODS: { mood: TikoMood; label: string; line: string }[] = [
  { mood: 'analysing', label: 'Analysing', line: 'Checking every step of your working…' },
  { mood: 'mistake', label: 'Spotted it', line: 'Found it! Step 2 is where it slipped.' },
  { mood: 'explaining', label: 'Explaining', line: 'When a term crosses “=”, its sign flips.' },
  { mood: 'encouraging', label: 'Encouraging', line: 'You’re so close. Try that line once more!' },
  { mood: 'celebrating', label: 'Celebrating', line: 'You fixed it yourself! XP earned.' },
]

export default function Landing() {
  const { user } = useAuth()
  const start = user ? '/app' : '/register'
  const [menu, setMenu] = useState(false)
  const [mood, setMood] = useState(2)

  return (
    <div className="min-h-screen overflow-x-hidden">
      {/* ================= NAV ================= */}
      <header className="sticky top-0 z-40 border-b border-subtle bg-[color-mix(in_oklab,var(--sidebar-background)_82%,transparent)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3">
          <Wordmark />
          <nav className="hidden lg:flex items-center gap-8 text-sm font-bold text-secondary">
            <a href="#features" className="hover:text-ink transition">Features</a>
            <a href="#how" className="hover:text-ink transition">How it works</a>
            <a href="#notes" className="hover:text-ink transition">Smart Notes</a>
            <a href="#tiko" className="hover:text-ink transition">Meet TIKO</a>
            <Link to="/evaluator" className="hover:text-[var(--brand-text)] transition">Evaluator demo</Link>
          </nav>
          <div className="hidden sm:flex items-center gap-2.5">
            <ThemeToggle />
            {user ? <Link to="/app" className="btn-primary !py-2.5 !px-5 text-sm">Go to dashboard <ArrowRight size={16} /></Link> : <>
              <Link to="/login" className="btn-ghost !py-2.5 !px-4 text-sm">Log in</Link>
              <Link to="/register" className="btn-primary !py-2.5 !px-5 text-sm">Start free <ArrowRight size={16} /></Link>
            </>}
          </div>
          <div className="flex sm:hidden items-center gap-2">
            <ThemeToggle />
            <button className="btn-ghost !p-2.5" onClick={() => setMenu(o => !o)} aria-label="Toggle navigation">{menu ? <X size={20} /> : <Menu size={20} />}</button>
          </div>
        </div>
        {menu && (
          <div className="sm:hidden border-t border-subtle bg-surface px-5 py-4 space-y-3">
            <div className="grid grid-cols-2 gap-2 text-sm font-bold">
              {[['#features', 'Features'], ['#how', 'How it works'], ['#notes', 'Smart Notes'], ['#tiko', 'Meet TIKO']].map(([h, l]) => <a key={h} href={h} onClick={() => setMenu(false)} className="rounded-xl bg-surface-2 px-3 py-2.5 text-secondary">{l}</a>)}
              <Link to="/evaluator" className="col-span-2 rounded-xl bg-violet-50 px-3 py-2.5 text-[var(--brand-text)]">Evaluator demo</Link>
            </div>
            <div className="flex gap-2">{user ? <Link to="/app" className="btn-primary w-full !py-2.5 text-sm">Go to dashboard</Link> : <>
              <Link to="/login" className="btn-ghost flex-1 !py-2.5 text-sm">Log in</Link>
              <Link to="/register" className="btn-primary flex-1 !py-2.5 text-sm">Start free</Link></>}</div>
          </div>
        )}
      </header>

      {/* ================= HERO ================= */}
      <section className="relative">
        <div className="orb left-[-8rem] top-10 h-80 w-80 bg-violet-300/40" />
        <div className="orb right-[-6rem] top-40 h-80 w-80 bg-sky-300/40" />
        <div className="orb left-1/3 bottom-0 h-60 w-60 bg-sun-200/50" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-16 px-5 pt-12 pb-24 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <span className="chip bg-surface text-[var(--brand-text)] ring-1 ring-violet-200 shadow-sm"><Sparkles size={13} /> For CBSE Class 10 Mathematics</span>
            <h1 className="mt-6 text-[2.75rem] font-extrabold leading-[1.02] tracking-tight sm:text-6xl lg:text-[4.4rem]">
              Find where your<br /><span className="text-gradient">thinking broke.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg font-semibold leading-relaxed text-secondary">
              Snap your handwritten maths. Velocity checks every step, circles the <span className="text-coral-700">first</span> one that went wrong,
              and TIKO coaches you to fix it yourself, so the same mistake never costs you marks again.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={start} className="btn-primary !px-7 !py-4 text-base">{user ? 'Open my dashboard' : 'Start learning free'} <ArrowRight size={18} /></Link>
              <Link to="/evaluator" className="btn-ghost !px-6 !py-4 text-base">Try the live demo</Link>
            </div>
            <div className="mt-10 grid max-w-lg grid-cols-3 gap-3">
              {[['14', 'CBSE chapters'], ['SymPy', 'checks each step'], ['4', 'languages']].map(([v, l]) => (
                <div key={l} className="glass rounded-2xl px-3 py-3 sm:px-4"><div className="font-display text-xl sm:text-2xl font-extrabold text-gradient">{v}</div><div className="text-xs font-bold text-muted">{l}</div></div>
              ))}
            </div>
          </motion.div>
          <NotebookVisual />
        </div>
      </section>

      {/* ================= FEATURES (bento) ================= */}
      <section id="features" className="mx-auto max-w-7xl px-5 py-20">
        <motion.div {...fade} className="text-center">
          <Kicker>Everything you need</Kicker>
          <h2 className="mx-auto mt-3 max-w-3xl text-3xl font-extrabold sm:text-5xl">Not another answer checker. <span className="text-gradient">A thinking coach.</span></h2>
          <p className="mx-auto mt-4 max-w-2xl text-lg font-semibold text-secondary">Getting the final answer wrong tells you nothing. Velocity shows you why it went wrong.</p>
        </motion.div>
        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <motion.div key={f.t} {...fade} transition={{ ...fade.transition, delay: i * 0.05 }}
              className={`feature-card group p-6 ${f.tone} ${f.span}`}>
              <span className="icon-tile h-12 w-12 transition-transform duration-300 group-hover:scale-105 group-hover:rotate-[-4deg]"><f.icon size={22} /></span>
              {f.fresh && <span className="chip absolute right-5 top-6 bg-mint-500 text-white">NEW</span>}
              <h3 className="mt-5 text-xl font-bold text-ink">{f.t}</h3>
              <p className="mt-2 text-[15px] font-semibold leading-relaxed text-secondary">{f.d}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ================= HOW IT WORKS ================= */}
      <section id="how" className="relative py-20">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-white/70 to-transparent" />
        <div className="relative mx-auto max-w-6xl px-5">
          <motion.div {...fade} className="text-center">
            <Kicker>How it works</Kicker>
            <h2 className="mt-3 text-3xl font-extrabold sm:text-5xl">From mistake to mastery in three steps</h2>
          </motion.div>
          <div className="relative mt-14 grid gap-6 md:grid-cols-3">
            <div className="absolute left-[16%] right-[16%] top-12 hidden h-0.5 bg-gradient-to-r from-violet-300 via-sky-300 to-mint-300 md:block" />
            {[
              { icon: Camera, t: 'Snap your working', d: 'Photograph your handwritten solution, or type it, or pick a chapter question.', mood: 'idle' as TikoMood, c: 'from-violet-500 to-violet-700' },
              { icon: Search, t: 'See the first broken step', d: 'SymPy checks each line. TIKO circles the exact step and names the misconception.', mood: 'mistake' as TikoMood, c: 'from-coral-400 to-coral-600' },
              { icon: Target, t: 'Fix it yourself', d: 'Progressive hints, visual explanations, then a trap question to lock it in.', mood: 'celebrating' as TikoMood, c: 'from-mint-400 to-mint-600' },
            ].map((s, i) => (
              <motion.div key={s.t} {...fade} transition={{ ...fade.transition, delay: i * 0.12 }} className="card relative p-6 text-center">
                <span className={`relative mx-auto grid h-24 w-24 place-items-center rounded-[1.8rem] bg-gradient-to-br text-white shadow-[var(--shadow-glow)] ${s.c}`}>
                  <s.icon size={34} /><span className="absolute -right-2 -top-2 grid h-8 w-8 place-items-center rounded-full bg-surface border border-subtle font-display font-extrabold text-ink shadow">{i + 1}</span>
                </span>
                <h3 className="mt-5 text-xl font-bold">{s.t}</h3>
                <p className="mt-2 text-[15px] font-semibold text-secondary">{s.d}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ================= SMART NOTES SPOTLIGHT ================= */}
      <section id="notes" className="mx-auto max-w-7xl px-5 py-20">
        <div className="surface-hero grid items-center gap-10 px-6 py-12 sm:px-12 lg:grid-cols-2">
          <div className="orb right-1/4 top-0 h-64 w-64 bg-mint-300/30" />
          <motion.div {...fade} className="relative">
            <span className="chip bg-white/15 ring-1 ring-white/25"><Sparkles size={13} /> New · Smart Notes</span>
            <h2 className="mt-4 text-3xl font-extrabold leading-tight sm:text-5xl">Your chapter PDF,<br /><span className="text-sun-300">turned into a study kit.</span></h2>
            <p className="mt-4 max-w-lg text-lg font-semibold text-white/80">Upload school notes or a textbook chapter. TIKO reads the real text and builds revision material from it, and only from it.</p>
            <ul className="mt-6 grid max-w-lg grid-cols-2 gap-2.5 text-sm font-bold">
              {[[BookOpen, 'Simple summary'], [Sigma, 'Formula sheet'], [ListChecks, 'Important questions'], [CheckCircle2, 'Practice quiz'], [Layers, 'Flashcards'], [MessageCircle, 'Ask TIKO about it']].map(([I, l]) => {
                const Icon = I as typeof Sigma
                return <li key={l as string} className="flex items-center gap-2 rounded-xl bg-white/12 px-3 py-2.5 ring-1 ring-white/15"><Icon size={16} className="text-sun-300" />{l as string}</li>
              })}
            </ul>
            <Link to={user ? '/app/notes' : '/register'} className="btn-white mt-8">Try Smart Notes <ArrowRight size={17} /></Link>
          </motion.div>
          <motion.div {...fade} className="relative mx-auto w-full max-w-md">
            <div className="relative rotate-2 rounded-[1.8rem] bg-white p-5 text-ink shadow-2xl">
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-coral-100 text-coral-600"><FileText size={20} /></span>
                <div><div className="font-bold">Chapter 4 · Quadratic Equations.pdf</div><div className="text-xs font-semibold text-muted">Example document</div></div>
              </div>
              <div className="mt-4 flip">
                <div className="rounded-3xl bg-gradient-to-br from-sky-500 to-violet-600 p-6 text-center text-white">
                  <span className="chip bg-white/20">Formula</span>
                  <div className="mt-4 math text-xl">x = (−b ± √(b² − 4ac)) / 2a</div>
                  <div className="mt-3 text-sm font-semibold text-white/80">Use it when factorising is hard</div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                {[['9', 'Concepts'], ['8', 'Quiz Qs'], ['14', 'Cards']].map(([v, l]) => <div key={l} className="rounded-xl bg-paper py-2"><div className="font-display font-extrabold">{v}</div><div className="text-[10px] font-bold uppercase text-muted">{l}</div></div>)}
              </div>
            </div>
            <div className="absolute -bottom-12 -left-10 hidden sm:block"><Tiko mood="analysing" size={130} /></div>
          </motion.div>
        </div>
      </section>

      {/* ================= MEET TIKO ================= */}
      <section id="tiko" className="mx-auto max-w-6xl px-5 py-20">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <motion.div {...fade} className="relative flex justify-center">
            <div className="absolute inset-10 rounded-full bg-gradient-to-br from-violet-200 via-sky-100 to-sun-100 blur-2xl" />
            <div className="relative"><Tiko mood={MOODS[mood].mood} size={280} orbit /></div>
            <motion.div key={mood} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-2xl px-4 py-2.5 text-sm font-bold">“{MOODS[mood].line}”</motion.div>
          </motion.div>
          <motion.div {...fade}>
            <Kicker className="!justify-start">Meet TIKO</Kicker>
            <h2 className="mt-3 text-3xl font-extrabold sm:text-5xl">A study buddy who never just gives you the answer.</h2>
            <p className="mt-4 text-lg font-semibold text-secondary">TIKO reads your working, spots the slip, and nudges you with just enough help to fix it yourself, in English, Hinglish, हिन्दी or ಕನ್ನಡ.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              {MOODS.map((m, i) => (
                <button key={m.mood} onClick={() => setMood(i)} className={`chip !px-4 !py-2 text-sm cursor-pointer transition ${i === mood ? 'bg-gradient-to-r from-[var(--brand-fill)] to-[var(--interactive)] text-white shadow-md' : 'bg-surface text-secondary ring-1 ring-[var(--border-subtle)] hover:ring-[var(--border-strong)]'}`}>{m.label}</button>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* ================= EVALUATOR + CTA ================= */}
      <section className="mx-auto max-w-6xl px-5 pb-24">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-[1fr_1.4fr]">
          <motion.div {...fade} className="card p-7">
            <Kicker className="!justify-start">For evaluators</Kicker>
            <h3 className="mt-3 text-2xl font-extrabold">Student A / B demo</h3>
            <p className="mt-2 font-semibold text-secondary">See how Velocity adapts to two different students on the same problem. No account needed.</p>
            <Link to="/evaluator" className="btn-soft mt-6">Open the demo <ArrowRight size={16} /></Link>
          </motion.div>
          <motion.div {...fade} className="relative overflow-hidden rounded-[2rem] tint-sun border border-sun-200 p-7">
            <div className="absolute -right-4 -bottom-6"><Tiko mood="celebrating" size={150} /></div>
            <h3 className="max-w-sm text-3xl font-extrabold">Stop losing marks to the same mistake.</h3>
            <p className="mt-2 max-w-sm font-semibold text-secondary">Free for students. Real maths checking, nothing made up.</p>
            <Link to={start} className="btn-primary mt-6 !px-7">{user ? 'Go to dashboard' : 'Create my free account'} <ArrowRight size={17} /></Link>
          </motion.div>
        </div>
      </section>

      <footer className="border-t border-subtle bg-surface/60 py-8 px-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 text-sm font-semibold text-muted">
          <span className="flex items-center gap-2"><Tiko mood="idle" size={26} still /> Velocity · Learn smarter. Think faster. Go further.</span>
          <span>Every mathematical step verified with SymPy</span>
        </div>
      </footer>
    </div>
  )
}
