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
  transactionTypes,
  submitSenseText,
  submitSenseVoice,
} from '../sense/client'
import type { SenseDraft, SenseLanguage, SenseResult } from '../sense/client'
import { explainFinancesLocally, explainPurchaseResult } from '../sense/explanations'
import type { TransactionInput } from '../storage/db'
import { Field } from './EditorDialog'
import { gatewayError, languages, languageTag, messages, normalizeDigits } from '../sense/languages'
import type { Messages } from '../sense/languages'
import { moneyInput } from './format'
import './SensePanel.css'

interface Props {
  snapshot: PlanningSnapshot
  today: string
  onSaveDrafts: (drafts: TransactionInput[], source: 'ai_text' | 'ai_voice', notice: string) => Promise<void>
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

function requestError(cause: unknown): keyof Messages {
  return cause instanceof SenseApiError ? gatewayError(cause.code) : 'retry'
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
  const [spokenLanguage, setSpokenLanguage] = useState<SenseLanguage | ''>('')
  const [mode, setMode] = useState<'text' | 'voice'>('text')
  const [text, setText] = useState('')
  const [editingTranscript, setEditingTranscript] = useState(false)
  const [consent, setConsent] = useState(false)
  const [recording, setRecording] = useState(false)
  const [requestingMic, setRequestingMic] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [wavClip, setWavClip] = useState<{ blob: Blob; label: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<keyof Messages | null>(null)
  const [draftError, setDraftError] = useState<{ id: string; field: string; message: keyof Messages } | null>(null)
  const [result, setResult] = useState<SenseResult | null>(null)
  const [resultSource, setResultSource] = useState<'ai_text' | 'ai_voice'>('ai_text')
  const [drafts, setDrafts] = useState<EditableDraft[]>([])
  const sessionRef = useRef<RecordingSession | null>(null)
  const micRequestRef = useRef<symbol | null>(null)
  const audioRequestRef = useRef<symbol | null>(null)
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
    audioRequestRef.current = null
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
    setError(null)
    setResult(null)
    try {
      const response = await submitSenseVoice(wavBlob, lang, spokenLanguage || undefined)
      applyResult(response, 'ai_voice')
    } catch (cause) {
      setError(requestError(cause))
    } finally {
      setBusy(false)
    }
  }

  async function processRecordedBlob(rawBlob: Blob) {
    setRecording(false)
    setError(null)
    setBusy(true)
    try {
      const wav = await convertBlobToWav16kMono(rawBlob)
      setWavClip({ blob: wav, label: `WAV · ${Math.max(1, Math.round(wav.size / 1024))} KB` })
      if (consentRef.current) {
        const response = await submitSenseVoice(wav, languageRef.current, spokenLanguage || undefined)
        applyResult(response, 'ai_voice')
      }
    } catch (cause) {
      setError(cause instanceof SenseApiError ? requestError(cause) : 'audioError')
    } finally {
      setBusy(false)
    }
  }

  async function startRecording() {
    if (micRequestRef.current || sessionRef.current || recording || busy) return
    audioRequestRef.current = null
    const request = Symbol()
    micRequestRef.current = request
    setRequestingMic(true)
    setError(null)
    setResult(null)
    setWavClip(null)
    setElapsed(0)
    try {
      const session = await startMicrophoneRecording((rawBlob) => {
        sessionRef.current = null
        void processRecordedBlob(rawBlob)
      }, () => {
        sessionRef.current = null
        setRecording(false)
        setError('audioError')
      })
      if (micRequestRef.current !== request) {
        session.cancel()
        return
      }
      sessionRef.current = session
      setRecording(true)
    } catch {
      if (micRequestRef.current === request) {
        setError('micError')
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
    } catch {
      setRecording(false)
      setError('audioError')
    }
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const request = Symbol()
    audioRequestRef.current = request
    setWavClip(null)
    setError(null)
    setResult(null)
    setBusy(true)
    try {
      const wav = await convertBlobToWav16kMono(file)
      if (audioRequestRef.current !== request) return
      setWavClip({ blob: wav, label: `${file.name} (${Math.max(1, Math.round(wav.size / 1024))} KB WAV)` })
    } catch {
      if (audioRequestRef.current !== request) return
      setWavClip(null)
      setError('audioError')
    } finally {
      if (audioRequestRef.current === request) {
        audioRequestRef.current = null
        setBusy(false)
      }
    }
  }

  async function submitTextForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || saving || recording || micRequestRef.current) return
    setError(null)
    if (!consent) {
      setError('needConsent')
      return
    }
    if (mode === 'voice') {
      if (!wavClip) {
        setError('audioError')
        return
      }
      await sendVoice(wavClip.blob, language)
      return
    }
    const trimmed = text.trim()
    if (!trimmed) {
      setError('message')
      return
    }
    setBusy(true)
    setResult(null)
    try {
      const response = await submitSenseText(trimmed, language)
      applyResult(response, editingTranscript ? 'ai_voice' : 'ai_text')
    } catch (cause) {
      setError(requestError(cause))
    } finally {
      setBusy(false)
    }
  }

