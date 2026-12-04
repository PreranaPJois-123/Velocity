// Typed client for the Velocity FastAPI backend (formerly TraceBack).
import type { TikoMood } from '../components/Tiko'

export type StepStatus = 'given' | 'correct' | 'first_error' | 'carried' | 'another_error' | 'unreadable' | 'unverified' | 'pending'

export interface ExtractedStep { text: string; bbox: number[] | null; confidence: number; unclear: boolean }
export interface Extraction {
  question_text: string; question_expression: string; problem_type: 'solve' | 'simplify'
  variable: string | null; steps: ExtractedStep[]; source: 'gemini' | 'demo_sidecar' | 'student_edit' | 'typed'
  readable: boolean; notes: string | null
}
export interface AnalysedStep {
  index: number; text: string; status: StepStatus; note: string; rule: string | null; misconception_id: string | null
  branch_id?: string | null; branch_label?: string | null; branches?: string[] | null
}
export interface BranchStep {
  source_index: number; text: string; status: StepStatus; note: string; rule: string | null; misconception_id: string | null
}
export interface MathBranch {
  id: string; label: string; source_index: number; steps: BranchStep[]
  root: string | null; root_verified: boolean | null; root_check: string | null
}
export interface BranchGroup {
  parent_index: number; parent_text: string; split_index: number; source_text: string
  property_name: string; summary: string; branches: MathBranch[]
}
export interface Counterexample {
  assignment: Record<string, string>; prev_left: string; prev_right: string; prev_holds: boolean
  curr_left: string; curr_right: string; curr_holds: boolean; kind: string; summary: string
}
export interface UncertainStep {
  index: number; text: string; reason: string; uncertain_part: string; suggestion: string
}
export interface TeacherExplanation {
  headline: string; overall_summary: string; what_student_wrote: string; why_incorrect: string
  rule_violated: string; correct_step: string; how_to_arrive: string[]; how_to_avoid: string
  concept_title: string; concept_explanation: string; concept_example: string
  mini_practice_prompt: string; mini_practice_answer: string
  harder_practice_prompt?: string | null; harder_practice_answer?: string | null
  simple_steps: string[]; encouragement: string
}
export interface Report {
  status: 'mistake_found' | 'all_correct' | 'needs_clarification'
  steps: AnalysedStep[]; first_error_index: number | null; previous_text: string | null
  misconception_id: string | null; misconception_name: string | null; concept: string | null
  category: string | null; rule: string | null; detail: string | null
  counterexample: Counterexample | null; clarification: string | null; clarify_index: number | null
  note: string | null; solution: string[] | null; branch_groups?: BranchGroup[]
  uncertain_steps?: UncertainStep[]; teacher_explanation?: TeacherExplanation | null
}
export interface HintCard { level: number; title: string; text: string; style: 'standard' | 'simple'; visual: string | null }
export interface TutorTurn {
  phase: 'hinting' | 'retry' | 'trap' | 'mastered' | 'revealed' | 'clarify' | 'all_correct'
  mood: TikoMood; message: string; verdict: string | null; hints: HintCard[]
  trap: { prompt: string; number: number } | null; visual: Visual | null
  xp_gained: number; badges: string[]; solution: string[] | null
  support_level: 'standard' | 'simple'; ai_polished: boolean
}
export type Visual =
  | { type: 'balance'; var: string; value: string; line: string; left: string; right: string; balanced: boolean; caption: string }
  | { type: 'area_square'; a: string; b: string; caption: string }
  | { type: 'area_rect'; outside: string; inside: string[]; caption: string }
  | { type: 'table'; assignment: Record<string, string>; rows: [string, string, boolean][]; caption: string }

