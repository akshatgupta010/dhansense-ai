import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Check, CircleAlert, Mic, Sparkles, Square, Upload } from 'lucide-react'
import { isCalendarDate } from '../domain/dates'
import { parseRupees } from '../domain/money'
import type { PlanningSnapshot, Transaction } from '../domain/records'
import { checkPurchase } from '../domain/spendGuard'
import { transactionMatchKey } from '../ingestion/review'
import {
  convertBlobToWav16kMono,
  MAX_RECORDING_SECONDS,
  startMicrophoneRecording,
} from '../sense/audio'
import type { RecordingSession } from '../sense/audio'
import {
  SenseApiError,
  submitSenseText,
  submitSenseVoice,
} from '../sense/client'
import type { SenseDraft, SenseLanguage, SenseResult } from '../sense/client'
import { explainFinancesLocally, explainPurchaseResult } from '../sense/explanations'
import type { TransactionInput } from '../storage/db'
import { Field } from './EditorDialog'
import { moneyInput, typeLabels } from './format'
import './SensePanel.css'

interface Props {
  snapshot: PlanningSnapshot
  today: string
  onSaveDrafts: (drafts: TransactionInput[], source: 'ai_text' | 'ai_voice') => Promise<void>
  onOpenManual: () => void
  onOpenProfile: () => void
}

interface EditableDraft {
  id: string
  selected: boolean
  date: string
  type: Transaction['type']
  amount: string
  description: string
  merchant: string
  category: string
}

const samplePrompt = 'Aaj petrol pe 200 aur lunch pe 150 rupaye kharch kiye'

const missingFieldLabels: Record<string, { en: string; hi: string }> = {
  amount: { en: 'amount', hi: 'राशि' },
  date: { en: 'date', hi: 'तिथि' },
  type: { en: 'transaction type', hi: 'लेनदेन प्रकार' },
  description_or_category: { en: 'description or category', hi: 'विवरण या श्रेणी' },
  topic: { en: 'financial topic', hi: 'वित्तीय विषय' },
}

function toEditableDrafts(drafts: SenseDraft[]): EditableDraft[] {
  return drafts.map((draft, index) => ({
    id: `${index}-${draft.date}-${draft.amountPaise}`,
    selected: true,
    date: draft.date,
    type: draft.type,
    amount: moneyInput(draft.amountPaise),
    description: draft.description ?? '',
    merchant: draft.merchant ?? '',
    category: draft.category ?? '',
  }))
}

