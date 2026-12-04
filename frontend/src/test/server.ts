// A tiny fetch mock for the Velocity API. Tests declare routes as "METHOD /path";
// anything not declared fails loudly, and anything outside /api (for example Gemini) is refused.
import { vi } from 'vitest'
import me from './fixtures/me.json'
import progress from './fixtures/progress.json'
import notes from './fixtures/notes.json'
import dna from './fixtures/dna.json'
import health from './fixtures/health.json'

export type Reply = { status?: number; body?: unknown } | ((init: RequestInit & { json?: unknown }) => { status?: number; body?: unknown } | Promise<{ status?: number; body?: unknown }>)
export interface Call { method: string; path: string; headers: Record<string, string>; json?: unknown }

/** Real responses recorded from the backend for a brand-new student (see fixtures/). */
export const fixtures = { me, progress, notes, dna, health }

/** Routes a freshly-registered, onboarded student would see. */
export const loggedInRoutes = (): Record<string, Reply> => ({
  'GET /api/auth/me': { body: structuredClone(me) },
  'GET /api/health': { body: structuredClone(health) },
  'GET /api/me/progress': { body: structuredClone(progress) },
  'GET /api/notes': { body: structuredClone(notes) },
  'GET /api/me/dna': { body: structuredClone(dna) },
})

export const guestRoutes = (): Record<string, Reply> => ({
  'GET /api/auth/me': { status: 401, body: { detail: 'Not logged in.' } },
  'GET /api/health': { body: structuredClone(health) },
})

export function mockApi(routes: Record<string, Reply>) {
  const calls: Call[] = []
  const unexpected: string[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.toString(), 'http://localhost')
    const method = (init.method ?? 'GET').toUpperCase()
    if (!url.pathname.startsWith('/api/') || /generativelanguage|gemini/i.test(url.href)) {
      throw new Error(`Test tried to reach a non-API URL: ${url.href}`)
    }
    const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>))
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
    calls.push({ method, path: url.pathname, headers, json: body })
    const r = routes[`${method} ${url.pathname}`]
    if (!r) { unexpected.push(`${method} ${url.pathname}`); return new Response(JSON.stringify({ detail: 'not mocked' }), { status: 404 }) }
    const { status = 200, body: out = {} } = typeof r === 'function' ? await r({ ...init, json: body }) : r
    return new Response(JSON.stringify(out), { status, headers: { 'Content-Type': 'application/json' } })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { calls, unexpected, fetchMock }
}
