import { Link } from 'react-router-dom'
import Tiko from './Tiko'

/** The Velocity wordmark: TIKO in a badge, a speed-streak, and the name. */
export function Wordmark({ to = '/', sub, size = 'md' }: { to?: string; sub?: string; size?: 'sm' | 'md' }) {
  const big = size === 'md'
  return (
    <Link to={to} className="group flex items-center gap-2.5 shrink-0" aria-label="Velocity home">
      <span className={`relative grid place-items-center rounded-2xl bg-violet-50 ring-1 ring-violet-200/80 ${big ? 'h-10 w-10' : 'h-9 w-9'}`}>
        <Tiko mood="idle" size={big ? 34 : 30} still />
      </span>
      <span className="leading-none">
        <span className={`flex items-center font-display font-extrabold tracking-tight ${big ? 'text-[21px]' : 'text-[19px]'}`}>
          <svg viewBox="0 0 22 14" className="mr-1 h-3.5 w-5 transition-transform group-hover:translate-x-0.5" aria-hidden>
            <path d="M1 3h9M4 7h11M1 11h8" stroke="url(#vg)" strokeWidth="2.4" strokeLinecap="round" />
            <defs><linearGradient id="vg" x1="0" x2="1"><stop offset="0" stopColor="var(--accent-highlight)" /><stop offset="1" stopColor="var(--brand-primary)" /></linearGradient></defs>
          </svg>
          <span className="text-gradient">Velocity</span>
        </span>
        {sub && <span className="mt-1 hidden sm:block text-[10px] font-extrabold uppercase tracking-[0.14em] text-muted">{sub}</span>}
      </span>
    </Link>
  )
}

export const TAGLINE = 'Learn smarter. Think faster. Go further.'
