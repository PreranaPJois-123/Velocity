import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { useSession } from '../lib/sessionCtx'
import { BranchTreeCard, Notebook, ThinkingMap } from '../components/session'
import { TikoSays } from '../components/ui'

export default function MapPage() {
  const { s } = useSession()
  const { search } = useLocation()
  const r = s.report
  const [sel, setSel] = useState<number | null>(r.first_error_index ?? null)
  const selStep = r.steps.find(a => a.index === sel)
  const counts = {
    ok: r.steps.filter(a => a.status === 'correct').length,
    err: r.steps.filter(a => a.status === 'first_error' || a.status === 'another_error').length,
    carried: r.steps.filter(a => a.status === 'carried' || a.status === 'pending').length,
  }
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-7 space-y-5">
        <div className="card p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-ink">Step-by-step reasoning analysis</h2>
              <p className="mt-0.5 text-sm font-semibold text-muted">Every step is verified against the line before it. Click any step to inspect.</p>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="chip bg-mint-50 text-mint-600 border border-mint-100">{counts.ok} correct</span>
              <span className="chip bg-coral-50 text-coral-600 border border-coral-100">{counts.err} incorrect</span>
              {counts.carried > 0 && <span className="chip bg-sun-50 text-secondary border border-sun-300/70">{counts.carried} pending</span>}
            </div>
          </div>
          <div className="mt-5">
            <ThinkingMap steps={r.steps} selected={sel} onSelect={setSel} />
          </div>
        </div>

        {r.branch_groups && r.branch_groups.length > 0 && (
          <BranchTreeCard groups={r.branch_groups} selected={sel} onSelect={setSel} />
        )}

        {r.status === 'mistake_found' && (
          <Link to={`../tutor${search}`} relative="path" className="btn-primary w-full sm:w-auto">
            Fix Step {r.first_error_index} with TIKO <ArrowRight size={18} />
          </Link>
        )}
      </div>

      <div className="lg:col-span-5 space-y-5">
        {selStep && (
          <TikoSays
            mood={selStep.status === 'first_error' ? 'explaining' : selStep.status === 'correct' ? 'encouraging' : 'thinking'}
            size={96}
          >
            <div className="font-bold text-ink">{selStep.index === 0 ? 'Starting question' : `Step ${selStep.index}`}</div>
            <div className="mt-0.5 text-secondary">{selStep.note}</div>
            {selStep.status === 'carried' && (
              <div className="mt-1.5 text-xs font-bold text-muted">
                This step is marked pending because it builds on an earlier incorrect line.
              </div>
            )}
          </TikoSays>
        )}
        <Notebook s={s} selected={sel} onSelect={setSel} compact />
      </div>
    </div>
  )
}
