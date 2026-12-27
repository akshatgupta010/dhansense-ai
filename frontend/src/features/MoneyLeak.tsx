import { useMemo, useState } from 'react'
import { ChevronDown, ScanSearch } from 'lucide-react'
import { calculateMoneyLeak } from '../domain/moneyLeak'
import type { LeakFinding } from '../domain/moneyLeak'
import { StaleRecordError } from '../storage/db'
import type { FinancialSnapshot } from '../storage/db'
import { displayDate, money } from './format'

interface Props {
  snapshot: FinancialSnapshot
  today: string
  onSaveReview: (finding: LeakFinding, decision: LeakFinding['decision']) => Promise<void>
}

const sections = [
  { kind: 'duplicate', title: 'Possible duplicates' },
  { kind: 'monthly', title: 'Possible monthly charges' },
] as const

export function MoneyLeak({ snapshot, today, onSaveReview }: Props) {
  const { findings, savings, error } = useMemo(() => calculateMoneyLeak(snapshot, today), [snapshot, today])
  const [saving, setSaving] = useState<string | null>(null)
  const [failure, setFailure] = useState('')

  async function review(finding: LeakFinding, decision: LeakFinding['decision']) {
    if (saving) return
    setSaving(finding.findingKey)
    setFailure('')
    try {
      await onSaveReview(finding, decision)
    } catch (cause) {
      setFailure(cause instanceof StaleRecordError
        ? 'These payments or their review changed. Check the latest matches before deciding again.'
        : 'Review not saved. Check your browser storage and try the action again.')
    } finally {
      setSaving(null)
    }
  }

  return (
    <section className="panel insight leak" aria-labelledby="leak-title">
      <h2 id="leak-title"><i><ScanSearch size={21} /></i>MoneyLeak</h2>
      {failure && <p className="error" role="alert">{failure}</p>}
      {!findings.length ? (
        <p className="insight-caption">No matching charges yet. Add merchant names to expenses to check for duplicate or monthly payments.</p>
      ) : (
        <>
          <div aria-live="polite">
            {savings ? (
              <>
                <dl className="insight-totals">
                  <div><dt>Potential monthly savings</dt><dd>{money(savings.monthlyPaise)}</dd></div>
                  <div><dt>Potential annual savings</dt><dd>{money(savings.annualPaise)}</dd></div>
                </dl>
                <p className="insight-note">Only charges marked avoidable count. Annual savings assume 12 payments at the same price.</p>
              </>
            ) : <p className="error">{error}</p>}
          </div>
          {sections.map(({ kind, title }) => {
            const matches = findings.filter(finding => finding.kind === kind)
            if (!matches.length) return null
            return (
              <div className="leak-group" key={kind}>
                <h3>{title}</h3>
                {matches.map(finding => (
                  <details className="leak-finding" key={finding.findingKey}>
                    <summary>
                      <strong>{finding.merchant}</strong>
                      {finding.decision && <span className="review-state">{finding.decision === 'avoidable' ? 'Avoidable' : 'Dismissed'}</span>}
                      <strong>{money(finding.amountPaise)}</strong>
                      <ChevronDown size={17} aria-hidden="true" />
                    </summary>
                    <p>{finding.reason}
                      {finding.intervals.length > 0 && <> Days between charges: {finding.intervals.join(', ')}.</>}
                    </p>
                    <ul>
                      {finding.transactions.map(row => (
                        <li key={row.id}>
                          <time dateTime={row.date}>{displayDate(row.date)}</time>
                          <span>{row.description || row.category}{row.sourceRef && <> · {row.sourceRef}</>}</span>
                          <strong>{money(row.amountPaise)}</strong>
                        </li>
                      ))}
                    </ul>
                    <div className="review-controls" role="group" aria-label={`Review ${finding.merchant}`}>
                      {kind === 'monthly' && finding.decision !== 'avoidable' && (
                        <button className="primary" disabled={!!saving} onClick={() => void review(finding, 'avoidable')}>
                          Mark avoidable
                        </button>
                      )}
                      {finding.decision !== 'dismissed' && (
                        <button className="secondary" disabled={!!saving} onClick={() => void review(finding, 'dismissed')}>Dismiss</button>
                      )}
                      {finding.decision && (
                        <button className="text-button" disabled={!!saving} onClick={() => void review(finding, null)}>Undo review</button>
                      )}
                      {saving === finding.findingKey && <span role="status">Saving…</span>}
                    </div>
                  </details>
                ))}
              </div>
            )
          })}
        </>
      )}
    </section>
  )
}
