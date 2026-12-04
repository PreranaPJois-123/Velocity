// Test environment: jsdom + Testing Library matchers, plus the browser APIs jsdom lacks.
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

function installMatchMedia(dark = false) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query.includes('prefers-color-scheme: dark') ? dark : false,
      media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {},
      addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    }),
  })
}
;(globalThis as { setSystemDark?: (d: boolean) => void }).setSystemDark = installMatchMedia

beforeEach(() => {
  installMatchMedia(false)
  localStorage.clear()
  document.documentElement.className = ''
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  // framer-motion and lazy content use these in the browser
  globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } root = null; rootMargin = ''; thresholds = [] } as unknown as typeof IntersectionObserver
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
})

afterEach(() => cleanup())
