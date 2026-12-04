// Theme (light / dark / system) and reduced-motion, applied app-wide via classes on <html>.
// Saved on the student's account when logged in, and on this device (localStorage) always,
// so the right theme shows before login and on the next visit.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { ThemePref } from './api'
import { useAuth } from './auth'

const KEY = 'velocity-theme'
const MOTION_KEY = 'velocity-reduced-motion'

interface Ctx { theme: ThemePref; resolved: 'light' | 'dark'; setTheme: (t: ThemePref) => void; reducedMotion: boolean; setReducedMotion: (v: boolean) => void }
const ThemeCtx = createContext<Ctx | null>(null)

const systemDark = () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
const stored = (): ThemePref => {
  const v = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user, updateProfile } = useAuth()
  const [local, setLocal] = useState<ThemePref>(stored)
  const [localMotion, setLocalMotion] = useState(() => localStorage.getItem(MOTION_KEY) === '1')
  const [sysDark, setSysDark] = useState(systemDark)

  const theme: ThemePref = user?.prefs?.theme ?? local
  const reducedMotion = user?.prefs?.reduced_motion ?? localMotion
  const resolved = theme === 'system' ? (sysDark ? 'dark' : 'light') : theme

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = () => setSysDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('dark', resolved === 'dark')
    localStorage.setItem(KEY, theme)
  }, [resolved, theme])
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', reducedMotion)
    localStorage.setItem(MOTION_KEY, reducedMotion ? '1' : '0')
  }, [reducedMotion])

  const setTheme = useCallback((t: ThemePref) => {
    setLocal(t)
    localStorage.setItem(KEY, t)
    if (user) updateProfile({ prefs: { theme: t } }).catch(() => { /* keep the local choice */ })
  }, [user, updateProfile])
  const setReducedMotion = useCallback((v: boolean) => {
    setLocalMotion(v)
    if (user) updateProfile({ prefs: { reduced_motion: v } }).catch(() => { /* keep the local choice */ })
  }, [user, updateProfile])

  const value = useMemo(() => ({ theme, resolved, setTheme, reducedMotion, setReducedMotion }),
    [theme, resolved, setTheme, reducedMotion, setReducedMotion])
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>
}

export function useTheme() {
  const c = useContext(ThemeCtx)
  if (!c) throw new Error('useTheme outside ThemeProvider')
  return c
}
