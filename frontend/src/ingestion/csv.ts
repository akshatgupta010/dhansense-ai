import Papa from 'papaparse'
import { parseRupees } from '../domain/money'

export const csvHeader = 'date,type,amount,description,merchant,category,source_ref'
const maxBytes = 2 * 1024 * 1024
const maxRows = 5000

export interface CsvFields {
  date: string
  type: string
  amount: string
  description: string
  merchant: string
  category: string
}

export interface CsvDraft {
  line: number
  fields: CsvFields
  provenance: {
    importRowKey: string
    originalRowKey: string
    sourceRef?: string
    sourceRefKey?: string
  }
  formatError?: string
  suggestion?: string
}

async function digest(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function fingerprint(parts: (string | number)[]) {
  return digest(new TextEncoder().encode(JSON.stringify(parts)).buffer)
}

function suggestCategory(type: string, description: string) {
  if (type !== 'expense') return
  if (/\b(lunch|breakfast|dinner|groceries)\b/i.test(description)) return 'Food'
  if (/\b(petrol|taxi|bus|metro)\b/i.test(description)) return 'Transport'
}

export async function parseCsv(file: Blob, namespace = ''): Promise<CsvDraft[]> {
  if (file.size > maxBytes) throw new Error('Choose a CSV file no larger than 2 MiB.')
  const bytes = await file.arrayBuffer()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw new Error('Save the CSV as UTF-8 and try again.')
  }

  const records: { line: number; values: string[] }[] = []
  let line = 1
  let cursor = 0
  Papa.parse<string[]>(text, {
    delimiter: ',',
    step({ data, errors, meta }) {
      const start = line
      const raw = text.slice(cursor, meta.cursor)
      line += raw.match(/\r\n|\r|\n/g)?.length ?? 0
      cursor = meta.cursor
      if (errors.length) throw new Error(`Line ${start}: check the CSV quoting. ${errors[0].message}`)
      if (start === 1) {
        if (data.length !== 7 || data.join(',') !== csvHeader) {
          throw new Error('Unsupported header. Use the seven columns shown above, in order.')
        }
        return
      }
      if (!raw.trim()) return
      if (records.length >= maxRows) throw new Error('Choose a file with at most 5,000 data rows.')
      records.push({ line: start, values: data.map((value) => value.trim()) })
    },
  })
  if (!records.length) throw new Error('No transaction rows found. Check the CSV header and contents.')
  if (!crypto.subtle) throw new Error('Open the app over HTTPS or localhost to check file identities.')

  const fileKey = await digest(bytes)
  const scope = namespace.trim()
  return Promise.all(records.map(async ({ line, values }, index) => {
    const [date = '', rawType = '', amount = '', description = '', merchant = '', category = '', sourceRef] = values
    const type = rawType.toLowerCase()
    const parsed = parseRupees(amount)
    // Both identities refer to the source, not suggestions or later corrections.
    const originalRowKey = await fingerprint([
      date, type, parsed.status === 'valid' ? parsed.paise : amount, description, merchant, category, sourceRef ?? '',
    ])
    const suggestion = category ? undefined : suggestCategory(type, description)
    return {
      line,
      fields: { date, type, amount, description, merchant, category: category || suggestion || '' },
      provenance: {
        importRowKey: `${fileKey}:${index + 1}`,
        originalRowKey,
        ...(sourceRef && { sourceRef }),
        ...(scope && sourceRef && { sourceRefKey: await fingerprint([scope, sourceRef]) }),
      },
      suggestion,
      formatError: values.length === 7 ? undefined : `Expected 7 columns, found ${values.length}. Fix this line in the file.`,
    }
  }))
}
