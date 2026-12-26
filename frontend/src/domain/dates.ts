const indiaDateFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
    return false
  }

  const instant = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(instant.getTime()) && instant.toISOString().startsWith(value)
}

export function indiaBusinessDate(instant: Date): string {
  const parts = Object.fromEntries(
    indiaDateFormat.formatToParts(instant).map(({ type, value }) => [type, value]),
  )
  const date = `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`
  if (!isCalendarDate(date)) throw new RangeError('Invalid India business date')
  return date
}