export interface PracticeLink { chapter: string; chapter_name: string; topic: string; topic_name: string }
export interface Misconception { id: string; name: string; concept: string; category: string; rule: string; explanation: string; micro_example: string; visual: string; practice: PracticeLink | null }
export interface Session {
  session_id: string; student: string; language: Lang; image_url: string | null; annotated_url: string | null
  extraction: Extraction; report: Report; misconception: Misconception | null; tutor: TutorTurn; demo: boolean
  history: { role: 'tiko' | 'student'; text: string }[]
  practice: SessionPractice | null
}
export interface SessionPractice {
  question_id: string; chapter: string; chapter_name: string; chapter_number: number; topic: string; topic_name: string
  difficulty: Difficulty; difficulty_name: string; prompt: string; names: string[]; table: QTable | null
  finished: boolean; incomplete_note: string | null
}
export interface JobStage { key: string; label: string; state: 'waiting' | 'running' | 'done' | 'skipped' | 'failed'; detail: string | null }
export interface Job { job_id: string; state: 'running' | 'done' | 'failed'; stages: JobStage[]; session_id: string | null; error: string | null; retryable?: boolean }
export interface Sample { id: string; title: string; description: string; tag: string; image: string }
export interface Badge { id: string; name: string; description: string; icon: string; earned: boolean }
export interface ProfileRow { id: string; name: string; concept: string; label: 'Mastered' | 'Improving' | 'Needs practice'; seen: number; corrected: number; mastered: number; progress: number; practice: PracticeLink | null }
export interface Analytics {
  questions_attempted: number; mistakes_found: number; mistakes_corrected: number
  concepts_mastered: number; concepts_practising: number; xp: number; level: number; level_progress: number
  streak: number; weekly: { day: string; date: string; questions: number; corrected: number }[]
  profile: ProfileRow[]; badges: Badge[]
  recent: { id: string; question: string; status: string; chapter: string | null; misconception: string | null; corrected: boolean; mastered: boolean; demo: boolean; created: number }[]
  recommended: { id: string; name: string; concept: string; practice: PracticeLink | null } | null
  chapters_practised: number
  chapters: ({ slug: string; number: number; name: string } & ChapterStats)[]
}
// ---- Challenges: CBSE Class 10 chapters → topics → questions
export type Difficulty = 'foundation' | 'board' | 'advanced'
export interface QTable { headers: string[]; rows: (string | number)[][] }
export interface ChapterStats {
  questions_attempted: number; questions_completed: number; topics_practised: number; mistakes_identified: number
  mistakes_corrected: number; concepts_mastered: number; accuracy: number | null; last_practised: number | null
}
export interface ChapterCard {
  number: number; slug: string; name: string; unit: number; description: string
  topics: { id: string; name: string }[]; question_count: number; progress: ChapterStats
}
export interface Curriculum {
  board: string; class: number; subject: string; syllabus: string; total_questions: number
  units: { number: number; name: string; chapters: ChapterCard[] }[]
  difficulties: Record<Difficulty, string>
  overall: ChapterStats & { chapters_attempted: number }
}
export interface ChapterDetail {
  number: number; slug: string; name: string; unit: number; unit_name: string; description: string
  topics: { id: string; name: string; summary: string; question_count: number; by_difficulty: Record<Difficulty, number>; progress: ChapterStats }[]
  misconceptions: { id: string; name: string; topic: string; topic_name: string; rule: string }[]
  proof_only: string[]; not_in_syllabus: string[]; difficulties: Record<Difficulty, string>; progress: ChapterStats
  recent: { session_id: string; question_id: string; status: string; completed: boolean; updated: number; misconception: string | null }[]
}
export interface PracticeQuestion {
  id: string; chapter: string; topic: string; topic_name: string; difficulty: Difficulty; difficulty_name: string
  prompt: string; names: string[]; table: QTable | null; kind: string; var: string | null; steps_expected: number
  status: 'new' | 'attempted' | 'completed'; attempts: number; last_session: string | null; misconception: string | null
}
export interface QuestionDetail extends PracticeQuestion { chapter_name: string; chapter_number: number; unit_name: string; source: string }

// ---- Smart Notes: uploaded study PDFs → AI notes
export type NoteStatus = 'processing' | 'ready' | 'failed'
export interface NotesContent {
  title: string; subject: string; tags: string[]; summary: string; summary_points: string[]
  sections: { title: string; summary: string; key_points: string[] }[]
  concepts: { name: string; explanation: string; example: string }[]
  formulas: { name: string; formula: string; meaning: string; when_to_use: string }[]
  important_questions: { question: string; answer: string; marks: number }[]
  mcqs: { question: string; options: string[]; answer_index: number; explanation: string }[]
  short_questions: { question: string; answer: string }[]
  flashcards: { front: string; back: string; kind: 'definition' | 'formula' | 'concept' }[]
}
export interface NoteDocSummary {
  id: string; filename: string; size: number; pages: number; status: NoteStatus
  stage: 'extract' | 'ocr' | 'analyse' | null; error: string | null; text_source: 'text' | 'ocr' | 'none' | null
  chars: number; truncated: boolean; created: number; updated: number
  title: string; subject: string | null; tags: string[]
  counts: { concepts: number; formulas: number; important_questions: number; mcqs: number; flashcards: number } | null
}
export interface NoteChat { role: 'student' | 'tiko'; text: string; at: number }
export interface NoteDoc extends NoteDocSummary { notes: NotesContent | null; history: NoteChat[]; file_url: string }
export interface NotesList { documents: NoteDocSummary[]; ai_available: boolean; max_mb: number; max_pages: number }

