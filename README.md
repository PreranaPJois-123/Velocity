<div align="center">

# ⚡ Velocity

### *Learn smarter. Think faster. Go further.*

**An AI-powered CBSE Class 10 Mathematics learning platform that pinpoints the *first* incorrect step in a student's handwritten solution, proves why it broke with SymPy, and teaches the underlying concept — without spoiling the answer.**

[![Live App](https://img.shields.io/badge/Live%20Demo-traceback--6eyu.onrender.com-0E7A61?style=for-the-badge)](https://traceback-6eyu.onrender.com)
[![Backend Tests](https://img.shields.io/badge/Backend%20Tests-267%20Passed-16805C?style=for-the-badge&logo=pytest&logoColor=white)](#testing--verification)
[![Frontend Tests](https://img.shields.io/badge/Frontend%20Tests-71%20Passed-1E6FA8?style=for-the-badge&logo=vitest&logoColor=white)](#testing--verification)
[![TypeScript](https://img.shields.io/badge/TypeScript-0%20Errors-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](#tech-stack)
[![FastAPI](https://img.shields.io/badge/FastAPI-SymPy%20Verified-009688?style=for-the-badge&logo=fastapi&logoColor=white)](#architecture)

</div>

---

## 🎯 Why Velocity?

Typical AI maths chatbots ignore a student's working and print a textbook final answer — or worse, hallucinate mathematical feedback.

**Velocity takes a deterministic, teacher-first approach:**

| Typical AI Maths Tool | ⚡ Velocity |
| :--- | :--- |
| Prints the final answer directly | Pinpoints the **first incorrect step** on the student's own notebook photo |
| Relies on an LLM's guess for correctness | **SymPy is the single source of mathematical truth** — zero hallucinated verdicts |
| Says *"wrong answer"* | **Counterexample Detective** proves the mistake with real numbers |
| Breaks on `OR` equations or notebook arrows (`=>`, `⇒`) | Automatically splits **Zero-Product Property branches** (`Branch A` / `Branch B`) and checks every root |
| Halts completely on one unclear line | **Non-blocking OCR uncertainty** — asks about the unclear symbol while still checking every other readable step |
| One-size-fits-all chat | **TIKO Maths Teacher** adapts between **Step-by-step** (confused learners) and **Quick learner** modes with progressive hints, visuals, and mastery traps |

---

## ✨ Core Features

### 1. 🔍 Maths Crime Scene & Red Pen Annotation
Upload a handwritten notebook photo (or try 8 bundled sample notebooks). Velocity runs a 5-stage live pipeline:
1. **Handwriting OCR** — Gemini Vision transcribes each step with bounding boxes and confidence scores (strictly *transcribe, never silently fix*).
2. **SymPy Step-by-Step Verification** — Checks equivalence between consecutive steps, leading implication arrows (`=>`, `⇒`, `\implies`), root conclusions (`\therefore The roots are ...`), and multi-step numeric verification chains (catching slips like `3² = 6` instead of `9`).
3. **Intelligent Mathematical Branching** — Automatically detects `OR` / `∨` / `\lor` splits (e.g., `(x - 3)(x + 1) = 0` → `x - 3 = 0 or x + 1 = 0`), renders parallel **Branch A / Branch B** trees, and verifies every root against the original equation.
4. **Red Pen Notebook Overlay** — Circles the exact first broken step directly on the student's original notebook image using Pillow.
5. **Non-Blocking Clarification** — If one line has uncertain handwriting, TIKO highlights what it read and which symbol is uncertain so the student can edit it—without blocking analysis of the remaining readable steps.

### 2. 🎓 TIKO Maths Teacher & Adaptive Tutoring
- **6-Part Teacher Explanation Panel:** Explains *(1) what the student wrote, (2) why it is incorrect, (3) which rule was violated, (4) the correct step, (5) how to arrive at it, and (6) how to avoid the mistake next time* in simple CBSE Class 10 language.
- **Adaptive Teaching Modes:** Toggle between **Step-by-step** (smaller bites + worked examples + progressive hints) and **Quick learner** (concise derivation + harder follow-up challenge).
- **Interactive Mini Practice & Concept Coach:** Instant answer check right inside the explanation panel plus an expandable **"Teach me this concept"** deep-dive.
- **4-Level Hint Ladder + Mastery Traps:** Students fix their own step (verified by SymPy), then prove mastery on a targeted trap question designed so the same misconception produces a predictable wrong answer.
- **Multilingual & Read-Aloud:** Supports **English, Hindi, Hinglish, and Kannada** (with math-token preservation and anti-answer-leak guards).

### 3. 🧪 Full Learning Suite
| Module | Route | Highlights |
| :--- | :--- | :--- |
| **Maths Crime Scene** | `/app/upload` | Photo upload, live progress stages, Red Pen, Evidence Timeline, Branch Tree, TIKO Teacher |
| **AI Solver** | `/app/solver` | Text, photo, or PDF input → **Guide Me**, **Step-by-step**, and **Answer** modes, cross-checked by SymPy |
| **Alternate Universe** | `/app/universe` | 100% deterministic SymPy sandbox comparing correct paths vs. common misconception branches + interactive Experiment Lab |
| **CBSE Class 10 Challenges** | `/app/practice` | **7 units · 14 chapters · 96 curated questions** (Foundation / Board / Advanced) with line-by-line SymPy checking & 35 chapter misconceptions |
| **Smart Notes** | `/app/notes` | Upload study PDFs to generate structured summaries, formulas, MCQs, flashcards, and contextual Q&A |
| **Misconception DNA** | `/app/dna` | 7-strand diagnostic fingerprint computed purely from the student's real session history |
| **Progress, Badges & Settings** | `/app/progress` | XP, streaks, weekly trends, achievements, and **Light (*Atelier Emerald & Warm Paper*) / Dark (*Midnight Obsidian & Luminous Jade*)** WCAG AA themes |
| **Evaluator A/B Demo** | `/evaluator` | Zero-login side-by-side replay of **Student A (Quick)** vs **Student B (Confused)** through the live backend state machine |

---

## 🏗️ Architecture

```mermaid
flowchart LR
  subgraph Frontend ["Frontend · React 19 + TypeScript + Tailwind CSS v4"]
    UI[Upload / Crime Scene] --> AN_UI[Live Job Progress]
    AN_UI --> RP[Red Pen + TIKO Teacher<br/>+ Branch Tree + Counterexample]
    RP --> TUT[Adaptive Tutor Workspace]
    TUT --> SUITE[Challenges · AI Solver · Universe<br/>Smart Notes · DNA · Progress]
  end

  subgraph Backend ["Backend · FastAPI + SymPy + Gemini"]
    API[/REST API + Auth<br/>Argon2id + HttpOnly Cookies/]
    HR[handwriting_reader.py<br/>Gemini Vision OCR]
    MV[math_validator.py<br/>SymPy Equivalence, Branches,<br/>Eval Chains & Counterexamples]
    MD[mistake_detector.py<br/>First-Error Engine +<br/>Teacher Explanation Builder]
    AT[adaptive_tutor.py<br/>4-Level Hint & Trap Machine]
    ANN[annotator.py<br/>Pillow Red Pen Overlay]
    BUD[ai.py + token_budget.py<br/>Strict Weekly/Daily Cap + Cache]
    DB[(SQLite / PostgreSQL Neon)]
  end

  UI --> API --> HR --> MD
  HR -. budgeted .-> BUD
  MD --> MV
  MD --> ANN
  MD --> AT --> DB
  API --> DB
```

---

## 🛠️ Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Framer Motion, React Router, Lucide Icons, Vitest + React Testing Library, Oxlint
- **Backend:** FastAPI, Pydantic v2, SymPy, Pillow, Argon2id (`argon2-cffi`), `google-genai`, Pytest
- **Database:** SQLite (local zero-setup) & PostgreSQL / Neon (production persistence with `DATABASE_URL` + verified migration script)
- **AI Gateway & Safety:** Strict token budgeting (`WEEKLY_TOKEN_CAP = floor(WEEKLY_TOKEN_BUDGET × 0.03)`), 7-day response cache, per-model rate-limit tracking, 25s OCR timeout with automatic fallback (`gemini-3.5-flash-lite` → `gemini-3.5-flash` → `gemini-3.1-flash-lite`), and key scrubbing from all logs.

---

## 🚀 Quick Start (Local Setup)

**Requirements:** Python `3.9+` (3.10+ recommended), Node.js `18+`

### 1. Clone & Start the Backend
```bash
git clone https://github.com/PreranaPJois-123/Velocity.git
cd Velocity/backend

python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt

cp .env.example .env
# Edit backend/.env and add your Gemini API key (free at https://aistudio.google.com/apikey)
uvicorn app.main:app --reload --port 8000
```

### 2. Start the Frontend (New Terminal)
```bash
cd Velocity/frontend
npm install
npm run dev
```

Open **http://localhost:5173** — sign up for a fresh account, or open **http://localhost:5173/evaluator** for the instant Student A vs. Student B demo (no account required).

> **Single-server production mode:** Run `npm run build` inside `frontend/`, then start only Uvicorn (`uvicorn app.main:app --port 8000`). FastAPI automatically serves the compiled SPA at `http://localhost:8000` and Swagger docs at `http://localhost:8000/docs`.

---

## ⚙️ Environment Configuration (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and configure:

```env
# --- Gemini AI (get a free key at https://aistudio.google.com/apikey)
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_TIMEOUT_MS=120000

# --- Strict AI Token Safety Budget (required to enable live AI features)
WEEKLY_TOKEN_BUDGET=10000000
DAILY_TOKEN_LIMIT=50000
ADMIN_EMAILS=you@example.com

# --- Database (leave blank for local SQLite, or set Neon PostgreSQL URL for production)
DATABASE_URL=
```

> **Note for Reviewers:** For security, live API keys are never committed to GitHub (GitHub Secret Scanning & Google automatically revoke keys pushed to public repos).
> - **Try Live AI immediately:** Visit the hosted deployment at **https://traceback-6eyu.onrender.com** (configured securely via Render environment variables).
> - **Run locally without a key:** All 8 bundled sample notebooks, CBSE Class 10 Challenges (96 questions), Alternate Universe, Misconception DNA, SymPy verification, Red Pen, and TIKO Teacher Mode work end-to-end with zero API key. Add your own `GEMINI_API_KEY` in `backend/.env` to scan custom notebook photos or PDFs.

---

## ✅ Testing & Verification

```bash
# Backend unit, integration, branching, teacher mode, auth, curriculum & token-budget tests
cd backend && .venv/bin/pytest

# Frontend component, theme WCAG AA contrast, auth, dashboard & teacher UI tests
cd frontend && npm run test:run

# Static analysis & production TypeScript build
cd frontend && npm run lint && npm run build
```

| Suite | Result | Coverage |
| :--- | :--- | :--- |
| **Backend (`pytest`)** | **267 passed** | First-mistake engine, OR-branching, TIKO Teacher Mode, `3² = 6` verification chains, non-blocking OCR uncertainty, 96 CBSE questions, Argon2id auth & isolation, strict multi-process token budget |
| **Frontend (`vitest`)** | **71 passed** | `TikoTeacherPanel`, `UncertainStepsBanner`, `BranchTreeCard`, Auth flows, Dashboard & navigation, WCAG AA contrast across all 45 Light/Dark theme pairs |
| **Lint & Build** | **0 errors, 0 warnings** | `oxlint` (116 rules) + `tsc -b` + Vite 8 production bundle |

---

## 🔐 Security & Data Isolation

- **Password Security:** Argon2id hashing (`argon2-cffi`); plaintext passwords are never stored or returned.
- **Session & CSRF Protection:** 256-bit random tokens hashed with SHA-256 in the database, `HttpOnly` + `SameSite=Lax` cookies, `X-Requested-With: TraceBack` CSRF guard, and IP/account brute-force throttling.
- **Strict Ownership:** Every session, job, upload, note, and analytics record is scoped to its owner (`user:<id>`). Cross-account access returns `404`.
- **Database Migration (SQLite → Neon PostgreSQL):** Transactional, checksum-verified migration via `python -m app.migrate_to_postgres --dry-run`.

---

## 👩‍💻 Author

Built by **Prerana P Jois** · [GitHub](https://github.com/PreranaPJois-123)
