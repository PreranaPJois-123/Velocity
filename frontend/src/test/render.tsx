// Renders UI inside the same providers the real app uses (App.tsx), on an in-memory router.
import type { ReactElement, ReactNode } from 'react'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from '../lib/auth'
import { ThemeProvider } from '../lib/theme'
import { AppProvider } from '../lib/app'

/** Shows the current path so tests can assert navigation the way a user would see it. */
export function LocationProbe() {
  const loc = useLocation()
  return <div data-testid="location">{loc.pathname}</div>
}

export function Providers({ children }: { children: ReactNode }) {
  return <AuthProvider><ThemeProvider><AppProvider>{children}</AppProvider></ThemeProvider></AuthProvider>
}

export function renderAt(path: string, routes: ReactElement) {
  return render(
    <Providers>
      <MemoryRouter initialEntries={[path]}>
        <Routes>{routes}</Routes>
        <LocationProbe />
      </MemoryRouter>
    </Providers>,
  )
}

export { Route }
