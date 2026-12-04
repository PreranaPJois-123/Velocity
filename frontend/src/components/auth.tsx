import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Eye, EyeOff, ShieldCheck, Sparkles } from 'lucide-react'
import Tiko, { type TikoMood } from './Tiko'
import { Wordmark } from './Brand'
import { ThemeToggle } from './controls'
import { useAuth } from '../lib/auth'

export function Brand() {
  return <Wordmark sub="Learn smarter. Think faster. Go further." />
}

/** Two-panel auth page: TIKO on the brand hero surface on the left, clean form card on the right. */
export function AuthLayout({ mood, headline, sub, children }: { mood: TikoMood; headline: string; sub: string; children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-4">
        <Brand />
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link to="/evaluator" className="text-xs sm:text-sm font-bold text-secondary hover:text-ink transition">
            Evaluator Demo →
          </Link>
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 px-5 pb-14 pt-2 lg:grid-cols-12 lg:gap-12">
        <div className="hidden lg:block lg:col-span-6">
          <div className="surface-hero !rounded-[2.25rem] p-9">
            <div className="relative">
              <span className="chip bg-white/10 text-sun-300 border border-white/15">
                <Sparkles size={13} /> CBSE Class 10 Maths Detective
              </span>
              <div className="my-5 flex justify-center">
                <Tiko mood={mood} size={220} />
              </div>
              <h1 className="text-center font-display text-3xl font-bold leading-tight">{headline}</h1>
              <p className="mx-auto mt-3 max-w-md text-center text-sm font-semibold leading-relaxed text-white/80">{sub}</p>
              <div className="mt-6 flex items-center justify-center gap-2 text-xs font-bold text-white/80">
                <ShieldCheck size={15} className="text-[#6EE7B7]" />
                <span>Every step verified with SymPy · Real progress saved</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="card mx-auto w-full max-w-md p-7 sm:p-9">
            <div className="mb-3 flex justify-center lg:hidden"><Tiko mood={mood} size={105} /></div>
            {children}
          </div>
        </div>
      </main>
    </div>
  )
}

export function Field({ label, error, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null; hint?: string }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold text-secondary">{label}</label>
      <input
        id={id}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-e` : hint ? `${id}-h` : undefined}
        {...props}
        className={`w-full rounded-2xl border-2 bg-surface px-4 py-3 text-[15px] font-semibold text-ink outline-none transition placeholder:text-muted focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-[var(--focus-ring)] disabled:bg-surface-2 disabled:text-muted ${error ? 'border-[var(--accent-error)]' : 'border-subtle'}`}
      />
      {error ? <p id={`${id}-e`} className="mt-1.5 text-xs font-bold text-[var(--error-text)]">{error}</p>
        : hint ? <p id={`${id}-h`} className="mt-1.5 text-xs font-semibold text-muted">{hint}</p> : null}
    </div>
  )
}

export function PasswordField(props: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null; hint?: string }) {
  const [show, setShow] = useState(false)
  const id = useId()
  const { label, error, hint, ...rest } = props
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold text-secondary">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-e` : hint ? `${id}-h` : undefined}
          {...rest}
          className={`w-full rounded-2xl border-2 bg-surface py-3 pl-4 pr-12 text-[15px] font-semibold text-ink outline-none transition placeholder:text-muted focus:border-[var(--brand-primary)] focus:ring-4 focus:ring-[var(--focus-ring)] ${error ? 'border-[var(--accent-error)]' : 'border-subtle'}`}
        />
        <button
          type="button"
          onClick={() => setShow(s => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          aria-pressed={show}
          className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-xl text-muted hover:bg-hover hover:text-ink cursor-pointer"
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {error ? <p id={`${id}-e`} className="mt-1.5 text-xs font-bold text-[var(--error-text)]">{error}</p>
        : hint ? <p id={`${id}-h`} className="mt-1.5 text-xs font-semibold text-muted">{hint}</p> : null}
    </div>
  )
}

export function FormAlert({ tone = 'error', children }: { tone?: 'error' | 'success'; children: ReactNode }) {
  const ok = tone === 'success'
  return (
    <div role={ok ? 'status' : 'alert'} className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-sm font-bold ${ok ? 'border-mint-100 bg-mint-50 text-mint-600' : 'border-coral-100 bg-coral-50 text-coral-600'}`}>
      {ok ? <CheckCircle2 size={18} className="shrink-0 mt-0.5" /> : <AlertCircle size={18} className="shrink-0 mt-0.5" />}
      <span>{children}</span>
    </div>
  )
}

export function FullPageTiko() {
  return <div className="grid min-h-screen place-items-center"><Tiko mood="thinking" size={140} /></div>
}

/** Only logged-in students get in. New students are sent to the welcome screen first. */
export function RequireAuth({ children, allowNotOnboarded = false }: { children: ReactNode; allowNotOnboarded?: boolean }) {
  const { user, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <FullPageTiko />
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  if (!user.onboarded && !allowNotOnboarded) return <Navigate to="/welcome" replace />
  return <>{children}</>
}

/** Login / register pages bounce logged-in students straight to their dashboard. */
export function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  if (loading) return <FullPageTiko />
  if (user) return <Navigate to={user.onboarded ? '/app' : '/welcome'} replace />
  return <>{children}</>
}
