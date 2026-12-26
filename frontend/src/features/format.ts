import type { Transaction } from '../domain/records'

export const typeLabels = {
  expense: 'Expense',
  income: 'Income',
  refund: 'Refund',
  transfer_in: 'Transfer in',
  transfer_out: 'Transfer out',
} satisfies Record<Transaction['type'], string>

const wholeRupees = new Intl.NumberFormat('en-IN')

export function money(paise: number) {
  const absolute = Math.abs(paise)
  const fraction = absolute % 100
  const integer = wholeRupees.format((absolute - fraction) / 100)
  const decimals = fraction === 0 ? '' : '.' + String(fraction).padStart(2, '0')
  return (paise < 0 ? '−₹' : '₹') + integer + decimals
}

export function moneyInput(paise?: number) {
  if (paise === undefined) return ''
  const fraction = paise % 100
  return String((paise - fraction) / 100) + (fraction ? '.' + String(fraction).padStart(2, '0') : '')
}

const calendarFormat = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
})

export function displayDate(date: string) {
  return calendarFormat.format(new Date(date + 'T00:00:00Z'))
}

export function displayTime(timestamp: string) {
  return new Date(timestamp).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit',
  }) + ' IST'
}
