// App-wide state: the session language, AI availability, and which area we're in
// (the student app under /app, or the evaluator-only demo under /evaluator).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, type Lang } from './api'
import { useAuth } from './auth'

export const LANGS: Record<Lang, { label: string; speech: string; native: string }> = {
  en: { label: 'English', speech: 'en-IN', native: 'English' },
  hinglish: { label: 'Hinglish', speech: 'en-IN', native: 'Hinglish' },
  hi: { label: 'हिन्दी', speech: 'hi-IN', native: 'Hindi' },
  kn: { label: 'ಕನ್ನಡ', speech: 'kn-IN', native: 'Kannada' },
}

interface Ctx {
  language: Lang; setLanguage: (l: Lang) => void
  aiAvailable: boolean | null; serverUp: boolean | null
  refreshKey: number; bump: () => void
}

const AppCtx = createContext<Ctx | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const { user, updateProfile } = useAuth()
  // Logged in: the language preference is stored on the account. Evaluator demo: kept in memory.
  const [guestLang, setGuestLang] = useState<Lang>('en')
  const [aiAvailable, setAi] = useState<boolean | null>(null)
  const [serverUp, setUp] = useState<boolean | null>(null)
  const [refreshKey, setRefresh] = useState(0)

  useEffect(() => {
    api.health().then(h => { setAi(h.ai_available); setUp(true) }).catch(() => { setAi(false); setUp(false) })
  }, [])

  const language: Lang = user?.language ?? guestLang
  const setLanguage = useCallback((l: Lang) => {
    if (user) updateProfile({ language: l }).catch(() => { /* keep previous */ })
    else setGuestLang(l)
  }, [user, updateProfile])
  const bump = useCallback(() => setRefresh(k => k + 1), [])
  const value = useMemo<Ctx>(() => ({ language, aiAvailable, serverUp, refreshKey, setLanguage, bump }),
    [language, aiAvailable, serverUp, refreshKey, setLanguage, bump])
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}

export function useApp() {
  const c = useContext(AppCtx)
  if (!c) throw new Error('useApp outside AppProvider')
  return c
}

// ---------------------------------------------------------------- area (student app vs evaluator demo)

export interface Area { base: '/app' | '/evaluator'; evaluator: boolean }
const AreaCtx = createContext<Area>({ base: '/app', evaluator: false })
export const AreaProvider = AreaCtx.Provider
export const useArea = () => useContext(AreaCtx)