// ---- AI Solver
export interface SolveStep { title: string; work: string; rule: string; why: string }
export interface SolverResult {
  question: string; topic: string; supported: boolean; unsupported_reason: string
  needs_clarification: boolean; clarification: string; steps: SolveStep[]; final_answer: string; answers: string[]
  check_kind: string; equations: string[]
}
export interface Verification {
  status: 'verified' | 'corrected' | 'unverified'; method: string | null; sympy_answers: string[]; note: string
  checks: { assignment: string; equation: string; left: string; right: string; holds: boolean }[]
}
export interface GuideTurn { role: 'student' | 'tiko'; text: string; verdict?: boolean | null; mood?: TikoMood; finished?: boolean }
export interface SolverSession {
  id: string; source: 'text' | 'image' | 'pdf'; question: string; stage: 'choose' | 'reading' | 'solved' | 'failed'
  choices: { text: string; unclear: boolean }[]; error: string | null; result: SolverResult | null
  verification: Verification | null; guide: GuideTurn[]; created: number
}
export interface SolverHistoryItem { id: string; source: string; question: string; stage: string; verified: string | null; created: number }

// ---- Alternate Universe
export interface UniverseBranch {
  id: string; kind: 'correct' | 'mistake'; title: string; decision: string; misconception: string | null; explanation: string
  steps: string[]; answers: string[]; checks: { value: string; left: string; right: string; holds: boolean }[]
  missing: string[]; verdict: 'valid' | 'wrong' | 'incomplete'
}
export interface Universe { equation: string; input: string; variable: string; solutions: string[]; branches: UniverseBranch[] }
export interface Experiment {
  before: string; after: string; solutions_before: string[]; solutions_after: string[]
  equivalent: boolean; gained: string[]; lost: string[]; why: string
}

// ---- Misconception DNA
export type StrandState = 'not_seen' | 'needs_practice' | 'improving' | 'mastered'
export interface DnaItem { id: string; name: string; concept: string; seen: number; corrected: number; mastered: number; first_seen: number; last_seen: number; recent: number[]; state: StrandState; practice: PracticeLink | null }
export interface Dna {
  sessions: number; mistakes: number
  strands: { id: string; name: string; occurrences: number; corrected: number; fix_rate: number | null; state: StrandState; misconceptions: DnaItem[] }[]
  weeks: { week: string; found: number; corrected: number }[]
  recurring: { id: string; name: string; seen: number; strand: string }[]
  insights: string[]
  recommended: Analytics['recommended']
}

// ---- Admin: AI token usage
export interface UsageGroup { requests: number; tokens: number; input: number; output: number; model?: string; feature?: string }
export interface UsageReport {
  configured: boolean; weekly_budget: number; cap_fraction: number; weekly_cap: number; weekly_used: number; weekly_remaining: number
  weekly_percent: number; alert: 'ok' | 'warning' | 'critical' | 'blocked'; daily_limit: number; daily_used: number
  week_starts: number; week_resets: number; day_resets: number; input_tokens: number; output_tokens: number
  actual_tokens: number; estimated_tokens: number; requests: Record<'done' | 'failed' | 'cached' | 'reserved', number>
  by_model: UsageGroup[]; by_feature: UsageGroup[]
  provider_limits: { model: string; quota_id: string; quota_metric: string | null; quota_value: string | null; retry_until: number | null; observed: number; hits: number; cooling: boolean }[]
  budget_note: string; ai_state: 'ok' | 'no_key' | 'revoked_key' | 'no_budget'; database: string
  storage: { engine: string; provider?: string; pooled_endpoint?: boolean; database_bytes: number; warn_mb: number | null; warning: boolean
    files: { count: number; bytes: number; where: string }; files_share: number | null; tables: { table: string; rows: number; bytes: number | null }[] }
}

export type DemoWho = 'a' | 'b'
export type Lang = 'en' | 'hi' | 'hinglish' | 'kn'

