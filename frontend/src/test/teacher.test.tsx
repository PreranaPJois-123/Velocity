import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { TikoTeacherPanel, UncertainStepsBanner } from '../components/session'
import type { TeacherExplanation, UncertainStep } from '../lib/api'

const SAMPLE_TEACHER: TeacherExplanation = {
  headline: 'Your solution is right — only the verification arithmetic slipped!',
  overall_summary: 'You were very close! Your factorisation is correct and you found the roots (x = 3, x = 2) correctly. Only your final verification calculation slipped.',
  what_student_wrote: '3^2 = 6 (in (3)^2 - 5(3) + 6 = 6 - 15 + 6 = -3 != 0)',
  why_incorrect: 'You substituted x = 3 correctly, but evaluated 3^2 as 3 × 2 = 6. Remember, 3^2 means 3 × 3, which equals 9, not 6.',
  rule_violated: 'a² means a × a (multiply the number by itself), NOT a × 2.',
  correct_step: '9 - 15 + 6 = 0',
  how_to_arrive: [
    'Start from your substitution: (3)^2 - 5(3) + 6',
    'Compute the power carefully: 3^2 means 3 × 3 = 9 (not 6).',
    'Now calculate again: 9 - 15 + 6 = 0.',
  ],
  how_to_avoid: "Whenever you square a number like 3², say '3 times 3' out loud before writing it.",
  concept_title: 'Exponents and powers (a² = a × a)',
  concept_explanation: 'An exponent tells you how many times to multiply the base by ITSELF.',
  concept_example: '2² = 4 · 3² = 9 · 4² = 16',
  mini_practice_prompt: 'Evaluate: 4² − 5(4) + 4',
  mini_practice_answer: '0',
  harder_practice_prompt: 'Evaluate: (−3)² − 2(−3) − 15',
  harder_practice_answer: '0',
  simple_steps: [
    'Look only at 3^2 first.',
    'The exponent 2 means multiply 3 by itself: 3 × 3 = 9.',
    'Now replace 6 with 9: 9 - 15 + 6 = 0.',
  ],
  encouragement: 'Your algebra and factorisation are genuinely strong!',
}

describe('TikoTeacherPanel', () => {
  it('renders structured teaching explanation and toggles Teach me this concept', () => {
    render(
      <MemoryRouter>
        <TikoTeacherPanel
          teacher={SAMPLE_TEACHER}
          stepIndex={11}
          correctCount={10}
          practiceUrl="/student/practice/quadratic-equations?topic=factorisation"
        />
      </MemoryRouter>,
    )

    expect(screen.getByText(SAMPLE_TEACHER.headline)).toBeTruthy()
    expect(screen.getByText(/10 steps verified correct/i)).toBeTruthy()
    expect(screen.getByText(/Focus: Step 11/i)).toBeTruthy()
    expect(screen.getByText(/Look only at 3\^2 first/i)).toBeTruthy()

    // "Teach me this concept" button opens contextual explanation
    const teachBtn = screen.getByRole('button', { name: /teach me this concept/i })
    expect(teachBtn.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(teachBtn)
    expect(teachBtn.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText(SAMPLE_TEACHER.concept_title)).toBeTruthy()
    expect(screen.getByText(SAMPLE_TEACHER.concept_explanation)).toBeTruthy()
    expect(screen.getByText(/practise more questions/i)).toBeTruthy()
  })

  it('adapts between Step-by-step and Quick learner modes and checks mini practice', () => {
    render(
      <MemoryRouter>
        <TikoTeacherPanel teacher={SAMPLE_TEACHER} stepIndex={11} />
      </MemoryRouter>,
    )

    // Switch to Quick learner mode
    fireEvent.click(screen.getByRole('button', { name: /quick learner/i }))
    expect(screen.getByText(/Concise derivation/i)).toBeTruthy()
    expect(screen.getByText(/Quick Learner Follow-Up Challenge/i)).toBeTruthy()

    // Try a wrong answer first, then the right answer
    const input = screen.getByLabelText(/mini practice answer/i)
    fireEvent.change(input, { target: { value: '6' } })
    fireEvent.click(screen.getByRole('button', { name: /^check$/i }))
    expect(screen.getByText(/not quite yet/i)).toBeTruthy()

    fireEvent.change(input, { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: /^check$/i }))
    expect(screen.getByText(/spot on/i)).toBeTruthy()
  })
})

describe('UncertainStepsBanner', () => {
  it('shows uncertain step details and triggers edit callback without blocking', () => {
    const onEdit = vi.fn()
    const uncertain: UncertainStep[] = [
      {
        index: 2,
        text: '=> x^2 - 3x - 2x + 6 = 0',
        reason: "Low handwriting confidence — TIKO isn't sure about one or more characters.",
        uncertain_part: 'Unclear handwriting or notation',
        suggestion: 'Check Step 2 and confirm or edit it.',
      },
    ]
    render(<UncertainStepsBanner steps={uncertain} onEditStep={onEdit} />)

    expect(screen.getByText(/Handwriting Check \(Non-Blocking\)/i)).toBeTruthy()
    expect(screen.getByText(/Unclear handwriting or notation/i)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /confirm or edit step 2/i }))
    expect(onEdit).toHaveBeenCalledWith(2)
  })
})
