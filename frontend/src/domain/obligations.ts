import { isCalendarDate } from './dates'
import type { FinancialProfile, Obligation, Transaction } from './records'

export function matchesPayment(bill: Obligation, payment: Transaction, today: string) {
  return payment.type === 'expense'
    && payment.amountPaise === bill.amountPaise
    && isCalendarDate(payment.date)
    && payment.date <= today
}

interface BillSnapshot {
  profile: FinancialProfile | null
  transactions: readonly Transaction[]
  obligations: readonly Obligation[]
}

export function eligibleExpenses(bill: Obligation, snapshot: BillSnapshot, today: string) {
  const used = new Set(snapshot.obligations.map((item) => item.paymentTransactionId))
  return snapshot.transactions.filter((row) =>
    !used.has(row.id) && matchesPayment(bill, row, today),
  ).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
}

export function calculateObligations(snapshot: BillSnapshot, today: string) {
  if (!isCalendarDate(today)) throw new RangeError('Invalid business date')
  const payments = new Map(snapshot.transactions.map((row) => [row.id, row]))
  const nextIncome = snapshot.profile?.nextIncomeDate
  const bills = snapshot.obligations.map((bill) => {
    const linked = bill.paymentTransactionId && payments.get(bill.paymentTransactionId)
    const payment = linked && matchesPayment(bill, linked, today) ? linked : null
    const status = payment ? 'Paid' : bill.dueDate < today ? 'Overdue' : 'Pending'
    return { bill, payment, status }
  }).sort((a, b) => Number(!!a.payment) - Number(!!b.payment) || a.bill.dueDate.localeCompare(b.bill.dueDate))

  if (!nextIncome || !isCalendarDate(nextIncome) || nextIncome <= today) {
    return { bills, horizon: null }
  }

  // Schedule overdue bills today without changing their original due dates.
  const scheduled = bills.filter(({ bill, payment }) => !payment && bill.dueDate < nextIncome)
    .map(({ bill }) => ({
      id: bill.id,
      date: bill.dueDate < today ? today : bill.dueDate,
      amountPaise: bill.amountPaise,
    }))
  const totalPaise = scheduled.reduce((total, item) => total + item.amountPaise, 0)
  if (!Number.isSafeInteger(totalPaise)) {
    return { bills, horizon: null, error: 'The total due is too large to calculate safely.' }
  }
  return { bills, horizon: { nextIncome, scheduled, totalPaise } }
}
