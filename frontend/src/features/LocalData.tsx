import { useState } from 'react'
import { StaleRecordError, type createFinancialStorage } from '../storage/db'
import { EditorDialog } from './EditorDialog'

type Storage = ReturnType<typeof createFinancialStorage>
type Preview = Awaited<ReturnType<Storage['previewRestore']>>

interface Props {
  storage: Storage
  onClose: () => void
  onCommitted: (message: string) => Promise<void>
}

function Summary({ counts }: { counts: Preview['current'] }) {
  return <p>{counts.profile ? 'Profile saved' : 'No profile'} · {counts.transactions} transactions
    {' · '}{counts.bills} bills · {counts.reviews} reviews</p>
}

export function LocalData({ storage, onClose, onCommitted }: Props) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const target = `${storage.dataset} data`
  const action = preview?.incoming ? `Replace ${target}` : `Clear ${target}`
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
      await onCommitted(preview.incoming ? 'Backup restored' : 'Local data cleared')
      return
    }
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
    <EditorDialog title={preview ? `${action}?` : `Local data · ${storage.dataset}`}
      action={preview ? action : 'Export backup'} danger={!!preview}
      busy={busy} busyLabel="Working…" errors={{ form: error }} onClose={onClose}
      onSubmit={event => { event.preventDefault(); void perform(submit) }}>
      {preview ? (
        <div aria-live="polite">
          <h3>On this device</h3>
          <Summary counts={preview.current} />
          {preview.incoming && (
            <>
              <h3>Backup <span>{new Date(preview.exportedAt!).toLocaleString()}</span></h3>
              <Summary counts={preview.incoming} />
            </>
          )}
          <p className="data-warning">
            {emptyBackup && 'This backup is empty. Restoring it will remove all current records. '}
            {preview.incoming
              ? 'This replaces all current records, not just matching ones. Nothing will be merged.'
              : 'This permanently removes these records from this browser. Downloaded backups and data held by providers are not deleted.'}
          </p>
        </div>
      ) : (
        <>
          <p>Records are stored in this browser, not synced. A backup contains sensitive financial data and is not encrypted by DhanSense.</p>
          <h3>Restore from backup</h3>
          <p>Choose a JSON file up to 10 MiB to preview the replacement.</p>
          <input type="file" className="backup-picker" aria-label="Choose backup" accept=".json,application/json"
            onChange={event => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void perform(async () => setPreview(await storage.previewRestore(file)))
            }} />
          <button type="button" className="secondary clear-data"
            onClick={() => void perform(async () => setPreview(await storage.previewClear()))}>
            Clear {target}…
          </button>
        </>
      )}
    </EditorDialog>
  )
}
