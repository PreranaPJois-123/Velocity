# Velocity — Demo Video Script (target 4:20, hard limit 5:00)

**Before recording**
- Start the backend (`cd backend && .venv/bin/uvicorn app.main:app --port 8000`) with a valid `GEMINI_API_KEY` and `WEEKLY_TOKEN_BUDGET` set in `backend/.env` (or run with bundled sample notebooks if offline).
- Open http://localhost:8000 (single-server mode) or http://localhost:5173 (Vite dev mode).
- The evaluator demo profiles reset automatically: each scenario button on `/evaluator` starts that profile from scratch.
- For the student-app part, register a fresh account so the dashboard starts genuinely empty.
- Have one real handwritten photo ready (one mistake, one step per line) if showing live Gemini Vision OCR.
- Browser zoom at 90%, close other tabs, and turn notifications off.

---

### 0:00 – 0:25 · The problem (Landing page)
> "Most AI tools ignore a student's attempt and print a perfect solution, which the student copies and forgets. A good teacher points at **one line** in the notebook. That's **Velocity**. Like a stack traceback in code, it finds the exact first step where a student's mathematical reasoning broke."

Scroll briefly through the hero notebook card and *How it works*. Toggle Light/Dark mode in the top bar if desired.

### 0:25 – 1:15 · Handwritten upload → Analysis → Red Pen
1. Open **Maths Crime Scene** (`/app/upload`) → drop a handwritten photo (or pick Sample `01_transposition`) → *Analyse My Solution*.
> "These loading stages aren't a fake spinner. Each one is a real backend stage: Gemini reads the handwriting, then SymPy checks every line against the line before it."
2. On **Red Pen**: point at the red-circled step on the notebook photo and the evidence timeline.
> "The first broken step is circled right on the original photo. Everything above it is verified correct, and later lines are marked pending because they depend on it. TIKO identifies the concept and error category."
3. Show **Did TIKO read your steps right?**
> "If handwriting is misread, the student fixes the line here and SymPy re-checks immediately. The AI never decides correctness."

### 1:15 – 1:40 · Counterexample Detective + Thinking Map
> "Instead of just saying 'wrong', TIKO proves it with numbers. Your step claims x = 10 works, but substituting 10 into the line before gives 25 ≠ 15. Every counterexample is verified by SymPy and never leaks the final answer."

Open **Step Analysis** (Thinking Map): green = verified, coral = first mistake, gold = pending (depends on earlier mistake).

### 1:40 – 2:25 · Student A — quick learner
Open the evaluator demo at **`/evaluator`** → Student A → **Handwritten notebook** → click **Next move** twice.
> "Student A reads the first clue and rewrites `2x = 15 - 5`. SymPy confirms equivalence. Then comes a **misconception trap** — a fresh question where the same mistake gives a predictable wrong answer. He answers `x = 5` and masters the concept on the first try."

### 2:25 – 3:40 · Student B — stays confused
Return to `/evaluator` → Student B → **Handwritten notebook** → **Auto-play** (or click **Next move** and narrate each turn).
> "Student B clicks *I'm still confused*. TIKO switches to simpler wording and shows a live tipping balance-scale visual."
> "She repeats the *same* mistake (`2x = 15 + 5`). The detector recognises it by re-creating the wrong move with SymPy, so TIKO drops to smaller, scaffolded hints."
> "She fixes the step (`2x = 10`), then falls into Trap #1 (`x = 19`). Instead of repeating the question, TIKO explains with a worked example and serves a **new** trap (`3x + 4 = 19`), which she solves (`x = 5`) to earn the *Comeback Kid* badge."
> "Both students pass through the exact same backend state machine — only what they type differs."

### 3:40 – 4:05 · Language support + real progress
- Switch the language in the top bar (e.g. **हिन्दी** or **Hinglish**) and click **Read aloud**.
> "Velocity supports English, Hinglish, Hindi, and Kannada with math-safe and leak-safe guards."
- Open **Progress** / **Misconception DNA** to show real student-isolated mastery metrics.

### 4:05 – 4:25 · Architecture & verification close
Show the README architecture diagram.
> "Gemini handles handwriting OCR and language; SymPy is the single source of mathematical truth; a misconception library and adaptive state machine drive tutoring. Everything is verified by 234 automated backend tests and a clean TypeScript production build. Thank you!"
