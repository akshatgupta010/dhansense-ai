import { indiaBusinessDate } from './schemas.js'
import { validatePcmWav } from './wav.js'

function guardFutureDates(result, today) {
  if (result.status !== 'recognized' || result.intent !== 'add_transactions') {
    return result
  }
  const hasFutureDate = result.drafts.some((draft) => draft.date > today)
  if (hasFutureDate) {
    return { status: 'needs_clarification', missingFields: ['date'] }
  }
  return result
}

export function createSenseService(sarvam, config, clock = () => new Date()) {
  async function handleText({ text, language, signal }) {
    const today = indiaBusinessDate(clock())
    const deadline = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(config.requestDeadlineMs)])
      : AbortSignal.timeout(config.requestDeadlineMs)
    const result = await sarvam.classifyAndExtract(text, language, today, deadline)
    return guardFutureDates(result, today)
  }

  async function handleVoice({ wavBuffer, language, signal }) {
    validatePcmWav(wavBuffer)
    const today = indiaBusinessDate(clock())
    const deadline = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(config.requestDeadlineMs)])
      : AbortSignal.timeout(config.requestDeadlineMs)
    const { transcript } = await sarvam.transcribeAudio(wavBuffer, deadline)
    const result = await sarvam.classifyAndExtract(transcript, language, today, deadline)
    return { ...guardFutureDates(result, today), transcript }
  }

  return { handleText, handleVoice }
}
