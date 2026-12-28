import { indiaBusinessDate } from './schemas.js'
import { validatePcmWav } from './wav.js'

// STT can emit competing amounts as a range. Do not split one uncertain
// payment into multiple drafts. Require a currency marker to exclude dates.
const rupeeRange = /(?:₹\s*\p{Nd}+\s*[-–—]\s*₹?\s*\p{Nd}+|(?<![\p{Nd}-])\p{Nd}+\s*[-–—]\s*\p{Nd}+\s*(?:rupees?\b|रुपये|रुपए|रुपया|টাকা|ரூபாய்|రూపాయలు|રૂપિયા|ರೂಪಾಯಿ|രൂപ|ਰੁਪਏ|ଟଙ୍କା))/iu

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
    if (rupeeRange.test(text)) {
      return { status: 'needs_clarification', missingFields: ['amount'] }
    }
    const today = indiaBusinessDate(clock())
    const deadline = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(config.requestDeadlineMs)])
      : AbortSignal.timeout(config.requestDeadlineMs)
    const result = await sarvam.classifyAndExtract(text, language, today, deadline)
    return guardFutureDates(result, today)
  }

  async function handleVoice({ wavBuffer, language, spokenLanguage, signal }) {
    validatePcmWav(wavBuffer)
    const today = indiaBusinessDate(clock())
    const deadline = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(config.requestDeadlineMs)])
      : AbortSignal.timeout(config.requestDeadlineMs)
    const { transcript } = await sarvam.transcribeAudio(wavBuffer, deadline, spokenLanguage)
    if (rupeeRange.test(transcript)) {
      return { status: 'needs_clarification', missingFields: ['amount'], transcript }
    }
    const result = await sarvam.classifyAndExtract(transcript, language, today, deadline)
    return { ...guardFutureDates(result, today), transcript }
  }

  return { handleText, handleVoice }
}
