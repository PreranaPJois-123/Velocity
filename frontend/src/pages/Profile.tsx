import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, Save } from 'lucide-react'
import { Field, FormAlert } from '../components/auth'
import { PageTitle } from '../components/ui'
import { LANGS } from '../lib/app'
import { useAuth } from '../lib/auth'
import type { Lang } from '../lib/api'

export default function Profile() {
  const { user, updateProfile, logout } = useAuth()
  const nav = useNavigate()
  const [name, setName] = useState(user?.full_name ?? '')
  const [lang, setLang] = useState<Lang>(user?.language ?? 'en')
  const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  if (!user) return null

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setMsg(null)
    if (name.trim().length < 2) return setMsg({ tone: 'error', text: 'Please enter your full name.' })
    setBusy(true)
    try { await updateProfile({ full_name: name.trim(), language: lang }); setMsg({ tone: 'success', text: 'Profile saved.' }) }
    catch (e) { setMsg({ tone: 'error', text: (e as Error).message }) } finally { setBusy(false) }
  }
  const signOut = async () => { await logout(); nav('/login', { replace: true }) }

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle kicker="Account" mood="idle" title="My profile" sub={`Member since ${new Date(user.created * 1000).toLocaleDateString([], { dateStyle: 'long' })}`} />
      <form onSubmit={save} className="card space-y-5 p-6 sm:p-8">
        <div className="flex items-center gap-4 pb-2 border-b border-slate-border/70">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-[var(--brand-fill)] to-[var(--interactive-fill)] font-display text-2xl font-bold text-white shadow-sm">
            {user.full_name[0]?.toUpperCase()}
          </span>
          <div className="min-w-0">
            <div className="truncate text-lg font-bold text-ink">{user.full_name}</div>
            <div className="truncate text-sm font-semibold text-muted">{user.email}</div>
          </div>
        </div>
        {msg && <FormAlert tone={msg.tone}>{msg.text}</FormAlert>}
        <Field label="Full name" value={name} onChange={e => setName(e.target.value)} maxLength={80} autoComplete="name" />
        <Field label="Email address" value={user.email} disabled hint="Your email is your login and can’t be changed here." />
        <div>
          <label htmlFor="pref-lang" className="mb-1.5 block text-sm font-bold text-secondary">Preferred tutoring language</label>
          <select
            id="pref-lang"
            value={lang}
            onChange={e => setLang(e.target.value as Lang)}
            className="w-full rounded-2xl border-2 border-slate-border bg-white px-4 py-3 font-semibold outline-none focus:border-violet-500 focus:ring-4 focus:ring-violet-100"
          >
            {(Object.keys(LANGS) as Lang[]).map(k => (
              <option key={k} value={k}>
                {LANGS[k].label}{LANGS[k].label !== LANGS[k].native ? ` (${LANGS[k].native})` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          <button disabled={busy} className="btn-primary"><Save size={18} /> {busy ? 'Saving…' : 'Save changes'}</button>
          <button type="button" onClick={signOut} className="btn-ghost ml-auto text-coral-600 border-coral-100 hover:bg-coral-50"><LogOut size={18} /> Log out</button>
        </div>
      </form>
    </div>
  )
}