export function SensePanel({ snapshot, today, onSaveDrafts, onOpenManual, onOpenProfile }: Props) {
  const [language, setLanguage] = useState<SenseLanguage>('en')
  const [mode, setMode] = useState<'text' | 'voice'>('text')
  const [text, setText] = useState('')
  const [consent, setConsent] = useState(false)
  const [recording, setRecording] = useState(false)
  const [requestingMic, setRequestingMic] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [wavClip, setWavClip] = useState<{ blob: Blob; label: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [draftError, setDraftError] = useState<{ id: string; field: string; message: string } | null>(null)
  const [result, setResult] = useState<SenseResult | null>(null)
  const [resultSource, setResultSource] = useState<'ai_text' | 'ai_voice'>('ai_text')
  const [drafts, setDrafts] = useState<EditableDraft[]>([])
  const sessionRef = useRef<RecordingSession | null>(null)
  const micRequestRef = useRef<symbol | null>(null)
  const consentRef = useRef(consent)
  const languageRef = useRef(language)

  useEffect(() => {
    consentRef.current = consent
  }, [consent])

  useEffect(() => {
    languageRef.current = language
  }, [language])

  useEffect(() => () => {
    micRequestRef.current = null
    consentRef.current = false
    sessionRef.current?.cancel()
    sessionRef.current = null
  }, [])

  useEffect(() => {
    if (!recording) return
    const timer = window.setInterval(() => setElapsed((prev) => Math.min(MAX_RECORDING_SECONDS, prev + 1)), 1000)
    return () => window.clearInterval(timer)
  }, [recording])

  function applyResult(next: SenseResult, source: 'ai_text' | 'ai_voice') {
    setDraftError(null)
    setConsent(false)
    setResult(next)
    setResultSource(source)
    setDrafts(next.status === 'recognized' && next.intent === 'add_transactions'
      ? toEditableDrafts(next.drafts)
      : [])
  }

  async function sendVoice(wavBlob: Blob, lang: SenseLanguage) {
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const response = await submitSenseVoice(wavBlob, lang)
      applyResult(response, 'ai_voice')
    } catch (cause) {
      setError(cause instanceof SenseApiError ? cause.message : 'Voice processing failed. Try typing or manual entry.')
    } finally {
      setBusy(false)
    }
  }

  async function processRecordedBlob(rawBlob: Blob) {
    setRecording(false)
    setError('')
    setBusy(true)
    try {
      const wav = await convertBlobToWav16kMono(rawBlob)
      setWavClip({ blob: wav, label: `Recorded clip (${Math.round(wav.size / 1024)} KB WAV)` })
      if (consentRef.current) {
        const response = await submitSenseVoice(wav, languageRef.current)
        applyResult(response, 'ai_voice')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not prepare audio recording.')
    } finally {
      setBusy(false)
    }
  }

  async function startRecording() {
    if (micRequestRef.current || sessionRef.current || recording || busy) return
    const request = Symbol()
    micRequestRef.current = request
    setRequestingMic(true)
    setError('')
    setResult(null)
    setWavClip(null)
    setElapsed(0)
    try {
      const session = await startMicrophoneRecording((rawBlob) => {
        sessionRef.current = null
        void processRecordedBlob(rawBlob)
      })
      if (micRequestRef.current !== request) {
        session.cancel()
        return
      }
      sessionRef.current = session
      setRecording(true)
    } catch (cause) {
      if (micRequestRef.current === request) {
        setError(cause instanceof Error ? cause.message : 'Microphone access failed.')
      }
    } finally {
      if (micRequestRef.current === request) {
        micRequestRef.current = null
        setRequestingMic(false)
      }
    }
  }

  async function stopRecording() {
    const session = sessionRef.current
    if (!session) return
    sessionRef.current = null
    try {
      const rawBlob = await session.stop()
      await processRecordedBlob(rawBlob)
    } catch (cause) {
      setRecording(false)
      setError(cause instanceof Error ? cause.message : 'Recording failed.')
    }
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setResult(null)
    setBusy(true)
    try {
      const wav = await convertBlobToWav16kMono(file)
      setWavClip({ blob: wav, label: `${file.name} (${Math.round(wav.size / 1024)} KB WAV)` })
    } catch (cause) {
      setWavClip(null)
      setError(cause instanceof Error ? cause.message : 'Could not convert this audio file.')
    } finally {
      setBusy(false)
    }
  }

  async function submitTextForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || saving || recording || micRequestRef.current) return
    setError('')
    if (!consent) {
      setError('Tick the consent box before sending anything to Sarvam AI.')
      return
    }
    if (mode === 'voice') {
      if (!wavClip) {
        setError('Record or upload a short audio clip first.')
        return
      }
      await sendVoice(wavClip.blob, language)
      return
    }
    const trimmed = text.trim()
    if (!trimmed) {
      setError('Enter an expense, purchase question, or runway question.')
      return
    }
    setBusy(true)
    setResult(null)
    try {
      const response = await submitSenseText(trimmed, language)
      applyResult(response, 'ai_text')
    } catch (cause) {
      setError(cause instanceof SenseApiError ? cause.message : 'Could not process your request. Try manual entry.')
    } finally {
      setBusy(false)
    }
  }

  function updateDraft(id: string, patch: Partial<EditableDraft>) {
    if (draftError?.id === id) setDraftError(null)
    setDrafts((prev) => prev.map((row) => row.id === id ? { ...row, ...patch } : row))
  }

  function invalidDraft(id: string, field: string, message: string) {
    setDraftError({ id, field, message })
    document.getElementById(`${id}-${field}`)?.focus()
  }

  async function saveSelectedDrafts() {
    const chosen = drafts.filter((row) => row.selected)
    if (!chosen.length || saving) return
    setError('')
    const inputs: TransactionInput[] = []
    for (const row of chosen) {
      const parsed = parseRupees(row.amount)
      if (parsed.status !== 'valid' || parsed.paise === 0) {
        return invalidDraft(row.id, 'amount', 'Enter a positive rupee amount with up to two decimal places.')
      }
      if (!isCalendarDate(row.date) || row.date > today) {
        return invalidDraft(row.id, 'date', 'Choose today or an earlier date.')
      }
      const desc = row.description.trim() || undefined
      const cat = row.category.trim() || undefined
      if (!desc && !cat) {
        return invalidDraft(row.id, 'description', 'Enter a description or category.')
      }
      inputs.push({
        date: row.date,
        type: row.type,
        amountPaise: parsed.paise,
        description: desc,
        category: cat,
        merchant: row.merchant.trim() || undefined,
      })
    }

    setSaving(true)
    try {
      await onSaveDrafts(inputs, resultSource)
      setResult(null)
      setDrafts([])
      setText('')
      setWavClip(null)
    } catch (cause) {
      setError(cause instanceof RangeError ? cause.message : 'Could not save drafts to browser storage.')
    } finally {
      setSaving(false)
    }
  }

  const hi = language === 'hi'
  const selectedCount = drafts.filter((row) => row.selected).length
  const ledgerMatches = new Map<string, Transaction>()
  if (drafts.length) {
    for (const entry of snapshot.transactions) {
      ledgerMatches.set(transactionMatchKey(entry), entry)
    }
  }
  const localExplanation = result?.status === 'recognized' && result.intent === 'evaluate_purchase'
    ? explainPurchaseResult(checkPurchase(snapshot, today, result.amountPaise), result.amountPaise, language)
    : result?.status === 'recognized' && result.intent === 'explain_finances'
      ? explainFinancesLocally(snapshot, today, result.topic, result.focus, language)
      : null

  return (
    <section className="panel sense-panel" id="sense-ai" tabIndex={-1} aria-labelledby="sense-heading">
      <div className="sense-header">
        <div className="sense-intro">
          <i><Sparkles size={21} /></i>
          <div>
            <h2 id="sense-heading">Sense AI</h2>
            <p>{hi
              ? 'आवाज़ या टेक्स्ट से खर्च जोड़ें, खरीद जांचें, या उपलब्ध राशि समझें।'
              : 'Add expenses, check a purchase, or explain your runway using voice or text.'}</p>
          </div>
        </div>
        <div className="sense-controls">
          <div className="sense-segmented" role="group" aria-label="Input mode">
            <button type="button" aria-pressed={mode === 'text'} disabled={busy || saving || recording || requestingMic}
              onClick={() => { setMode('text'); setConsent(false); setError('') }}>Text</button>
            <button type="button" aria-pressed={mode === 'voice'} disabled={busy || saving || recording || requestingMic}
              onClick={() => { setMode('voice'); setConsent(false); setError('') }}>Voice</button>
          </div>
          <div className="sense-segmented" role="group" aria-label="Response language">
            <button type="button" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button>
            <button type="button" lang="hi" aria-pressed={language === 'hi'} onClick={() => setLanguage('hi')}>हिन्दी</button>
          </div>
        </div>
      </div>

      <form onSubmit={submitTextForm}>
        <fieldset className="sense-form" disabled={saving}>
          {mode === 'text' ? (
            <>
              <label htmlFor="sense-message">{hi ? 'खर्च या सवाल' : 'Expense or question'}</label>
              <div className="sense-input-row">
                <input type="text" value={text} maxLength={2000} disabled={busy}
                  id="sense-message"
                  placeholder={hi ? 'आज खर्च किया…' : 'Today I spent…'}
                  onChange={(event) => { setText(event.target.value); setError('') }} />
                <button type="submit" className="primary" disabled={busy || !consent || !text.trim()}>
                  {busy ? 'Analyzing…' : 'Analyze'}
                </button>
              </div>
              <button type="button" className="sense-chip" disabled={busy}
                onClick={() => { setText(samplePrompt); setError('') }}>
                Try example: “{samplePrompt}”
              </button>
            </>
          ) : (
            <div className="sense-voice-row">
              {recording ? (
                <>
                  <button type="button" className="danger" onClick={() => void stopRecording()}>
                    <Square size={15} /> {consent ? 'Stop & analyze' : 'Stop recording'}
                  </button>
                  <span className="sense-recording">
                    <span className="sense-dot" aria-hidden="true" />
                    <span role="status">Recording</span>
                    <span aria-live="off">{elapsed}s / {MAX_RECORDING_SECONDS}s</span>
                  </span>
                </>
              ) : (
                <>
                  <button type="button" className="secondary" disabled={busy || requestingMic} onClick={() => void startRecording()}>
                    <Mic size={16} /> {requestingMic ? 'Waiting for microphone…' : 'Record voice'}
                  </button>
                  <label className="sense-upload secondary">
                    <Upload size={16} /> Upload audio
                    <input type="file" accept="audio/*" disabled={busy || requestingMic} onChange={(event) => void handleFileSelect(event)} />
                  </label>
                  {wavClip && (
                    <>
                      <span className="sense-clip-badge">{wavClip.label}</span>
                      <button type="submit" className="primary" disabled={busy || !consent}>
                        {busy ? 'Transcribing…' : 'Transcribe & analyze'}
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {(mode === 'voice' || text.trim() || consent) && (
            <label className="sense-consent">
              <input type="checkbox" checked={consent} disabled={busy}
                onChange={event => { setConsent(event.target.checked); setError('') }} />
              <span lang={language}>
                {hi
                  ? 'केवल यह संदेश (या ऑडियो और ट्रांसक्रिप्ट) Sarvam AI को भेजा जाएगा। आपका पूरा लेज़र, बैलेंस या CSV कभी नहीं भेजा जाता। डेटा प्रतिधारण Sarvam की नीति के अधीन है।'
                  : 'I agree to send this message or recording and its transcript to Sarvam AI. My ledger and CSV files stay here. Sarvam’s retention policy applies.'}
              </span>
            </label>
          )}
        </fieldset>
      </form>

      {error && (
        <div className="sense-result" role="alert">
          <p className="error" style={{ marginTop: 0 }}><CircleAlert size={16} style={{ verticalAlign: '-3px', marginRight: 6 }} />{error}</p>
          <div className="sense-fallback">
            <button type="button" className="text-button" onClick={onOpenManual}>Add transaction manually</button>
          </div>
        </div>
      )}

      {result && (
        <div className="sense-result" aria-live="polite">
          {result.transcript && (
            <div className="sense-transcript">
              <span>Transcribed by Sarvam Saaras v4</span>
              {result.transcript}
            </div>
          )}

          {result.status === 'recognized' && result.intent === 'add_transactions' && (
            <>
              <p><strong>{hi ? 'पुष्टि के लिए ड्राफ़्ट' : 'Review drafts before saving'}</strong> — {hi ? 'सेव करने से पहले बदलाव कर सकते हैं।' : 'Nothing is saved until you confirm.'}</p>
              <fieldset className="sense-review" disabled={saving}>
                <ul className="sense-drafts">
                  {drafts.map((row, index) => {
                    const errors = draftError?.id === row.id ? { [draftError.field]: draftError.message } : {}
                    const parsed = parseRupees(row.amount)
                    const match = parsed.status === 'valid'
                      ? ledgerMatches.get(transactionMatchKey({ ...row, amountPaise: parsed.paise }))
                      : undefined
                    return (
                      <li key={row.id} className="sense-draft">
                        <label className="draft-choice">
                          <input type="checkbox" aria-label={`Select draft ${index + 1}: ${row.description || row.category || 'transaction'}`}
                            checked={row.selected} onChange={event => updateDraft(row.id, { selected: event.target.checked })} />
                          Draft {index + 1}
                        </label>
                        <div className="sense-draft-grid" role="group" aria-label={`Draft ${index + 1}`}>
                          <label className="field">Type
                            <select value={row.type}
                              onChange={event => updateDraft(row.id, { type: event.target.value as Transaction['type'] })}>
                              {Object.entries(typeLabels).map(([value, label]) => (
                                <option key={value} value={value}>{label}</option>
                              ))}
                            </select>
                          </label>
                          <Field name="amount" id={`${row.id}-amount`} label="Amount (₹)" value={row.amount}
                            errors={errors} onChange={amount => updateDraft(row.id, { amount })} />
                          <Field name="date" id={`${row.id}-date`} label="Date" kind="date" max={today} value={row.date}
                            errors={errors} onChange={date => updateDraft(row.id, { date })} />
                          <Field name="description" id={`${row.id}-description`} label="Description" kind="text" maxLength={200}
                            value={row.description} errors={errors} onChange={description => updateDraft(row.id, { description })} />
                          <Field name="category" label="Category" kind="text" maxLength={80} value={row.category}
                            errors={errors} onChange={category => updateDraft(row.id, { category })} />
                          <Field name="merchant" label="Merchant (optional)" kind="text" maxLength={80} value={row.merchant}
                            errors={errors} onChange={merchant => updateDraft(row.id, { merchant })} />
                          {match && (
                            <p className="warning sense-draft-warning" role="status">
                              <CircleAlert size={16} /> Possible duplicate: same date, type, and amount as
                              {' '}{match.description || match.category || 'a saved transaction'}. Keep selected only if it’s a separate payment.
                            </p>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </fieldset>
              <div className="sense-result-actions">
                <button type="button" className="primary" disabled={saving || selectedCount === 0}
                  onClick={() => void saveSelectedDrafts()}>
                  <Check size={16} /> {saving ? 'Saving…' : `Save selected (${selectedCount})`}
                </button>
                <button type="button" className="secondary" disabled={saving}
                  onClick={() => { setResult(null); setDrafts([]) }}>Discard</button>
              </div>
            </>
          )}

          {localExplanation && (
            <div className="sense-explanation" lang={language}>
              <h3>{localExplanation.title}</h3>
              <p>{localExplanation.summary}</p>
              {localExplanation.warning && (
                <p className="warning" style={{ marginTop: 8 }}><CircleAlert size={16} />{localExplanation.warning}</p>
              )}
              {localExplanation.facts.length > 0 && (
                <dl className="sense-facts">
                  {localExplanation.facts.map((fact) => (
                    <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
                  ))}
                </dl>
              )}
              <div className="sense-result-actions" style={{ marginTop: 12 }}>
                {localExplanation.facts.length === 0 && (
                  <button type="button" className="text-button" onClick={onOpenProfile}>Update financial profile</button>
                )}
                <button type="button" className="secondary" onClick={() => setResult(null)}>Dismiss</button>
              </div>
            </div>
          )}

          {result.status === 'needs_clarification' && (
            <div className="sense-fallback">
              <span>
                {hi
                  ? `कृपया ये जानकारी स्पष्ट करें: ${result.missingFields.map((key) => missingFieldLabels[key]?.hi ?? key).join(', ')}।`
                  : `Please clarify: ${result.missingFields.map((key) => missingFieldLabels[key]?.en ?? key).join(', ')}.`}
              </span>
              <button type="button" className="text-button" onClick={onOpenManual}>Add manually</button>
            </div>
          )}

          {result.status === 'unsupported' && (
            <div className="sense-fallback">
              <span>
                {hi
                  ? 'मैं तीन काम कर सकता हूँ: खर्च/आय जोड़ना, खरीद जांचना, या उपलब्ध राशि समझाना।'
                  : 'I can help with three things: adding transactions, checking a purchase, or explaining your runway/available funds.'}
              </span>
              <button type="button" className="text-button" onClick={onOpenManual}>Add manually</button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
