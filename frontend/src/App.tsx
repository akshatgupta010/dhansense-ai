import { useEffect, useState } from 'react'
import { CalendarDays, ChevronDown, Database, Layers, Plus, Sparkles, UserRound, Wallet } from 'lucide-react'
import { indiaBusinessDate } from './domain/dates'
import { createFinancialStorage, StaleRecordError } from './storage/db'
import type { LeakFinding } from './domain/moneyLeak'
import type { Dataset, FinancialSnapshot, TransactionInput } from './storage/db'
import { LedgerView } from './features/LedgerView'
import { CsvImport } from './features/CsvImport'
import { LocalData } from './features/LocalData'
import { LedgerEditor } from './features/LedgerEditor'
import type { Editor } from './features/LedgerEditor'
import { ObligationEditor } from './features/ObligationEditor'
import type { BillAction } from './features/ObligationEditor'
import { displayDate } from './features/format'
import './App.css'

// These connections are lazy: only the selected database is opened on first read.
const ledgers = {
  personal: createFinancialStorage('personal'),
  demo: createFinancialStorage('demo', { seedDemo: true }),
}

function initialDataset(): Dataset {
  try {
    return sessionStorage.getItem('dhansense-dataset') === 'demo' ? 'demo' : 'personal'
  } catch {
    return 'personal'
  }
}

function SectionLinks() {
  const [active, setActive] = useState('overview')
  useEffect(() => {
    const sections = ['bills', 'sense-ai', 'transactions']
    function updateActive() {
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1
      // Short pages can reach the bottom before an anchor reaches the header.
      const target = window.location.hash.slice(1)
      const selected = atEnd && sections.includes(target) ? document.getElementById(target) : null
      if (selected && selected.getBoundingClientRect().top >= 0) {
        setActive(target)
        return
      }
      const current = sections.findLast(id => {
        const section = document.getElementById(id)
        return section && section.getBoundingClientRect().top <= 140
      })
      setActive(atEnd && window.scrollY > 0 ? 'transactions' : current ?? 'overview')
    }
    updateActive()
    window.addEventListener('scroll', updateActive, { passive: true })
    window.addEventListener('resize', updateActive)
    window.addEventListener('hashchange', updateActive)
    return () => {
      window.removeEventListener('scroll', updateActive)
      window.removeEventListener('resize', updateActive)
      window.removeEventListener('hashchange', updateActive)
    }
  }, [])

  return (
    <nav aria-label="Jump to section">
      <a href="#overview" aria-current={active === 'overview' ? 'location' : undefined}>Overview</a>
      <a href="#bills" aria-current={active === 'bills' ? 'location' : undefined}>Bills</a>
      <a href="#sense-ai" aria-current={active === 'sense-ai' ? 'location' : undefined}><Sparkles size={15} /> Sense AI</a>
      <a href="#transactions" aria-current={active === 'transactions' ? 'location' : undefined}>Transactions</a>
    </nav>
  )
}

function App() {
  const [dataset, setDataset] = useState(initialDataset)
  function switchDataset(next: Dataset) {
    try {
      sessionStorage.setItem('dhansense-dataset', next)
    } catch {
      // Storage preferences can be blocked independently of IndexedDB.
    }
    setDataset(next)
    window.scrollTo(0, 0)
  }

  // A new session drops drafts, pending results and editors. In-flight writes
  // stay bound to the original database even if their completion arrives late.
  return <LedgerSession key={dataset} storage={ledgers[dataset]} switchDataset={switchDataset} />
}

