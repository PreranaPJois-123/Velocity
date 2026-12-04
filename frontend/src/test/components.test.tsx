import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Field, FormAlert, PasswordField } from '../components/auth'
import { BranchTreeCard } from '../components/session'
import { MathText, PageLoader, Progress, SectionHead, StatCard, StatePanel } from '../components/ui'

describe('Inputs', () => {
  it('Field links its label, hint and error to the input', () => {
    const { rerender } = render(<Field label="School" hint="As printed on your ID card" defaultValue="" />)
    const input = screen.getByLabelText('School')
    expect(input).toHaveAccessibleDescription('As printed on your ID card')
    expect(input).toHaveAttribute('aria-invalid', 'false')
    rerender(<Field label="School" hint="As printed on your ID card" error="Please enter your school." defaultValue="" />)
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Please enter your school.')
  })

  it('Field passes typing through to the caller', async () => {
    const onChange = vi.fn()
    render(<Field label="Full name" value="" onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Full name'), 'A')
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('PasswordField is hidden by default, can be revealed, and links error/hint descriptions', async () => {
    const { rerender } = render(<PasswordField label="Password" hint="At least 8 chars" defaultValue="abc12345" />)
    const pw = screen.getByLabelText('Password')
    expect(pw).toHaveAttribute('type', 'password')
    expect(pw).toHaveAccessibleDescription('At least 8 chars')
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(pw).toHaveAttribute('type', 'text')
    rerender(<PasswordField label="Password" error="Too short." defaultValue="abc" />)
    expect(pw).toHaveAttribute('aria-invalid', 'true')
    expect(pw).toHaveAccessibleDescription('Too short.')
  })
})

describe('Buttons and feedback', () => {
  it('StatePanel shows its title, message and a working action button', async () => {
    const onClick = vi.fn()
    render(<StatePanel mood="confused" title="Something went wrong" action={<button className="btn-primary" onClick={onClick}>Try again</button>}>The server is busy.</StatePanel>)
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument()
    expect(screen.getByText('The server is busy.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('disabled buttons cannot be activated', async () => {
    const onClick = vi.fn()
    render(<button className="btn-primary" disabled onClick={onClick}>Saving…</button>)
    await userEvent.click(screen.getByRole('button', { name: 'Saving…' }))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('FormAlert announces errors assertively and successes politely', () => {
    render(<><FormAlert>Incorrect password.</FormAlert><FormAlert tone="success">Password updated.</FormAlert></>)
    expect(screen.getByRole('alert')).toHaveTextContent('Incorrect password.')
    expect(screen.getByRole('status')).toHaveTextContent('Password updated.')
  })

  it('PageLoader is announced as a loading status', () => {
    render(<PageLoader />)
    expect(screen.getByRole('status', { name: 'Loading page' })).toHaveTextContent('Loading…')
  })

  it('Progress renders a track even for out-of-range values', () => {
    const { container } = render(<><Progress value={-20} /><Progress value={250} /></>)
    expect(container.querySelectorAll('.rounded-full')).toHaveLength(4)
  })

  it('MathText renders exponents and operators cleanly', () => {
    const { container } = render(<MathText text="2*x^2 - 5x + 3 = 0" />)
    expect(container.querySelector('sup')).toHaveTextContent('2')
    expect(container.textContent).toContain('−')
  })

  it('SectionHead and StatCard display headings, values, and actions', () => {
    render(
      <>
        <SectionHead title="Chapter progress" sub="CBSE Class 10" right={<a href="/app/practice">All</a>} />
        <StatCard label="Mistakes fixed" value={4} sub="80% self-corrected" icon={<span>✓</span>} tint="icon-tile tone-mint" />
      </>
    )
    expect(screen.getByRole('heading', { name: 'Chapter progress' })).toBeInTheDocument()
    expect(screen.getByText('CBSE Class 10')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All' })).toHaveAttribute('href', '/app/practice')
    expect(screen.getByText('Mistakes fixed')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText('80% self-corrected')).toBeInTheDocument()
  })

  it('BranchTreeCard renders parallel Zero-Product branches, root checks, and source-line selection', async () => {
    const onSelect = vi.fn()
    render(
      <BranchTreeCard
        selected={6}
        onSelect={onSelect}
        groups={[{
          parent_index: 5,
          parent_text: '(x - 3)(x + 1) = 0',
          split_index: 6,
          source_text: 'x - 3 = 0 or x + 1 = 0',
          property_name: 'Zero-Product Property',
          summary: 'Great! You split the quadratic equation into two possible cases. Let\'s check both branches.',
          branches: [
            {
              id: 'A',
              label: 'Branch A',
              source_index: 6,
              steps: [
                { source_index: 6, text: 'x - 3 = 0', status: 'correct', note: 'Valid case', rule: null, misconception_id: null },
                { source_index: 7, text: 'x = 3', status: 'correct', note: 'Solved', rule: null, misconception_id: null },
              ],
              root: 'x = 3',
              root_verified: true,
              root_check: 'x = 3 in 2x^2 - 4x - 6 = 0: 0 = 0 ✓',
            },
            {
              id: 'B',
              label: 'Branch B',
              source_index: 6,
              steps: [
                { source_index: 6, text: 'x + 1 = 0', status: 'correct', note: 'Valid case', rule: null, misconception_id: null },
                { source_index: 8, text: 'x = -1', status: 'correct', note: 'Solved', rule: null, misconception_id: null },
              ],
              root: 'x = -1',
              root_verified: true,
              root_check: 'x = -1 in 2x^2 - 4x - 6 = 0: 0 = 0 ✓',
            },
          ],
        }]}
      />
    )
    expect(screen.getByText('Zero-Product Property')).toBeInTheDocument()
    expect(screen.getByText('Branch A')).toBeInTheDocument()
    expect(screen.getByText('Branch B')).toBeInTheDocument()
    expect(screen.getByText(/x = 3 in 2x\^2 - 4x - 6 = 0: 0 = 0 ✓/)).toBeInTheDocument()
    expect(screen.getByText(/x = -1 in 2x\^2 - 4x - 6 = 0: 0 = 0 ✓/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Step 8/i }))
    expect(onSelect).toHaveBeenCalledWith(8)
  })
})
