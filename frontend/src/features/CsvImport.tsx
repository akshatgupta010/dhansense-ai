import { useState } from 'react'
import type { FormEvent } from 'react'
import type { Transaction } from '../domain/records'
import { csvHeader, parseCsv } from '../ingestion/csv'
import type { CsvDraft, CsvFields } from '../ingestion/csv'
import { reviewCsv, selectable } from '../ingestion/review'
import type { ReviewedRow, RowStatus } from '../ingestion/review'
import { StaleRecordError } from '../storage/db'
import type { createFinancialStorage } from '../storage/db'
import { EditorDialog, Field } from './EditorDialog'
import { money, typeLabels } from './format'
import './CsvImport.css'

interface Props {
  storage: ReturnType<typeof createFinancialStorage>
  today: string
  onClose: () => void
  onCommitted: (message: string) => Promise<void>
}

const labels: Record<RowStatus, string> = {
  ready: 'Ready', invalid: 'Invalid', repeat: 'Repeat', conflict: 'Conflict', overlap: 'Possible overlap',
}
const pageSize = 25

function readyKeys(rows: ReviewedRow[]) {
  return new Set(rows.filter((row) => row.status === 'ready').map((row) => row.draft.provenance.importRowKey))
}

function RowFields({ draft }: { draft: CsvDraft }) {
  const { fields } = draft
  return (
    <>
      <p>Line {draft.line} · Changes apply to this import only.</p>
      <div className="form-grid">
        <Field name="date" label="Date (YYYY-MM-DD)" kind="text" value={fields.date} errors={{}} />
        <label className="field">Type
          <select name="type" defaultValue={fields.type}>
            {!Object.hasOwn(typeLabels, fields.type) && <option value={fields.type}>{fields.type || 'Select a type'}</option>}
            {Object.entries(typeLabels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
          </select>
        </label>
        <Field name="amount" label="Amount (₹)" value={fields.amount} errors={{}} />
        <Field name="merchant" label="Merchant" kind="text" value={fields.merchant} maxLength={80} errors={{}} />
        <label className="field">Description
          <textarea name="description" defaultValue={fields.description} maxLength={200} />
        </label>
        <Field name="category" label="Category" kind="text" value={fields.category} maxLength={80} errors={{}} />
      </div>
    </>
  )
}

interface PreviewProps {
  rows: ReviewedRow[]
  selected: Set<string>
  onSelect: (keys: Set<string>) => void
  onEdit: (draft: CsvDraft) => void
}

function CsvPreview({ rows, selected, onSelect, onEdit }: PreviewProps) {
  const [page, setPage] = useState(0)
  const [filter, setFilter] = useState('')
  const filtered = rows.filter((row) => !filter || row.status === filter)
  const start = page * pageSize

  function toggle(key: string) {
    const next = new Set(selected)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    onSelect(next)
  }

  return (
    <>
      <div className="csv-tools">
        <select aria-label="Filter import rows" value={filter} onChange={(event) => {
          setFilter(event.target.value)
          setPage(0)
        }}>
          <option value="">All rows ({rows.length})</option>
          {Object.entries(labels).map(([status, label]) => (
            <option key={status} value={status}>{label} ({rows.filter((row) => row.status === status).length})</option>
          ))}
        </select>
        <button type="button" className="text-button" onClick={() => onSelect(readyKeys(rows))}>Select ready only</button>
        <button type="button" className="text-button" onClick={() => onSelect(new Set())}>Clear selection</button>
      </div>
      <ul className="csv-rows">
        {filtered.slice(start, start + pageSize).map((row) => {
          const { draft, status, reason } = row
          const { fields, provenance } = draft
          const key = provenance.importRowKey
          return (
            <li key={key}>
              <label>
                <input type="checkbox" aria-label={`Import line ${draft.line}`} disabled={!selectable(row)}
                  checked={selected.has(key)} onChange={() => toggle(key)} />
              </label>
              <div className="csv-details">
                <strong>Line {draft.line} · {fields.description || fields.category || 'No description'}</strong>
                <p>{[fields.date, fields.type, fields.merchant, fields.category, provenance.sourceRef].filter(Boolean).join(' · ')}</p>
                {draft.suggestion && fields.category === draft.suggestion && <p>Category suggested from description</p>}
                <span className={`csv-status ${status}`}>{labels[status]}</span>
                {reason && <p>{reason}</p>}
              </div>
              <strong>{row.fields ? money(row.fields.amountPaise) : fields.amount || '—'}</strong>
              {status !== 'repeat' && status !== 'conflict' && !draft.formatError && (
                <button className="text-button" type="button" aria-label={`Edit line ${draft.line}`}
                  onClick={() => onEdit(draft)}>Edit</button>
              )}
            </li>
          )
        })}
      </ul>
      {!filtered.length && <p>No rows in this group.</p>}
      {filtered.length > pageSize && (
        <div className="csv-tools">
          <button type="button" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
          <span>{start + 1}–{Math.min(start + pageSize, filtered.length)} of {filtered.length}</span>
          <button type="button" disabled={start + pageSize >= filtered.length} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  )
}

export function CsvImport({ storage, today, onClose, onCommitted }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [namespace, setNamespace] = useState('')
  const [preview, setPreview] = useState<ReviewedRow[]>([])
  const [ledger, setLedger] = useState<Transaction[]>([])
  const [selected, setSelected] = useState(new Set<string>())
  const [editing, setEditing] = useState<CsvDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reviewing = preview.length > 0

  async function loadPreview(drafts: CsvDraft[]) {
    const snapshot = await storage.readSnapshot()
    const rows = reviewCsv(drafts, snapshot.transactions, today)
    setLedger(snapshot.transactions)
    setPreview(rows)
    setSelected(reviewing ? new Set() : readyKeys(rows))
  }

  function correctRow(draft: CsvDraft, form: HTMLFormElement) {
    const values = new FormData(form)
    const fields = { ...draft.fields }
    for (const key of Object.keys(fields) as (keyof CsvFields)[]) {
      fields[key] = String(values.get(key) ?? '').trim()
    }
    const drafts = preview.map((row) => row.draft === draft ? { ...draft, fields } : row.draft)
    const rows = reviewCsv(drafts, ledger, today)
    const corrected = rows.find((row) => row.draft.line === draft.line)!
    if (corrected.status === 'invalid') {
      setError(corrected.reason ?? 'Check the row details.')
      return
    }
    // Keep unrelated choices but require a fresh decision for changed overlaps.
    const next = new Set<string>()
    for (const [index, row] of rows.entries()) {
      const key = row.draft.provenance.importRowKey
      if (row.status === 'ready' && (selected.has(key) || row === corrected)) next.add(key)
      if (row.status === 'overlap' && selected.has(key) && row.evidence === preview[index].evidence) {
        next.add(key)
      }
    }
    setSelected(next)
    setPreview(rows)
    setEditing(null)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !file) return
    setError('')
    if (editing) return correctRow(editing, event.currentTarget)
    setBusy(true)
    try {
      if (!reviewing) {
        await loadPreview(await parseCsv(file, namespace))
        return
      }
      if (!selected.size) return
      const { saved, skipped } = await storage.importCsv(preview, selected)
      await onCommitted(`Imported ${saved} · Skipped ${skipped}`)
    } catch (cause) {
      if (cause instanceof StaleRecordError) {
        try {
          await loadPreview(preview.map((row) => row.draft))
          setError('Records changed. Nothing was imported. Review the refreshed rows and select again.')
        } catch {
          setPreview([])
          setError('Could not refresh local records. Try previewing the file again.')
        }
      } else if (cause instanceof RangeError || (!reviewing && cause instanceof Error)) {
        setError(cause.message)
      } else {
        setError('Nothing was imported. Check browser storage and try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  function back() {
    setError('')
    if (editing) setEditing(null)
    else setPreview([])
  }

  const title = editing ? 'Edit transaction' : reviewing ? 'Review CSV' : 'Import CSV'
  const action = editing ? 'Apply correction' : reviewing ? `Import selected (${selected.size})` : 'Preview CSV'
  return (
    <EditorDialog className={reviewing && !editing ? 'csv-preview' : 'csv-import'}
      title={title} action={action} errors={{ form: error }} busy={busy} sample={storage.dataset === 'demo'}
      disableSubmit={!file || (reviewing && !editing && !selected.size)}
      busyLabel={reviewing ? 'Importing…' : 'Reading…'}
      onSubmit={submit} onClose={onClose} onBack={reviewing ? back : undefined}>
      <div hidden={reviewing}>
        <p>Choose a UTF-8 CSV with this header. Up to 2 MiB and 5,000 transactions. Your file stays in this browser.</p>
        <code>{csvHeader}</code>
        <label className="field">CSV file
          <input type="file" accept=".csv,text/csv" onChange={(event) => {
            setFile(event.target.files?.[0] ?? null)
            setError('')
          }} />
        </label>
        <label className="field">Source name (optional)
          <input value={namespace} maxLength={80} placeholder="e.g. Campus wallet"
            onChange={(event) => setNamespace(event.target.value)} />
        </label>
        <p>Use the same name across exports only if that source assigns unique transaction references.</p>
      </div>
      {editing ? <RowFields draft={editing} /> : reviewing && (
        <>
          <p><strong>{file?.name}</strong> · {storage.dataset === 'personal' ? 'Personal' : 'Sample'} ledger</p>
          <p>Only checked rows will be saved. Select possible overlaps only if they’re separate payments.</p>
          <CsvPreview rows={preview} selected={selected} onSelect={setSelected}
            onEdit={(draft) => { setError(''); setEditing(draft) }} />
        </>
      )}
    </EditorDialog>
  )
}