function LedgerSession({ storage, switchDataset }: {
  storage: ReturnType<typeof createFinancialStorage>
  switchDataset: (dataset: Dataset) => void
}) {
  const demo = storage.dataset === 'demo'
  const [today, setToday] = useState(() => indiaBusinessDate(new Date()))
  const [snapshot, setSnapshot] = useState<FinancialSnapshot | null>(null)
  const [editor, setEditor] = useState<Editor | BillAction | { kind: 'csv' } | { kind: 'data'; restore?: boolean } | null>(null)
  const [datasetRevision, setDatasetRevision] = useState(0)
  const [failure, setFailure] = useState(() => {
    // Without an IndexedDB implementation, liveQuery may never emit a snapshot.
    try {
      if (window.indexedDB) return ''
    } catch {
      // Some private browsing policies block even reading the property.
    }
    return 'Local storage is unavailable. Allow site storage or use a browser with IndexedDB, then reload.'
  })
  const [notice, setNotice] = useState('')

  useEffect(() => {
    // Keep the Overview current across tabs without changing an editor's
    // original snapshot while the user is reviewing a write.
    if (editor || failure) return
    const subscription = storage.snapshots.subscribe({
      next: setSnapshot,
      error: () => setFailure('Could not read this browser’s local data. Check storage permissions and retry.'),
    })
    return () => subscription.unsubscribe()
  }, [editor, failure, storage])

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
  const empty = ready && !snapshot.profile && !snapshot.transactions.length
    && !snapshot.obligations.length && !snapshot.reviews.length
  const welcome = !demo && empty
  return (
    <>
      <a href="#overview" className="skip-link">Skip to overview</a>
      <header className="topbar">
        <div className="shell">
          <a href="#overview" className="brand"><Layers size={27} strokeWidth={2.4} />DhanSense <b>AI</b></a>
          {ready && <SectionLinks />}
          <div className="header-tools">
            <label className="dataset">
              <Wallet size={16} />
              <select aria-label="Active ledger" value={storage.dataset}
                onChange={event => switchDataset(event.target.value === 'demo' ? 'demo' : 'personal')}>
                <option value="personal">Personal</option>
                <option value="demo">Sample data</option>
              </select>
              <ChevronDown size={15} />
            </label>
            <button className="icon-button" disabled={!ready} aria-label="Local data" title="Local data and backups"
              onClick={() => setEditor({ kind: 'data' })}><Database size={19} /></button>
            <button className="icon-button" aria-label="Financial profile" title="Financial profile" disabled={!ready}
              onClick={() => setEditor({ kind: 'profile' })}><UserRound size={20} /></button>
          </div>
        </div>
      </header>
      <main className="shell" id="overview" tabIndex={-1}>
        {demo && (
          <div className="sample-banner">
            <span><strong>Sample data</strong> · {empty
              ? 'This ledger is empty. Choose Manage sample data to reset the examples.'
              : 'Changes here won’t affect your personal records.'}</span>
            <button className="text-button" disabled={!ready} onClick={() => setEditor({ kind: 'data' })}>Manage sample data</button>
            <button className="text-button" onClick={() => switchDataset('personal')}>Switch to personal</button>
          </div>
        )}
        <div className="page-heading">
          <div>
            <h1>Overview</h1>
            <span><CalendarDays size={16} />{displayDate(today)}</span>
          </div>
          <button className={welcome ? 'secondary' : 'primary'} disabled={!ready} onClick={() => setEditor({ kind: 'transaction' })}>
            <Plus size={18} /> Add transaction
          </button>
        </div>
        {failure ? (
          <div className="panel empty" role="alert">
            <p>{failure}</p>
            <button className="secondary" onClick={() => window.location.reload()}>Reload</button>
          </div>
        ) : snapshot ? (
          <LedgerView key={datasetRevision} snapshot={snapshot} today={today} open={setEditor}
            welcome={welcome} demo={demo} onTrySample={() => switchDataset('demo')}
            onRestore={() => setEditor({ kind: 'data', restore: true })}
            refreshSnapshot={refreshSnapshot} onSaveAiDrafts={saveAiDrafts} onSaveReview={saveReview} />
        ) : <p role="status">Reading local records…</p>}
        <footer>Your ledger stays in this browser. It isn’t synced. Clearing site data removes it.</footer>
      </main>
      {editor?.kind === 'csv' && (
        <CsvImport storage={storage} today={today}
          onClose={() => setEditor(null)} onCommitted={refreshAfterCommit} />
      )}
      {editor?.kind === 'data' && (
        <LocalData storage={storage} restore={editor.restore} onClose={() => setEditor(null)} onCommitted={async message => {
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
