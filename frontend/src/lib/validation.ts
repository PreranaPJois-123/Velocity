// Client-side mirrors of the server auth validation rules (the server always re-checks).
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function passwordProblem(p: string): string | null {
  if (p.length < 8) return 'At least 8 characters.'
  if (p.length > 128) return 'At most 128 characters.'
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Include at least one letter and one number.'
  return null
}
