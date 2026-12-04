/** Skeleton shown while a lazily-loaded page downloads. Kept dependency-free so the entry chunk stays tiny. */
export function PageLoader() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading page" className="space-y-5">
      <div className="h-40 rounded-[2rem] shimmer" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map(i => <div key={i} className="h-24 rounded-[1.5rem] shimmer" />)}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  )
}