  function updateDraft(id: string, patch: Partial<EditableDraft>) {
    if (draftError?.id === id) setDraftError(null)
    setDrafts((prev) => prev.map((row) => row.id === id ? { ...row, ...patch } : row))
  }

  function invalidDraft(id: string, field: string, message: keyof Messages) {
    setDraftError({ id, field, message })
    document.getElementById(`${id}-${field}`)?.focus()
  }

  async function saveSelectedDrafts() {
    const chosen = drafts.filter((row) => row.selected)
    if (!chosen.length || saving) return
    setError(null)
    const inputs: TransactionInput[] = []
    for (const row of chosen) {
      const parsed = parseRupees(normalizeDigits(row.amount))
      if (parsed.status !== 'valid' || parsed.paise === 0) {
        return invalidDraft(row.id, 'amount', 'badAmount')
      }
      if (!isCalendarDate(row.date) || row.date > today) {
        return invalidDraft(row.id, 'date', 'badDate')
      }
      const desc = row.description.trim() || undefined
      const cat = row.category.trim() || undefined
      if (!desc && !cat) {
        return invalidDraft(row.id, 'description', 'description_or_category')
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
      await onSaveDrafts(inputs, resultSource, `${t.saved}: ${inputs.length}`)
      setResult(null)
      setDrafts([])
      setText('')
      setEditingTranscript(false)
      setWavClip(null)
    } catch {
      setError('saveError')
    } finally {
      setSaving(false)
    }
  }

  const t = messages[language]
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
    <section lang={languageTag(language)} className="panel sense-panel" id="sense-ai" tabIndex={-1} aria-labelledby="sense-heading">
      <div className="sense-header">
        <div className="sense-intro">
          <i><Sparkles size={21} /></i>
          <div>
            <h2 id="sense-heading">Sense AI</h2>
            <p>{t.guide}</p>
          </div>
        </div>
        <div className="sense-controls">
          <div className="sense-segmented" role="group" aria-label={t.message}>
            <button type="button" aria-pressed={mode === 'text'} disabled={busy || saving || recording || requestingMic}
              onClick={() => { setMode('text'); setConsent(false); setError(null) }}>{t.text}</button>
            <button type="button" aria-pressed={mode === 'voice'} disabled={busy || saving || recording || requestingMic}
              onClick={() => { setMode('voice'); setConsent(false); setError(null) }}>{t.voice}</button>
          </div>
          <label className="sense-language">
            {t.language}
            <select value={language} onChange={event => setLanguage(event.target.value as SenseLanguage)}>
              {languages.map(code => (
                <option key={code} value={code} lang={languageTag(code)}>{messages[code].name}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <form onSubmit={submitTextForm}>
        <fieldset className="sense-form" disabled={saving}>
          {mode === 'text' ? (
            <>
              <label htmlFor="sense-message">{t.message}</label>
              <div className="sense-input-row">
                <input type="text" value={text} maxLength={2000} disabled={busy}
                  id="sense-message"
                  placeholder={t.sample}
                  onChange={(event) => {
                    setText(event.target.value)
                    if (!event.target.value.trim()) setEditingTranscript(false)
                    setError(null)
                  }} />
                <button type="submit" className="primary" disabled={busy || !consent || !text.trim()}>
                  {busy ? t.working : t.analyze}
                </button>
              </div>
              <button type="button" className="sense-chip" disabled={busy}
                onClick={() => { setText(t.sample); setEditingTranscript(false); setError(null) }}>
                {t.example}: “{t.sample}”
              </button>
            </>
          ) : (
            <div className="sense-voice-row">
              <label className="sense-language">
                {t.spokenLanguage}
                <select value={spokenLanguage} disabled={busy || recording || requestingMic}
                  onChange={event => setSpokenLanguage(event.target.value as SenseLanguage | '')}>
                  <option value="">{t.autoDetect}</option>
                  {languages.map(code => (
                    <option key={code} value={code} lang={languageTag(code)}>{messages[code].name}</option>
                  ))}
                </select>
              </label>
              {recording ? (
                <>
                  <button type="button" className="danger" onClick={() => void stopRecording()}>
                    <Square size={15} /> {consent ? `${t.stop} & ${t.analyze}` : t.stop}
                  </button>
                  <span className="sense-recording">
                    <span className="sense-dot" aria-hidden="true" />
                    <span role="status">{t.recording}</span>
                    <span aria-live="off">{elapsed} / {MAX_RECORDING_SECONDS} s</span>
                  </span>
                </>
              ) : (
                <>
                  <button type="button" className="secondary" disabled={busy || requestingMic} onClick={() => void startRecording()}>
                    <Mic size={16} /> {requestingMic ? t.working : t.record}
                  </button>
                  <label className="sense-upload secondary">
                    <Upload size={16} /> {t.upload}
                    <input type="file" accept="audio/*" disabled={busy || requestingMic} onChange={(event) => void handleFileSelect(event)} />
                  </label>
                  {wavClip && (
                    <>
                      <span className="sense-clip-badge"><bdi>{wavClip.label}</bdi></span>
                      <button type="submit" className="primary" disabled={busy || !consent}>
                        {busy ? t.working : t.analyze}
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
                onChange={event => { setConsent(event.target.checked); setError(null) }} />
              <span>{t.consent}</span>
            </label>
          )}
        </fieldset>
      </form>

      {error && (
        <div className="sense-result" role="alert">
          <p className="error" style={{ marginTop: 0 }}><CircleAlert size={16} style={{ verticalAlign: '-3px', marginRight: 6 }} />{t[error]}</p>
          <div className="sense-fallback">
            <button type="button" className="text-button" onClick={onOpenManual}>{t.manual}</button>
          </div>
        </div>
      )}

      {result && (
        <div className="sense-result" aria-live="polite">
          {result.transcript && (
            <div className="sense-transcript">
              <span>{t.transcript} · Sarvam Saaras v4</span>
              <bdi>{result.transcript}</bdi>
              <button type="button" className="text-button" disabled={saving || busy || recording || requestingMic}
                onClick={() => {
                  setText(result.transcript ?? '')
                  setEditingTranscript(true)
                  setDrafts([])
                  setResult(null)
                  setMode('text')
                  setConsent(false)
                  setError(null)
                  requestAnimationFrame(() => document.getElementById('sense-message')?.focus())
                }}>{t.editTranscript}</button>
            </div>
          )}

          {result.status === 'recognized' && result.intent === 'add_transactions' && (
            <>
              <p><strong>{t.review}</strong></p>
              <fieldset className="sense-review" disabled={saving}>
                <ul className="sense-drafts">
                  {drafts.map((row, index) => {
                    const errors = draftError?.id === row.id ? { [draftError.field]: t[draftError.message] } : {}
                    const parsed = parseRupees(normalizeDigits(row.amount))
                    const match = parsed.status === 'valid'
                      ? ledgerMatches.get(transactionMatchKey({ ...row, amountPaise: parsed.paise }))
                      : undefined
                    return (
                      <li key={row.id} className="sense-draft">
                        <label className="draft-choice">
                          <input type="checkbox" aria-label={`${t.draft} ${index + 1}: ${row.description || row.category}`}
                            checked={row.selected} onChange={event => updateDraft(row.id, { selected: event.target.checked })} />
                          {t.draft} {index + 1}
                        </label>
                        <div className="sense-draft-grid" role="group" aria-label={`${t.draft} ${index + 1}`}>
                          <label className="field">{t.type}
                            <select value={row.type}
                              onChange={event => updateDraft(row.id, { type: event.target.value as Transaction['type'] })}>
                              {transactionTypes.map(value => (
                                <option key={value} value={value}>{t[value]}</option>
                              ))}
                            </select>
                          </label>
                          <Field name="amount" id={`${row.id}-amount`} label={`${t.amount} (₹)`} value={row.amount}
                            errors={errors} onChange={amount => updateDraft(row.id, { amount })} />
                          <Field name="date" id={`${row.id}-date`} label={t.date} kind="date" max={today} value={row.date}
                            errors={errors} onChange={date => updateDraft(row.id, { date })} />
                          <Field name="description" id={`${row.id}-description`} label={t.description} kind="text" maxLength={200}
                            value={row.description} errors={errors} onChange={description => updateDraft(row.id, { description })} />
                          <Field name="category" label={t.category} kind="text" maxLength={80} value={row.category}
                            errors={errors} onChange={category => updateDraft(row.id, { category })} />
                          <Field name="merchant" label={t.merchant} kind="text" maxLength={80} value={row.merchant}
                            errors={errors} onChange={merchant => updateDraft(row.id, { merchant })} />
                          {match && (
                            <p className="warning sense-draft-warning" role="status">
                              <CircleAlert size={16} /> <span>{t.duplicate}: <bdi>{match.description || match.category}</bdi></span>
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
                  <Check size={16} /> {saving ? t.working : `${t.save} (${selectedCount})`}
                </button>
                <button type="button" className="secondary" disabled={saving}
                  onClick={() => { setResult(null); setDrafts([]) }}>{t.discard}</button>
              </div>
            </>
          )}

          {localExplanation && (
            <div className="sense-explanation">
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
                {localExplanation.needsProfile && (
                  <button type="button" className="text-button" onClick={onOpenProfile}>{t.updateProfile}</button>
                )}
                <button type="button" className="secondary" onClick={() => setResult(null)}>{t.dismiss}</button>
              </div>
            </div>
          )}

          {result.status === 'needs_clarification' && (
            <div className="sense-fallback">
              <span>{t.clarify}: {result.missingFields.map(key => t[key]).join(', ')}</span>
              <button type="button" className="text-button" onClick={onOpenManual}>{t.manual}</button>
            </div>
          )}

          {result.status === 'unsupported' && (
            <div className="sense-fallback">
              <span>{t.unsupported} {t.guide}</span>
              <button type="button" className="text-button" onClick={onOpenManual}>{t.manual}</button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
