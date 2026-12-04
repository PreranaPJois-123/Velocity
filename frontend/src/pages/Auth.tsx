import { useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, LogIn, MailCheck, UserPlus } from 'lucide-react'
import { AuthLayout, Field, FormAlert, PasswordField } from '../components/auth'
import { EMAIL_RE, passwordProblem } from '../lib/validation'
import { authApi } from '../lib/api'
import { useAuth } from '../lib/auth'

// ---------------------------------------------------------------- login

export function Login() {
  const { login } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const notice = (loc.state as { notice?: string } | null)?.notice

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (!email.trim() || !password) return setErr('Please enter your email and password.')
    setBusy(true)
    try {
      const u = await login(email.trim(), password, remember)
      const from = (loc.state as { from?: string } | null)?.from
      nav(!u.onboarded ? '/welcome' : from && from.startsWith('/app') ? from : '/app', { replace: true })
    } catch (e) {
      setErr((e as Error).message); setBusy(false)
    }
  }

  return (
    <AuthLayout mood="encouraging" headline="Welcome back, detective!" sub="Pick up right where you left off — your notebooks, Red Pen clues and chapter progress are waiting.">
      <h2 className="text-2xl font-bold text-ink">Log in to Velocity</h2>
      <p className="mt-1 text-sm font-semibold text-muted">
        New here? <Link to="/register" className="text-violet-600 font-bold hover:underline">Create a free account</Link>
      </p>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        {notice && <FormAlert tone="success">{notice}</FormAlert>}
        {err && <FormAlert>{err}</FormAlert>}
        <Field label="Email address" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required autoFocus />
        <PasswordField label="Password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Your password" required />
        <div className="flex items-center justify-between text-sm font-bold">
          <label className="flex cursor-pointer items-center gap-2 text-secondary">
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="h-4 w-4 accent-violet-600 rounded" /> Remember me
          </label>
          <Link to="/forgot-password" className="text-violet-600 hover:underline">Forgot password?</Link>
        </div>
        <button disabled={busy} className="btn-primary w-full py-3.5">
          {busy ? 'Logging in…' : <><LogIn size={18} /> Log in</>}
        </button>
      </form>
    </AuthLayout>
  )
}

// ---------------------------------------------------------------- register

export function Register() {
  const { register } = useAuth()
  const nav = useNavigate()
  const [f, setF] = useState({ full_name: '', email: '', password: '', confirm_password: '' })
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: ChangeEvent<HTMLInputElement>) => setF(v => ({ ...v, [k]: e.target.value }))
  const blur = (k: string) => () => setTouched(t => ({ ...t, [k]: true }))

  const problems = {
    full_name: f.full_name.trim().length < 2 ? 'Please enter your full name.' : null,
    email: !EMAIL_RE.test(f.email.trim()) ? 'Please enter a valid email address.' : null,
    password: passwordProblem(f.password),
    confirm_password: f.confirm_password !== f.password || !f.confirm_password ? 'Passwords do not match.' : null,
  }
  const show = (k: keyof typeof problems) => (touched[k] ? problems[k] : null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    setTouched({ full_name: true, email: true, password: true, confirm_password: true })
    if (Object.values(problems).some(Boolean)) return
    setBusy(true)
    try {
      await register({ ...f, full_name: f.full_name.trim(), email: f.email.trim(), remember: true })
      nav('/welcome', { replace: true })
    } catch (e) {
      setErr((e as Error).message); setBusy(false)
    }
  }

  return (
    <AuthLayout mood="celebrating" headline="Hi! I’m TIKO, your maths detective." sub="Create your free student account and I’ll pinpoint the exact step where your thinking broke — and coach you to fix it.">
      <h2 className="text-2xl font-bold text-ink">Create your student account</h2>
      <p className="mt-1 text-sm font-semibold text-muted">
        Already have one? <Link to="/login" className="text-violet-600 font-bold hover:underline">Log in</Link>
      </p>
      <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
        {err && <FormAlert>{err}{err.includes('already exists') && <> <Link to="/login" className="underline">Log in</Link></>}</FormAlert>}
        <Field label="Full name" autoComplete="name" value={f.full_name} onChange={set('full_name')} onBlur={blur('full_name')} error={show('full_name')} placeholder="e.g. Asha Rao" maxLength={80} autoFocus />
        <Field label="Email address" type="email" autoComplete="email" value={f.email} onChange={set('email')} onBlur={blur('email')} error={show('email')} placeholder="you@example.com" />
        <PasswordField label="Password" autoComplete="new-password" value={f.password} onChange={set('password')} onBlur={blur('password')} error={show('password')} hint="At least 8 characters, with a letter and a number." />
        <PasswordField label="Confirm password" autoComplete="new-password" value={f.confirm_password} onChange={set('confirm_password')} onBlur={blur('confirm_password')} error={show('confirm_password')} />
        <button disabled={busy} className="btn-primary w-full py-3.5">
          {busy ? 'Creating your account…' : <><UserPlus size={18} /> Create free account</>}
        </button>
        <p className="text-center text-xs font-semibold text-muted">Your password is stored only as a secure one-way hash.</p>
      </form>
    </AuthLayout>
  )
}