export type ThemePref = 'light' | 'dark' | 'system'
export type SolverMode = 'guide' | 'steps' | 'answer'
export interface Prefs { theme: ThemePref; solver_mode: SolverMode; detail: 'brief' | 'standard' | 'detailed'; hint_size: 'small' | 'normal'; reduced_motion: boolean }
export interface User { id: number; email: string; full_name: string; language: Lang; onboarded: boolean; created: number; prefs: Prefs; is_admin: boolean }
export type ProfileUpdate = Partial<Pick<User, 'full_name' | 'language' | 'onboarded'>> & { prefs?: Partial<Prefs> }

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

// Fired whenever the server says the login is gone (expired, revoked, logged out elsewhere).
export const AUTH_LOST_EVENT = 'tb:auth-lost'

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    // Session lives in an HttpOnly cookie; the custom header is the server's CSRF check.
    res = await fetch(path, { ...init, credentials: 'same-origin', headers: { 'X-Requested-With': 'TraceBack', ...init.headers } })
  } catch {
    throw new ApiError('TIKO can’t reach the Velocity server. Is the backend running on port 8000?', 0)
  }
  if (!res.ok) {
    let msg = res.status === 502 || res.status === 503 || res.status === 504
      ? `The Velocity server is temporarily unavailable or waking up (HTTP ${res.status}). Please try again in a few seconds.`
      : `Request failed (${res.status})`
    try {
      const body = await res.json()
      msg = typeof body.detail === 'string' ? body.detail : msg
    } catch { /* not json */ }
    if (res.status === 401 && !path.startsWith('/api/auth/')) window.dispatchEvent(new Event(AUTH_LOST_EVENT))
    throw new ApiError(msg, res.status)
  }
  return res.json() as Promise<T>
}

const json = (body: unknown, method = 'POST'): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

async function pollJob(jobId: string): Promise<string> {
  for (let i = 0; i < 100; i++) {
    const j = await api.job(jobId)
    if (j.state === 'done' && j.session_id) return j.session_id
    if (j.state === 'failed') throw new ApiError(j.error ?? 'analysis failed', 500)
    await new Promise(r => setTimeout(r, 300))
  }
  throw new ApiError('analysis timed out', 504)
}

export const authApi = {
  me: () => req<{ user: User }>('/api/auth/me'),
  register: (b: { full_name: string; email: string; password: string; confirm_password: string; remember: boolean }) =>
    req<{ user: User }>('/api/auth/register', json(b)),
  login: (b: { email: string; password: string; remember: boolean }) => req<{ user: User }>('/api/auth/login', json(b)),
  logout: () => req<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  forgot: (email: string) => req<{ ok: boolean; message: string }>('/api/auth/forgot-password', json({ email })),
  reset: (b: { token: string; password: string; confirm_password: string }) =>
    req<{ ok: boolean; message: string }>('/api/auth/reset-password', json(b)),
  updateProfile: (b: ProfileUpdate) => req<{ user: User }>('/api/me', json(b, 'PATCH')),
}

