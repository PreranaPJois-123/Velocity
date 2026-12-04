"""Pydantic models shared by the API and the engines (typed JSON everywhere)."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

# ---------------------------------------------------------------- extraction (Gemini / demo)


class ExtractedStep(BaseModel):
    text: str = Field(..., description="The line as plain algebra, e.g. '2x = 15 + 5'")
    bbox: Optional[list[int]] = Field(None, description="[ymin, xmin, ymax, xmax] on a 0-1000 grid")
    confidence: float = 1.0
    unclear: bool = False


class Extraction(BaseModel):
    question_text: str
    question_expression: str
    problem_type: Literal["solve", "simplify"] = "solve"
    variable: Optional[str] = "x"
    steps: list[ExtractedStep]
    source: Literal["gemini", "demo_sidecar", "student_edit", "typed"] = "gemini"
    readable: bool = True
    notes: Optional[str] = None


# ---------------------------------------------------------------- analysis

StepStatus = Literal["given", "correct", "first_error", "carried", "another_error",
                     "unreadable", "unverified", "pending"]


class AnalysedStep(BaseModel):
    index: int
    text: str
    status: StepStatus
    note: str = ""
    rule: Optional[str] = None
    misconception_id: Optional[str] = None
    branch_id: Optional[str] = None
    branch_label: Optional[str] = None
    branches: Optional[list[str]] = None


class BranchStepOut(BaseModel):
    source_index: int
    text: str
    status: StepStatus
    note: str = ""
    rule: Optional[str] = None
    misconception_id: Optional[str] = None


class MathBranchOut(BaseModel):
    id: str
    label: str
    source_index: int
    steps: list[BranchStepOut]
    root: Optional[str] = None
    root_verified: Optional[bool] = None
    root_check: Optional[str] = None


class BranchGroupOut(BaseModel):
    parent_index: int
    parent_text: str
    split_index: int
    source_text: str
    property_name: str
    summary: str
    branches: list[MathBranchOut]


class UncertainStepOut(BaseModel):
    index: int
    text: str
    reason: str
    uncertain_part: str
    suggestion: str


class TeacherExplanationOut(BaseModel):
    headline: str
    overall_summary: str
    what_student_wrote: str
    why_incorrect: str
    rule_violated: str
    correct_step: str
    how_to_arrive: list[str]
    how_to_avoid: str
    concept_title: str
    concept_explanation: str
    concept_example: str
    mini_practice_prompt: str
    mini_practice_answer: str
    harder_practice_prompt: Optional[str] = None
    harder_practice_answer: Optional[str] = None
    simple_steps: list[str] = Field(default_factory=list)
    encouragement: str


class CounterexampleOut(BaseModel):
    assignment: dict[str, str]
    prev_left: str
    prev_right: str
    prev_holds: bool
    curr_left: str
    curr_right: str
    curr_holds: bool
    kind: str
    summary: str


class MistakeReport(BaseModel):
    status: Literal["mistake_found", "all_correct", "needs_clarification"]
    steps: list[AnalysedStep]
    first_error_index: Optional[int] = None
    previous_text: Optional[str] = None
    misconception_id: Optional[str] = None
    misconception_name: Optional[str] = None
    concept: Optional[str] = None
    category: Optional[str] = None
    rule: Optional[str] = None
    detail: Optional[str] = None
    counterexample: Optional[CounterexampleOut] = None
    clarification: Optional[str] = None
    clarify_index: Optional[int] = None
    note: Optional[str] = None
    solution: Optional[list[str]] = None
    branch_groups: list[BranchGroupOut] = Field(default_factory=list)
    uncertain_steps: list[UncertainStepOut] = Field(default_factory=list)
    teacher_explanation: Optional[TeacherExplanationOut] = None


# ---------------------------------------------------------------- jobs


class JobStage(BaseModel):
    key: str
    label: str
    state: Literal["waiting", "running", "done", "skipped", "failed"] = "waiting"
    detail: Optional[str] = None


class JobStatus(BaseModel):
    job_id: str
    state: Literal["running", "done", "failed"]
    stages: list[JobStage]
    session_id: Optional[str] = None
    error: Optional[str] = None
    retryable: bool = False


# ---------------------------------------------------------------- tutoring

TutorMood = Literal["idle", "thinking", "analysing", "mistake", "explaining",
                    "encouraging", "celebrating", "try_again", "confused", "mastered"]


class HintCard(BaseModel):
    level: int
    title: str
    text: str
    style: Literal["standard", "simple"]
    visual: Optional[str] = None


class TrapOut(BaseModel):
    prompt: str
    number: int


class TutorTurn(BaseModel):
    phase: Literal["hinting", "retry", "trap", "mastered", "revealed", "clarify", "all_correct"]
    mood: TutorMood
    message: str
    verdict: Optional[Literal["correct", "same_mistake", "different_mistake", "unreadable",
                              "no_change", "trap_passed", "trap_fell", "trap_other"]] = None
    hints: list[HintCard] = []
    trap: Optional[TrapOut] = None
    visual: Optional[dict] = None
    xp_gained: int = 0
    badges: list[str] = []
    solution: Optional[list[str]] = None
    support_level: Literal["standard", "simple"] = "standard"
    ai_polished: bool = False


class SessionOut(BaseModel):
    session_id: str
    student: str
    language: str
    image_url: Optional[str] = None
    annotated_url: Optional[str] = None
    extraction: Extraction
    report: MistakeReport
    misconception: Optional[dict] = None
    tutor: TutorTurn
    demo: bool
    history: list[dict] = []
    practice: Optional[dict] = None      # chapter question info when this is a Challenges attempt


class AttemptIn(BaseModel):
    lines: list[str] = Field(..., min_length=1, max_length=14)
    language: Optional[Literal["en", "hi", "hinglish", "kn"]] = None


class AnswerIn(BaseModel):
    answer: str = Field(..., max_length=160)


class ActionIn(BaseModel):
    action: Literal["hint", "confused", "reveal"]


class AskIn(BaseModel):
    question: str = Field(..., min_length=1, max_length=400)


class ClarifyIn(BaseModel):
    steps: list[str] = Field(..., min_length=1, max_length=12)
    question_expression: Optional[str] = None


class LanguageIn(BaseModel):
    language: Literal["en", "hi", "hinglish", "kn"]
