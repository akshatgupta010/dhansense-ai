import en from './locales/en'
import hi from './locales/hi'
import mr from './locales/mr'
import ta from './locales/ta'
import bn from './locales/bn'
import te from './locales/te'
import gu from './locales/gu'
import kn from './locales/kn'
import ml from './locales/ml'
import pa from './locales/pa'
import od from './locales/od'

export type Messages = Record<keyof typeof en, string>
export const messages = { en, hi, mr, ta, bn, te, gu, kn, ml, pa, od } satisfies Record<string, Messages>
export type SenseLanguage = keyof typeof messages
export const languages = Object.keys(messages) as SenseLanguage[]

// Sarvam's Odia code is od; the web/Intl language tag is or.
export function languageTag(language: SenseLanguage) {
  return language === 'od' ? 'or-IN' : `${language}-IN`
}

export function gatewayError(code: string): keyof Messages {
  switch (code) {
    case 'AI_DISABLED':
    case 'AI_UNAVAILABLE': return 'offline'
    case 'AI_BUDGET_EXHAUSTED':
    case 'RATE_LIMITED': return 'limit'
    case 'CONSENT_REQUIRED': return 'needConsent'
    case 'INVALID_AUDIO':
    case 'TRANSCRIPT_EMPTY':
    case 'PAYLOAD_TOO_LARGE': return 'audioError'
    default: return 'retry'
  }
}

// Accept native digits when a user corrects a draft. Keep canonical paise
// parsing, merchant names and the original transcript untouched.
export function normalizeDigits(value: string) {
  return value.replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/g,
    digit => String((digit.charCodeAt(0) - 0x966) % 0x80))
}
