const maximumPaise = String(Number.MAX_SAFE_INTEGER)

export type RupeeParseResult =
  | { status: 'missing' }
  | { status: 'invalid'; reason: 'format' | 'range' }
  | { status: 'valid'; paise: number }

export function isNonnegativePaise(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0
}

export function parseRupees(input: string): RupeeParseResult {
  const text = input.trim()
  if (text === '') return { status: 'missing' }
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) {
    return { status: 'invalid', reason: 'format' }
  }

  const [rupees, fraction = ''] = text.split('.')
  const digits = (rupees + fraction.padEnd(2, '0')).replace(/^0+(?=\d)/, '')

  if (
    digits.length > maximumPaise.length ||
    (digits.length === maximumPaise.length && digits > maximumPaise)
  ) {
    return { status: 'invalid', reason: 'range' }
  }

  return { status: 'valid', paise: Number(digits) }
}
