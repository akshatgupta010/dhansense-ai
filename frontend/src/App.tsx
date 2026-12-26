import { useEffect, useState } from 'react'
import { CalendarDays, Layers, Plus, ShieldCheck, UserRound } from 'lucide-react'
import { indiaBusinessDate } from './domain/dates'
import { createFinancialStorage } from './storage/db'
import type { FinancialSnapshot } from './storage/db'
import { LedgerView } from './features/LedgerView'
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
  const [editor, setEditor] = useState<Editor | BillAction | null>(null)
  const [failure, setFailure] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    storage.readSnapshot().then((data) => {
      if (active) setSnapshot(data)
    }).catch(() => {
      if (active) setFailure('Could not read this browser’s local data. Check storage permissions and retry.')
    })
    const checkDate = () => setToday(indiaBusinessDate(new Date()))
    const timer = window.setInterval(checkDate, 30000)
    window.addEventListener('focus', checkDate)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', checkDate)
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3500)
    return () => window.clearTimeout(timer)
  }, [notice])

  async function refreshAfterCommit(message: string) {
    try {
      setSnapshot(await storage.readSnapshot())
      setNotice(message)
    } catch {
      setFailure('Your change was saved, but the ledger could not refresh. Reload instead of saving again.')
    }
    setEditor(null)
  }

  async function refreshAfterConflict() {
    try {
      setSnapshot(await storage.readSnapshot())
    } catch {
      setFailure('Could not refresh changed records. Reload to see the latest bills and transactions.')
    }
  }

  const ready = snapshot !== null && !failure
  return (
    <>
      <header className="topbar">
        <div className="shell">
          <div className="brand"><span><Layers size={24} /></span>DhanSense<b>AI</b></div>
          <div className="local"><ShieldCheck size={17} />Stored locally</div>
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
          <LedgerView snapshot={snapshot} today={today} open={setEditor} />
        ) : <p role="status">Reading local records…</p>}
        <footer>Records stay in this browser and aren’t synced. Clearing site data removes them.</footer>
      </main>
      {snapshot && editor && (editor.kind === 'obligation' ? (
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