export const api = {
  health: () => req<{ ok: boolean; ai_available: boolean; ai_state: 'ok' | 'paused' | 'off'; models: string[] }>('/api/health'),
  samples: () => req<Sample[]>('/api/samples'),
  analyse: (opts: { file?: File; sampleId?: string; language: Lang; useAi?: boolean }) => {
    const fd = new FormData()
    if (opts.file) fd.append('file', opts.file)
    if (opts.sampleId) fd.append('sample_id', opts.sampleId)
    fd.append('language', opts.language)
    fd.append('use_ai', String(!!opts.useAi))
    return req<Job>('/api/analyze', { method: 'POST', body: fd })
  },
  job: (id: string) => req<Job>(`/api/jobs/${id}`),
  retryJob: (id: string) => req<Job>(`/api/jobs/${id}/retry`, { method: 'POST' }),
  session: (id: string) => req<Session>(`/api/sessions/${id}`),
  answer: (id: string, answer: string) => req<Session>(`/api/sessions/${id}/answer`, json({ answer })),
  action: (id: string, action: 'hint' | 'confused' | 'reveal') => req<Session>(`/api/sessions/${id}/action`, json({ action })),
  ask: (id: string, question: string) => req<{ reply: string; ai: boolean }>(`/api/sessions/${id}/ask`, json({ question })),
  clarify: (id: string, steps: string[]) => req<Session>(`/api/sessions/${id}/clarify`, json({ steps })),
  language: (id: string, language: Lang) => req<Session>(`/api/sessions/${id}/language`, json({ language })),
  progress: () => req<Analytics>('/api/me/progress'),
  curriculum: () => req<Curriculum>('/api/curriculum'),
  chapter: (slug: string) => req<ChapterDetail>(`/api/curriculum/${slug}`),
  chapterQuestions: (slug: string, topic?: string | null, difficulty?: Difficulty | null) => {
    const q = new URLSearchParams()
    if (topic) q.set('topic', topic)
    if (difficulty) q.set('difficulty', difficulty)
    return req<{ questions: PracticeQuestion[]; source: string }>(`/api/curriculum/${slug}/questions?${q}`)
  },
  question: (qid: string) => req<QuestionDetail>(`/api/questions/${qid}`),
  attempt: (qid: string, lines: string[], language: Lang) => req<Session>(`/api/questions/${qid}/attempt`, json({ lines, language })),
  pollJob,
  // AI Solver
  solverHistory: () => req<{ sessions: SolverHistoryItem[]; ai_available: boolean }>('/api/solver'),
  solverGet: (id: string) => req<SolverSession>(`/api/solver/${id}`),
  solverStart: (opts: { text?: string; file?: File }) => {
    const fd = new FormData()
    if (opts.text) fd.append('text', opts.text)
    if (opts.file) fd.append('file', opts.file)
    return req<SolverSession>('/api/solver', { method: 'POST', body: fd })
  },
  solverChoose: (id: string, index: number, edited?: string) => req<SolverSession>(`/api/solver/${id}/choose`, json({ index, edited })),
  solverRetry: (id: string) => req<SolverSession>(`/api/solver/${id}/retry`, { method: 'POST' }),
  solverGuide: (id: string, message: string) => req<SolverSession>(`/api/solver/${id}/guide`, json({ message })),
  solverDelete: (id: string) => req<{ ok: boolean }>(`/api/solver/${id}`, { method: 'DELETE' }),
  // Alternate Universe (deterministic, SymPy)
  universePresets: () => req<{ presets: { equation: string; label: string }[] }>('/api/universe/presets'),
  universe: (equation: string) => req<Universe>('/api/universe', json({ equation })),
  experiment: (b: { equation: string; operation: string; value: string; where: 'both' | 'left' }) => req<Experiment>('/api/universe/experiment', json(b)),
  // Misconception DNA + admin
  dna: () => req<Dna>('/api/me/dna'),
  adminUsage: () => req<UsageReport>('/api/admin/usage'),
  // Smart Notes
  notes: () => req<NotesList>('/api/notes'),
  note: (id: string) => req<NoteDoc>(`/api/notes/${id}`),
  noteRetry: (id: string) => req<NoteDoc>(`/api/notes/${id}/retry`, { method: 'POST' }),
  noteAsk: (id: string, question: string) => req<{ reply: string; history: NoteChat[] }>(`/api/notes/${id}/ask`, json({ question })),
  noteDelete: (id: string) => req<{ ok: boolean }>(`/api/notes/${id}`, { method: 'DELETE' }),
  /** Upload with real byte-level progress (fetch has no upload progress). */
  noteUpload: (file: File, onProgress?: (pct: number) => void) => new Promise<NoteDoc>((resolve, reject) => {
    const x = new XMLHttpRequest()
    x.open('POST', '/api/notes')
    x.withCredentials = true
    x.setRequestHeader('X-Requested-With', 'TraceBack')
    x.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)) }
    x.onerror = () => reject(new ApiError('TIKO can’t reach the Velocity server.', 0))
    x.onload = () => {
      let body: { detail?: unknown } & Partial<NoteDoc> = {}
      try { body = JSON.parse(x.responseText) } catch { /* not json */ }
      if (x.status >= 200 && x.status < 300) resolve(body as NoteDoc)
      else {
        if (x.status === 401) window.dispatchEvent(new Event(AUTH_LOST_EVENT))
        reject(new ApiError(typeof body.detail === 'string' ? body.detail : `Upload failed (${x.status})`, x.status))
      }
    }
    const fd = new FormData()
    fd.append('file', file)
    x.send(fd)
  }),
  // evaluator-only Student A / B sandbox (no account needed, isolated per browser)
  demoStart: (who: DemoWho, language: Lang) => {
    const fd = new FormData()
    fd.append('language', language)
    return req<Job>(`/api/demo/${who}/start`, { method: 'POST', body: fd })
  },
  demoChapter: (who: DemoWho, language: Lang) => {
    const fd = new FormData()
    fd.append('language', language)
    return req<Session>(`/api/demo/${who}/chapter`, { method: 'POST', body: fd })
  },
  demoProgress: (who: DemoWho) => req<Analytics>(`/api/demo/${who}/progress`),
}
