// Reproducible demo: what each demo student TYPES or CLICKS on sample 01 (2x + 5 = 15).
// Only the student's side is scripted. Every TIKO reaction comes live from the
// backend state machine + SymPy, exactly as it would for a real student.
export type DemoMove =
  | { kind: 'answer'; value: string }
  | { kind: 'action'; value: 'hint' | 'confused'; label: string }

export type DemoScenario = 'notebook' | 'chapter'

export const DEMO_SCRIPTS: Record<'a' | 'b', DemoMove[]> = {
  // Student A — reads clue 1 (the counterexample), fixes the step, passes the trap.
  a: [
    { kind: 'answer', value: '2x = 15 - 5' },
    { kind: 'answer', value: 'x = 5' },
  ],
  // Student B — confused, repeats the same mistake, needs simpler help and a visual,
  // finally fixes it, falls into the first trap, then beats a new one.
  b: [
    { kind: 'action', value: 'confused', label: 'clicks “I’m still confused”' },
    { kind: 'answer', value: '2x = 15 + 5' },
    { kind: 'action', value: 'hint', label: 'asks for another hint' },
    { kind: 'answer', value: '2x = 10' },
    { kind: 'answer', value: 'x = 19' },
    { kind: 'answer', value: 'x = 5' },
  ],
}

// Chapter challenge — CBSE Class 10 · Triangles · Basic Proportionality Theorem.
// Both students submitted "AD/DB = AE/EC → 1.5/3 = 1/EC → EC = 3" (server-side, live SymPy check).
export const CHAPTER_DEMO_SCRIPTS: Record<'a' | 'b', DemoMove[]> = {
  a: [
    { kind: 'answer', value: 'EC = 2' },
    { kind: 'answer', value: 'EC = 4' },
  ],
  b: [
    { kind: 'action', value: 'confused', label: 'clicks “I’m still confused”' },
    { kind: 'answer', value: 'EC = 1/2' },
    { kind: 'action', value: 'hint', label: 'asks for another hint' },
    { kind: 'answer', value: 'EC = 2' },
    { kind: 'answer', value: 'EC = 6' },
    { kind: 'answer', value: 'EC = 6' },
  ],
}

export const scriptFor = (who: 'a' | 'b', scenario: DemoScenario) =>
  scenario === 'chapter' ? CHAPTER_DEMO_SCRIPTS[who] : DEMO_SCRIPTS[who]
