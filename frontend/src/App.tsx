import { useEffect, useState } from 'react'
import { CalendarDays, Layers, Plus, ShieldCheck, UserRound } from 'lucide-react'
import { indiaBusinessDate } from './domain/dates'
import { createFinancialStorage, StaleRecordError } from './storage/db'
import type { LeakFinding } from './domain/moneyLeak'
import type { FinancialSnapshot, TransactionInput } from './storage/db'
import { LedgerView } from './features/LedgerView'
import { CsvImport } from './features/CsvImport'
import { LocalData } from './features/LocalData'
import { LedgerEditor } from './features/LedgerEditor'
import type { Editor } from './features/LedgerEditor'
import { ObligationEditor } from './features/ObligationEditor'
import type { BillAction } from './features/ObligationEditor'
import { displayDate } from './features/format'
import './App.css'

const storage = createFinancialStorage('personal')

function App() {
  const [today, setToday] = useState(() => indiaBusinessDate(new Date()))
  const [snapshot, setSnapshot] = useState<FinancialSnapshot | null>(null)
  const [editor, setEditor] = useState<Editor | BillAction | { kind: 'csv' } | { kind: 'data' } | null>(null)
  const [datasetRevision, setDatasetRevision] = useState(0)
  const [failure, setFailure] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    // Keep the Overview current across tabs without changing an editor's
    // original snapshot while the user is reviewing a write.
    if (editor) return
    const subscription = storage.snapshots.subscribe({
      next: setSnapshot,
      error: () => setFailure('Could not read this browser’s local data. Check storage permissions and retry.'),
    })
    return () => subscription.unsubscribe()
  }, [editor])

  useEffect(() => {
    const checkDate = () => setToday(indiaBusinessDate(new Date()))
    const timer = window.setInterval(checkDate, 30000)
    window.addEventListener('focus', checkDate)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', checkDate)
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3500)
    return () => window.clearTimeout(timer)
  }, [notice])

  async function refreshSnapshot() {
    const latest = await storage.readSnapshot()
    setToday(indiaBusinessDate(new Date()))
    setSnapshot(latest)
  }

  async function refreshAfterCommit(message: string) {
    try {
      await refreshSnapshot()
      setNotice(message)
    } catch {
      setFailure('Your change was saved, but the ledger could not refresh. Reload instead of saving again.')
    }
    setEditor(null)
  }

  async function refreshAfterConflict() {
    try {
      await refreshSnapshot()
    } catch {
      setFailure('Could not refresh changed records. Reload to see the latest bills and transactions.')
    }
  }

  async function saveAiDrafts(drafts: TransactionInput[], source: 'ai_text' | 'ai_voice') {
    const count = await storage.addAiTransactions(drafts, source)
    await refreshAfterCommit(`Saved ${count} ${count === 1 ? 'transaction' : 'transactions'} from Sense AI`)
  }

  async function saveReview(finding: LeakFinding, decision: LeakFinding['decision']) {
    try {
      await storage.saveFindingReview(finding, decision)
    } catch (error) {
      if (error instanceof StaleRecordError) await refreshAfterConflict()
      throw error
    }
    // An inline review must not close an editor opened while the write was pending.
    try {
      await refreshSnapshot()
      setNotice(decision ? 'Review saved' : 'Review removed')
    } catch {
      setFailure('Your review was saved, but the overview could not refresh. Reload to see it.')
    }
  }

  const ready = snapshot !== null && !failure
  return (
    <>
      <header className="topbar">
        <div className="shell">
          <div className="brand"><span><Layers size={24} /></span>DhanSense<b>AI</b></div>
          <button className="secondary local" disabled={!ready} aria-label="Local data"
            onClick={() => setEditor({ kind: 'data' })}>
            <ShieldCheck size={17} /><span className="full-label">Local data</span>
            <span className="short-label">Data</span>
          </button>
          <button className="secondary" aria-label="Financial profile" disabled={!ready}
            onClick={() => setEditor({ kind: 'profile' })}>
            <UserRound size={17} /> <span className="full-label">Financial profile</span>
            <span className="short-label">Profile</span>
          </button>
        </div>
      </header>
      <main className="shell">
        <div className="page-heading">
          <div>
            <h1>Overview</h1>
            <span><CalendarDays size={16} />{displayDate(today)}</span>
          </div>
          <button className="primary" disabled={!ready} onClick={() => setEditor({ kind: 'transaction' })}>
            <Plus size={19} /> Add transaction
          </button>
        </div>
        {failure ? (
          <div className="panel empty" role="alert">
            <p>{failure}</p>
            <button className="secondary" onClick={() => window.location.reload()}>Reload</button>
          </div>
        ) : snapshot ? (
          <LedgerView key={datasetRevision} snapshot={snapshot} today={today} open={setEditor}
            refreshSnapshot={refreshSnapshot} onSaveAiDrafts={saveAiDrafts} onSaveReview={saveReview} />
        ) : <p role="status">Reading local records…</p>}
        <footer>Records stay in this browser and aren’t synced. Clearing site data removes them.</footer>
      </main>
      {editor?.kind === 'csv' && (
        <CsvImport storage={storage} today={today}
          onClose={() => setEditor(null)} onCommitted={refreshAfterCommit} />
      )}
      {editor?.kind === 'data' && (
        <LocalData storage={storage} onClose={() => setEditor(null)} onCommitted={async message => {
          await refreshAfterCommit(message)
          setDatasetRevision(previous => previous + 1)
        }} />
      )}
      {snapshot && editor && editor.kind !== 'csv' && editor.kind !== 'data' && (editor.kind === 'obligation' ? (
        <ObligationEditor editor={editor} today={today} snapshot={snapshot} storage={storage}
          onClose={() => setEditor(null)} onCommitted={refreshAfterCommit} onConflict={refreshAfterConflict} />
      ) : (
        <LedgerEditor editor={editor} today={today} snapshot={snapshot} storage={storage}
          onClose={() => setEditor(null)} onCommitted={refreshAfterCommit} />
      ))}
      {notice && <div className="toast" role="status">{notice}</div>}
    </>
  )
}

export default App
