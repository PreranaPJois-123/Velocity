// Small controls shared by the app shell, the landing page and the evaluator demo.
// Kept out of AppShell.tsx so public pages don't download the whole student shell.
import { Languages, Moon, Sun } from 'lucide-react'
import { useTheme } from '../lib/theme'
import { LANGS, useApp } from '../lib/app'
import type { Lang } from '../lib/api'

export function LanguageSelect() {
  const { language, setLanguage } = useApp()
  return (
    <label className="topbar-control flex items-center gap-1.5 px-2.5 py-1.5 text-xs sm:text-sm font-bold text-secondary cursor-pointer">
      <Languages size={15} className="hidden text-muted sm:block" />
      <span className="sr-only">Language</span>
      <select value={language} onChange={e => setLanguage(e.target.value as Lang)} className="bg-transparent outline-none cursor-pointer">
        {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
      </select>
    </label>
  )
}

export function ServerBanner() {
  const { serverUp } = useApp()
  if (serverUp !== false) return null
  return (
    <div className="bg-coral-50 border-b border-coral-100 text-coral-600 text-sm font-bold text-center py-2.5 px-4">
      TIKO can’t reach the Velocity server. Start the backend on port 8000 and refresh.
    </div>
  )
}

export function ThemeToggle() {
  const { resolved, setTheme } = useTheme()
  const dark = resolved === 'dark'
  return (
    <button onClick={() => setTheme(dark ? 'light' : 'dark')} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="topbar-control grid h-9 w-9 place-items-center text-secondary cursor-pointer">
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  )
}
