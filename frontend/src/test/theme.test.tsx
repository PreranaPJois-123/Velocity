/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link } from 'react-router-dom'
import { ThemeToggle } from '../components/controls'
import { Providers, renderAt, Route } from './render'
import { fixtures, guestRoutes, mockApi } from './server'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// The real stylesheet (Vitest's css:false would blank a CSS import, so read it from disk).
const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8')
const setSystemDark = (globalThis as unknown as { setSystemDark: (d: boolean) => void }).setSystemDark
const html = document.documentElement
const renderToggle = () => render(<Providers><ThemeToggle /></Providers>)

describe('Theme system', () => {
  it('uses light mode by default when the system is light', async () => {
    mockApi(guestRoutes())
    renderToggle()
    expect(await screen.findByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument()
    expect(html).not.toHaveClass('dark')
  })

  it('follows a dark system preference', async () => {
    setSystemDark(true)
    mockApi(guestRoutes())
    renderToggle()
    expect(await screen.findByRole('button', { name: 'Switch to light mode' })).toBeInTheDocument()
    expect(html).toHaveClass('dark')
  })

  it('switches between dark and light mode', async () => {
    mockApi(guestRoutes())
    renderToggle()
    await userEvent.click(await screen.findByRole('button', { name: 'Switch to dark mode' }))
    expect(html).toHaveClass('dark')
    await userEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }))
    expect(html).not.toHaveClass('dark')
  })

  it('remembers the choice on this device across visits', async () => {
    mockApi(guestRoutes())
    const first = renderToggle()
    await userEvent.click(await screen.findByRole('button', { name: 'Switch to dark mode' }))
    expect(localStorage.getItem('velocity-theme')).toBe('dark')
    first.unmount()
    html.className = ''
    renderToggle()
    expect(await screen.findByRole('button', { name: 'Switch to light mode' })).toBeInTheDocument()
    expect(html).toHaveClass('dark')
  })

  it('applies and saves the theme on a logged-in account', async () => {
    const me = structuredClone(fixtures.me); me.user.prefs.theme = 'dark'
    const api = mockApi({
      'GET /api/auth/me': { body: me },
      'GET /api/health': { body: fixtures.health },
      'PATCH /api/me': ({ json }) => ({ body: { user: { ...me.user, prefs: { ...me.user.prefs, ...(json as { prefs: object }).prefs } } } }),
    })
    renderToggle()
    await waitFor(() => expect(html).toHaveClass('dark'))
    await userEvent.click(screen.getByRole('button', { name: 'Switch to light mode' }))
    await waitFor(() => expect(html).not.toHaveClass('dark'))
    expect(api.calls.find(c => c.method === 'PATCH')?.json).toEqual({ prefs: { theme: 'light' } })
  })

  it('keeps the selected theme across route changes', async () => {
    mockApi(guestRoutes())
    renderAt('/a', (
      <>
        <Route path="/a" element={<div><ThemeToggle /><Link to="/b">Next route</Link></div>} />
        <Route path="/b" element={<div><h1>Route B</h1><ThemeToggle /></div>} />
      </>
    ))
    await userEvent.click(await screen.findByRole('button', { name: 'Switch to dark mode' }))
    expect(html).toHaveClass('dark')
    await userEvent.click(screen.getByRole('link', { name: 'Next route' }))
    expect(await screen.findByRole('heading', { name: 'Route B' })).toBeInTheDocument()
    expect(html).toHaveClass('dark')
    expect(screen.getByRole('button', { name: 'Switch to light mode' })).toBeInTheDocument()
  })
})

// ---- design tokens, read from the real stylesheet --------------------------------------------

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`)
  expect(start, `${selector} block in index.css`).toBeGreaterThan(-1)
  const body = css.slice(start, css.indexOf('\n}', start))
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]))
}
const light = block(':root')
const dark = block('.dark')

function luminance(hex: string) {
  const v = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}

const SEMANTIC = ['app-background', 'sidebar-background', 'surface-primary', 'surface-secondary', 'surface-elevated', 'surface-hover',
  'border-subtle', 'text-primary', 'text-secondary', 'text-muted', 'brand-primary', 'brand-secondary',
  'accent-highlight', 'accent-success', 'accent-warning', 'accent-error']

describe('Design tokens', () => {
  it.each(SEMANTIC)('--%s is defined for light mode and redefined for dark mode', name => {
    expect(light[name]).toMatch(/^#[0-9A-Fa-f]{6}$/)
    expect(dark[name]).toMatch(/^#[0-9A-Fa-f]{6}$/)
  })

  it('swaps surfaces and text between themes (dark text on light, light text on dark)', () => {
    for (const name of ['app-background', 'surface-primary', 'text-primary', 'text-secondary', 'text-muted']) {
      expect(dark[name].toLowerCase()).not.toBe(light[name].toLowerCase())
    }
    expect(luminance(light['surface-primary'])).toBeGreaterThan(luminance(light['text-primary']))
    expect(luminance(dark['surface-primary'])).toBeLessThan(luminance(dark['text-primary']))
  })

  const surfaces = ['app-background', 'surface-primary', 'surface-secondary', 'surface-elevated', 'surface-hover'] as const
  const texts = ['text-primary', 'text-secondary', 'text-muted', 'brand-text', 'interactive-text', 'success-text', 'warning-text', 'error-text', 'highlight-text'] as const
  for (const [theme, t] of [['light', light], ['dark', dark]] as const) {
    it(`${theme}: every text token meets WCAG AA (4.5:1) on every surface`, () => {
      const failures: string[] = []
      for (const s of surfaces) for (const x of texts) {
        const r = contrast(t[x], t[s])
        if (r < 4.5) failures.push(`${x} on ${s}: ${r.toFixed(2)}`)
      }
      expect(failures).toEqual([])
    })
    it(`${theme}: borders and focus-visible indicators are distinguishable`, () => {
      expect(contrast(t['border-strong'], t['surface-primary'])).toBeGreaterThan(1.2)
      expect(contrast(t['brand-primary'], t['surface-primary'])).toBeGreaterThanOrEqual(3)
      expect(contrast(t['accent-error'], t['surface-primary'])).toBeGreaterThanOrEqual(3)
    })
    it(`${theme}: white text meets WCAG AA (4.5:1) on solid action fills`, () => {
      expect(contrast('#FFFFFF', t['brand-fill'])).toBeGreaterThanOrEqual(4.5)
      expect(contrast('#FFFFFF', t['interactive-fill'])).toBeGreaterThanOrEqual(4.5)
      expect(contrast('#FFFFFF', t['error-fill'])).toBeGreaterThanOrEqual(4.5)
    })
  }
})