// ---------------------------------------------------------------- forgot password

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (!EMAIL_RE.test(email.trim())) return setErr('Please enter a valid email address.')
    setBusy(true)
    try { setSent((await authApi.forgot(email.trim())).message) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <AuthLayout mood="thinking" headline="Forgot your password?" sub="It happens to the best detectives. I’ll send you a link to choose a new one.">
      <h2 className="text-2xl font-bold text-ink">Reset your password</h2>
      {sent ? (
        <div className="mt-6 space-y-4">
          <div className="grid place-items-center rounded-2xl bg-violet-50 border border-violet-100 p-5 text-violet-700"><MailCheck size={36} /></div>
          <FormAlert tone="success">{sent}</FormAlert>
          <Link to="/login" className="btn-soft w-full"><ArrowLeft size={18} /> Back to log in</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          <p className="text-sm font-semibold text-secondary">Enter the email you registered with.</p>
          {err && <FormAlert>{err}</FormAlert>}
          <Field label="Email address" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" autoFocus />
          <button disabled={busy} className="btn-primary w-full py-3.5">{busy ? 'Sending…' : 'Send reset link'}</button>
          <Link to="/login" className="block text-center text-sm font-bold text-violet-600 hover:underline">Back to log in</Link>
        </form>
      )}
    </AuthLayout>
  )
}

// ---------------------------------------------------------------- reset password (from the emailed link)

export function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const nav = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    const p = passwordProblem(password)
    if (p) return setErr(p)
    if (password !== confirm) return setErr('Passwords do not match.')
    setBusy(true)
    try {
      const r = await authApi.reset({ token, password, confirm_password: confirm })
      nav('/login', { replace: true, state: { notice: r.message } })
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }

  return (
    <AuthLayout mood="explaining" headline="Choose a new password" sub="Once it’s changed, you’ll be signed out everywhere for safety.">
      <h2 className="text-2xl font-bold text-ink">New password</h2>
      {!token ? (
        <div className="mt-6 space-y-4">
          <FormAlert>This reset link is incomplete. Please request a new one.</FormAlert>
          <Link to="/forgot-password" className="btn-primary w-full">Request a new link</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          {err && <FormAlert>{err}{err.includes('expired') && <> <Link to="/forgot-password" className="underline">Request a new link</Link></>}</FormAlert>}
          <PasswordField label="New password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} hint="At least 8 characters, with a letter and a number." autoFocus />
          <PasswordField label="Confirm new password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} />
          <button disabled={busy} className="btn-primary w-full py-3.5">{busy ? 'Saving…' : 'Update password'}</button>
        </form>
      )}
    </AuthLayout>
  )
}
