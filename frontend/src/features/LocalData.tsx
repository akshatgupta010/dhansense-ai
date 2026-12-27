import { useState } from 'react'
import { RotateCcw, Trash2 } from 'lucide-react'
import { StaleRecordError, type createFinancialStorage } from '../storage/db'
import { EditorDialog } from './EditorDialog'

type Storage = ReturnType<typeof createFinancialStorage>
type Preview = Awaited<ReturnType<Storage['previewRestore']>>

interface Props {
  storage: Storage
  restore?: boolean
  onClose: () => void
  onCommitted: (message: string) => Promise<void>
}

function Summary({ counts }: { counts: Preview['current'] }) {
  return <p>{counts.profile ? 'Profile saved' : 'No profile'} · {counts.transactions} transactions
    {' · '}{counts.bills} bills · {counts.reviews} reviews</p>
}

export function LocalData({ storage, restore = false, onClose, onCommitted }: Props) {
  const [preview, setPreview] = useState<(Preview & { reset?: boolean }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reset = preview?.reset
  const scope = storage.dataset === 'demo' ? 'Sample' : 'Personal'
  const target = `${scope.toLowerCase()} data`
  const title = restore ? 'Restore a backup' : `Local data · ${scope}`
  const action = reset ? 'Reset sample data' : preview?.incoming ? `Replace ${target}` : `Clear ${target}`
  const emptyBackup = preview?.incoming && !Object.values(preview.incoming).some(Boolean)

  async function perform(operation: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await operation()
    } catch (cause) {
      if (cause instanceof StaleRecordError) {
        setPreview(null)
        setError('Local records changed. Review the latest data before confirming again.')
      } else {
        setError(cause instanceof RangeError ? cause.message : 'Could not complete this operation. Check the file and browser storage, then retry.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function submit() {
    if (preview) {
      await preview.confirm()
      await onCommitted(reset ? 'Sample data reset' : preview.incoming ? 'Backup restored' : 'Local data cleared')
      return
    }
    if (restore) return
    const blob = await storage.exportBackup()
    const link = document.createElement('a')
    link.download = `dhansense-${storage.dataset}-${new Date().toISOString().slice(0, 10)}.json`
    link.href = URL.createObjectURL(blob)
    try {
      link.click()
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    }
  }

  return (
    <EditorDialog title={preview ? `${action}?` : title}
      action={preview ? action : restore ? null : 'Export backup'} danger={!!preview}
      busy={busy} busyLabel="Working…" errors={{ form: error }} onClose={onClose}
      onSubmit={event => { event.preventDefault(); void perform(submit) }}>
      {preview ? (
        <div aria-live="polite">
          <h3>On this device</h3>
          <Summary counts={preview.current} />
          {preview.incoming && (
            <>
              <h3>{reset ? 'Fresh sample records' : 'Backup'} <span>{new Date(preview.exportedAt!).toLocaleString()}</span></h3>
              <Summary counts={preview.incoming} />
            </>
          )}
          {reset ? (
            <p className="data-warning">This replaces all sample edits and reviews with fresh examples. Personal data won’t change.</p>
          ) : (
            <p className="data-warning">
              {emptyBackup && 'This backup is empty. Restoring it will remove all current records. '}
              {preview.incoming
                ? 'This replaces all current records, not just matching ones. Nothing will be merged.'
                : 'This permanently removes these records from this browser. Downloaded backups and data held by providers are not deleted.'}
            </p>
          )}
        </div>
      ) : (
        <>
          {!restore && <p>Records are stored in this browser, not synced. A backup contains sensitive financial data and is not encrypted by DhanSense.</p>}
          <h3>{restore ? 'Personal data' : 'Restore from backup'}</h3>
          <p id="backup-help">Choose a DhanSense JSON backup up to 10 MiB. You’ll review it before replacing your {target}.</p>
          <input type="file" className="backup-picker" aria-label="Choose backup" aria-describedby="backup-help" accept=".json,application/json"
            onChange={event => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void perform(async () => setPreview(await storage.previewRestore(file)))
            }} />
          {!restore && <div className="data-controls">
            {storage.dataset === 'demo' && <button type="button" className="secondary"
              onClick={() => void perform(async () => {
                const next = await storage.previewSampleReset()
                setPreview({ ...next, reset: true })
              })}>
              <RotateCcw size={16} /> Reset sample data…
            </button>}
            <button type="button" className="secondary clear-data"
              onClick={() => void perform(async () => setPreview(await storage.previewClear()))}>
              <Trash2 size={16} /> Clear {target}…
            </button>
          </div>}
        </>
      )}
    </EditorDialog>
  )
}
