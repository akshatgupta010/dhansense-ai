import { useMemo, useState } from 'react'
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, ChevronDown, CircleAlert, ListFilter,
  FileUp, Pencil, ReceiptText, RotateCcw, Search, Trash2, Wallet,
} from 'lucide-react'
import { calculateLedger, isInflow } from '../domain/ledger'
import type { FinancialSnapshot } from '../storage/db'
import type { Editor } from './LedgerEditor'
import type { BillAction } from './ObligationEditor'
import { ObligationsPanel } from './ObligationsPanel'
import { SensePanel } from './SensePanel'
import { SpendGuard } from './SpendGuard'
import { MoneyRunway } from './MoneyRunway'
import { MoneyLeak } from './MoneyLeak'
import type { LeakFinding } from '../domain/moneyLeak'
import './Insights.css'
import type { TransactionInput } from '../storage/db'
import { displayDate, displayTime, money, typeLabels } from './format'

interface Props {
  snapshot: FinancialSnapshot
  today: string
  open: (editor: Editor | BillAction | { kind: 'csv' }) => void
  refreshSnapshot: () => Promise<void>
  onSaveReview: (finding: LeakFinding, decision: LeakFinding['decision']) => Promise<void>
  onSaveAiDrafts: (drafts: TransactionInput[], source: 'ai_text' | 'ai_voice') => Promise<void>
}

export function LedgerView({ snapshot, today, open, refreshSnapshot, onSaveAiDrafts, onSaveReview }: Props) {
  const { profile, transactions } = snapshot
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const { balancePaise, historicalIds, totals } = useMemo(
    () => calculateLedger(profile, transactions, today), [profile, transactions, today],
  )
  const query = search.trim().toLowerCase()
  const rows = transactions.filter((row) =>
    (!filter || row.type === filter) &&
    [row.description, row.category, row.merchant].some((value) => value?.toLowerCase().includes(query)),
  ).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))

  return (
    <>
      <div className="overview">
        <section className="balance">
          <div className="balance-label"><Wallet size={20} /> Recorded balance</div>
          {balancePaise === null ? (
            <>
              <strong className="amount">Not set</strong>
              <p>Set your starting balance to track your money.</p>
              <button className="white" onClick={() => open({ kind: 'profile' })}>
                Set opening balance <ArrowRight size={17} />
              </button>
              {profile?.ledgerUpdatedAt && (
                <div className="balance-dates">Last ledger change: {displayTime(profile.ledgerUpdatedAt)}</div>
              )}
            </>
          ) : (
            <>
              <strong className="amount">{money(balancePaise)}</strong>
              <p>Based on your records, not a live bank balance.</p>
              <div className="balance-dates">
                {profile?.balanceDate && <span>Opening date: {displayDate(profile.balanceDate)}</span>}
                {profile?.ledgerUpdatedAt && <span>Last ledger change: {displayTime(profile.ledgerUpdatedAt)}</span>}
              </div>
            </>
          )}
        </section>
        <section className="panel summary">
          <div className="section-heading"><h2>Activity summary</h2><span>All time</span></div>
          <div className="flow-totals">
            <div>
              <span><i className="in"><ArrowDownLeft size={18} /></i>Income</span>
              <strong>{money(totals.income)}</strong>
            </div>
            <div>
              <span><i className="out"><ArrowUpRight size={18} /></i>Expenses</span>
              <strong>{money(totals.expense)}</strong>
            </div>
          </div>
          <div className="minor-totals">
            <div><span>Refunds</span><strong>{money(totals.refund)}</strong></div>
            <div><span>Transfers in</span><strong>{money(totals.transfer_in)}</strong></div>
            <div><span>Transfers out</span><strong>{money(totals.transfer_out)}</strong></div>
          </div>
        </section>
      </div>
      {profile?.nextIncomeDate && profile.nextIncomeDate <= today && (
        <p className="warning"><CircleAlert size={18} />Update your next income date before planning ahead.</p>
      )}
      <SensePanel snapshot={snapshot} today={today} onSaveDrafts={onSaveAiDrafts}
        onOpenManual={() => open({ kind: 'transaction' })}
        onOpenProfile={() => open({ kind: 'profile' })} />
      <SpendGuard snapshot={snapshot} today={today} refreshSnapshot={refreshSnapshot}
        openProfile={() => open({ kind: 'profile' })} />
      <div className="insights">
        <MoneyRunway snapshot={snapshot} today={today} openProfile={() => open({ kind: 'profile' })} />
        <MoneyLeak snapshot={snapshot} today={today} onSaveReview={onSaveReview} />
      </div>
      <ObligationsPanel snapshot={snapshot} today={today} open={open} />
      <section className="panel history">
        <div className="section-heading">
          <div className="section-heading transaction-heading">
            <h2>Transactions</h2>
            <button className="secondary" onClick={() => open({ kind: 'csv' })}>
              <FileUp size={16} /> Import CSV
            </button>
          </div>
          <div className="tools">
            <label className="search">
              <Search size={17} />
              <input type="search" aria-label="Search transactions" placeholder="Search transactions"
                value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <label className="filter">
              <ListFilter size={17} />
              <select aria-label="Filter by type" value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="">All types</option>
                {Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <ChevronDown size={14} />
            </label>
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="empty">
            <div className="receipt"><ReceiptText size={38} strokeWidth={1.6} /></div>
            <h3>{transactions.length ? 'No matching transactions' : 'No transactions yet'}</h3>
            {transactions.length ? (
              <button className="text-button" onClick={() => { setFilter(''); setSearch('') }}>Clear filters</button>
            ) : <p>Add your first transaction to see it here.</p>}
          </div>
        ) : (
          <ul className="entries">
            {rows.map((row) => {
              const inflow = isInflow(row.type)
              const Icon = row.type === 'refund' ? RotateCcw : inflow ? ArrowDownLeft : ArrowUpRight
              return (
                <li key={row.id}>
                  <i className={inflow ? 'in' : 'out'}><Icon size={19} /></i>
                  <div className="details">
                    <strong>{row.description || row.category}</strong>
                    <span>{[row.merchant, row.description && row.category, typeLabels[row.type]].filter(Boolean).join(' · ')}</span>
                    {historicalIds.has(row.id) && <small>Historical only</small>}
                  </div>
                  <time dateTime={row.date}>{displayDate(row.date)}</time>
                  <strong className={inflow ? 'credit' : ''}>{inflow ? '+' : '−'}{money(row.amountPaise)}</strong>
                  <div className="row-buttons">
                    <button aria-label={`Edit ${row.description || row.category}`}
                      onClick={() => open({ kind: 'transaction', row })}><Pencil size={16} /></button>
                    <button aria-label={`Delete ${row.description || row.category}`}
                      onClick={() => open({ kind: 'delete', row })}><Trash2 size={16} /></button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </>
  )
}
