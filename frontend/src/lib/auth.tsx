// Authentication state. The session itself lives in an HttpOnly cookie the browser
// sends automatically; this context only mirrors *who* is logged in.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { AUTH_LOST_EVENT, authApi, type ProfileUpdate, type User } from './api'

interface AuthCtx {
  user: User | null
  loading: boolean
  login: (email: string, password: string, remember: boolean) => Promise<User>
  register: (b: { full_name: string; email: string; password: string; confirm_password: string; remember: boolean }) => Promise<User>
  logout: () => Promise<void>
  updateProfile: (b: ProfileUpdate) => Promise<User>
}

const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    authApi.me().then(r => setUser(r.user)).catch(() => setUser(null)).finally(() => setLoading(false))
    const lost = () => setUser(null)
    window.addEventListener(AUTH_LOST_EVENT, lost)
    return () => window.removeEventListener(AUTH_LOST_EVENT, lost)
  }, [])

  const login = useCallback(async (email: string, password: string, remember: boolean) => {
    const { user } = await authApi.login({ email, password, remember })
    setUser(user)
    return user
  }, [])
  const register = useCallback(async (b: Parameters<AuthCtx['register']>[0]) => {
    const { user } = await authApi.register(b)
    setUser(user)
    return user
  }, [])
  const logout = useCallback(async () => {
    try { await authApi.logout() } finally { setUser(null) }
  }, [])
  const updateProfile = useCallback(async (b: Parameters<AuthCtx['updateProfile']>[0]) => {
    const { user } = await authApi.updateProfile(b)
    setUser(user)
    return user
  }, [])

  const value = useMemo(() => ({ user, loading, login, register, logout, updateProfile }),
    [user, loading, login, register, logout, updateProfile])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth outside AuthProvider')
  return c
}
