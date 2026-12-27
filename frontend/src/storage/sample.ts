import { indiaBusinessDate } from '../domain/dates'
import type { Transaction } from '../domain/records'
import { validateBackup } from './backup'

// Anchor the example to the user's first visit (or explicit reset), never to a
// later reload. The two recurring charges and two fuel payments are intentional.
export function sampleBackup() {
  const now = new Date()
  const today = indiaBusinessDate(now)
  const timestamp = now.toISOString()
  const date = (offset: number) => new Date(Date.parse(today) + offset * 86_400_000).toISOString().slice(0, 10)
  const record = () => ({ id: crypto.randomUUID(), updatedAt: timestamp, createdAt: timestamp })

  function expense(offset: number, amountPaise: number, description: string, merchant: string, category: string): Transaction {
    return { ...record(), date: date(offset), type: 'expense', amountPaise, description, merchant, category, source: 'demo' }
  }

  return validateBackup({
    format: 'dhansense-backup', version: 1, dataset: 'demo', exportedAt: timestamp,
    data: {
      profile: {
        id: 'profile', openingBalancePaise: 250_000, balanceDate: date(-36),
        nextIncomeDate: date(10), expectedIncomePaise: 1_000_000,
        reservePaise: 200_000, dailyEssentialPaise: 15_000, dailyDiscretionaryPaise: 18_000,
        updatedAt: timestamp, ledgerUpdatedAt: timestamp,
      },
      transactions: [
        { ...record(), date: date(-35), type: 'income', description: 'Monthly allowance', amountPaise: 1_000_000, source: 'demo' },
        expense(-32, 49_900, 'Streaming plan', 'Stream Plus', 'Entertainment'),
        expense(-10, 60_200, 'Weekly groceries', 'Fresh Market', 'Groceries'),
        expense(-6, 35_000, 'Train pass', 'City Rail', 'Travel'),
        expense(-3, 20_000, 'Petrol', 'Fuel Station', 'Transport'),
        expense(-3, 20_000, 'Petrol', 'Fuel Station', 'Transport'),
        expense(-2, 49_900, 'Streaming plan', 'Stream Plus', 'Entertainment'),
        expense(0, 15_000, 'Lunch', 'Campus Café', 'Food'),
      ],
      obligations: [
        { ...record(), label: 'Room rent', amountPaise: 350_000, dueDate: date(3) },
        { ...record(), label: 'Internet', amountPaise: 50_000, dueDate: date(6) },
      ],
      reviews: [],
    },
  }, 'demo')
}
