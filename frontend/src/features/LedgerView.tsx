import { useMemo, useState } from 'react'
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, ChevronDown, CircleAlert, ListFilter,
  FileUp, FlaskConical, LockKeyhole, Pencil, Plus, ReceiptText, RotateCcw, Search, Trash2, Wallet,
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
import walletArt from '../assets/wallet.webp'

interface Props {
  snapshot: FinancialSnapshot
  today: string
  welcome: boolean
  demo: boolean
  onTrySample: () => void
  onRestore: () => void
  open: (editor: Editor | BillAction | { kind: 'csv' }) => void
  refreshSnapshot: () => Promise<void>
  onSaveReview: (finding: LeakFinding, decision: LeakFinding['decision']) => Promise<void>
  onSaveAiDrafts: (drafts: TransactionInput[], source: 'ai_text' | 'ai_voice', notice: string) => Promise<void>
}

export function LedgerView({
  snapshot, today, welcome, demo, onTrySample, onRestore, open, refreshSnapshot, onSaveAiDrafts, onSaveReview,
}: Props) {
  const { profile, transactions } = snapshot
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const { balancePaise, historicalIds, totals } = useMemo(
    () => calculateLedger(profile, transactions, today), [profile, transactions, today],
  )
  const query = search.trim().toLowerCase()
  const openProfile = () => open({ kind: 'profile' })
  const needsPayday = !profile?.nextIncomeDate || profile.nextIncomeDate <= today
  const needsEstimates = profile?.dailyEssentialPaise === undefined || profile.reservePaise === undefined
  const rows = transactions.filter((row) =>
    (!filter || row.type === filter) &&
    [row.description, row.category, row.merchant].some((value) => value?.toLowerCase().includes(query)),
  ).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))

  return (
    <>
      {welcome ? (
        <section className="panel welcome" aria-labelledby="welcome-title">
          <div className="welcome-copy">
            <h2 id="welcome-title">See what you can spend<br /> before payday.</h2>
            <p>Plan for bills, protect your savings and check purchases before you make them.</p>
            <div className="welcome-actions">
              <button className="primary" onClick={openProfile}>Set up my finances <ArrowRight size={17} /></button>
              <button className="secondary" onClick={onTrySample}><FlaskConical size={16} /> Try with sample data</button>
            </div>
            <div className="welcome-note">
              <span><LockKeyhole size={14} /> Stored in this browser only</span>
              <button className="text-button" onClick={onRestore}>Restore a backup</button>
            </div>
          </div>
          <img src={walletArt} width="960" height="640" alt="" />
        </section>
      ) : <div className="overview">
        <section className="balance">
          <div className="balance-label"><Wallet size={20} /> Recorded balance</div>
          {balancePaise === null ? (
            <>
              <strong className="amount">Not set</strong>
              <p>Set your starting balance to track your money.</p>
              <button className="text-button" onClick={openProfile}>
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
              {needsPayday || needsEstimates ? (
                <button className="text-button" onClick={openProfile}>
                  {needsPayday ? 'Update next payday' : 'Complete planning details'} <ArrowRight size={16} />
                </button>
              ) : (
                <a className="text-button" href="#purchase-price">Check a purchase <ArrowRight size={16} /></a>
              )}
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
      </div>}
      {profile?.nextIncomeDate && profile.nextIncomeDate <= today && (
        <p className="warning"><CircleAlert size={18} />{demo
          ? 'Payday has passed. Update the profile or reset the example in Manage sample data.'
          : 'Update your next income date before planning ahead.'}</p>
      )}
      <div className="insights">
        <SpendGuard snapshot={snapshot} today={today} refreshSnapshot={refreshSnapshot}
          openProfile={openProfile} demo={demo} />
        <MoneyRunway snapshot={snapshot} today={today} openProfile={openProfile} />
      </div>
      <div className="insights">
        <ObligationsPanel snapshot={snapshot} today={today} open={open} />
        <MoneyLeak snapshot={snapshot} today={today} onSaveReview={onSaveReview} />
      </div>
      <SensePanel snapshot={snapshot} today={today} onSaveDrafts={onSaveAiDrafts}
        onOpenManual={() => open({ kind: 'transaction' })}
        onOpenProfile={openProfile} />
      <section className="panel history" id="transactions" tabIndex={-1} aria-labelledby="history-title">
        <div className="section-heading">
          <div className="section-heading transaction-heading">
            <h2 id="history-title">Transactions</h2>
            <button className="secondary" onClick={() => open({ kind: 'csv' })}>
              <FileUp size={16} /> Import CSV
            </button>
            <button className="text-button" onClick={() => open({ kind: 'transaction' })}>
              <Plus size={16} /> Add entry
            </button>
          </div>
          <div className="tools">
            <label className="search">
              <Search size={17} />
              <input type="search" aria-label="Search transactions" placeholder="Search"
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
                    <button title="Edit transaction" aria-label={`Edit ${row.description || row.category}`}
                      onClick={() => open({ kind: 'transaction', row })}><Pencil size={16} /></button>
                    <button title="Delete transaction" aria-label={`Delete ${row.description || row.category}`}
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
