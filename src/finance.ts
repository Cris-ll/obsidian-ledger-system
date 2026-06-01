import type {
  CategoryExpensePoint,
  DailyExpensePoint,
  Filters,
  FinanceEntry,
  FinanceSnapshot,
  ThreeMonthPoint,
} from './types'

export const allValue = '全部'
export const financeEntryTypes = ['支出', '收入', '转账', '还款', '借入', '借出', '收回']

export function currency(value: number) {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    maximumFractionDigits: 2,
  }).format(value || 0)
}

export function compactCurrency(value: number) {
  return new Intl.NumberFormat('zh-CN', {
    notation: Math.abs(value) >= 10000 ? 'compact' : 'standard',
    maximumFractionDigits: Math.abs(value) >= 10000 ? 1 : 0,
  }).format(value || 0)
}

export function shortDate(value: string) {
  if (!value) return '-'
  return value.slice(5)
}

export function monthLabel(value: string) {
  if (!value) return '-'
  return value.replace('-', ' 年 ') + ' 月'
}

export function createDefaultFilters(snapshot: FinanceSnapshot): Filters {
  return {
    month: snapshot.meta.selectedMonth || snapshot.meta.months.at(-1) || allValue,
    type: allValue,
    category: allValue,
    assetAccount: allValue,
    debtAccount: allValue,
    contact: allValue,
  }
}

export function uniqueSorted(values: string[], lastItems: string[] = []) {
  const uniqueValues = [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-CN'))
  const lastSet = new Set(lastItems)
  return [
    ...uniqueValues.filter((item) => !lastSet.has(item)),
    ...lastItems.filter((item) => uniqueValues.includes(item)),
  ]
}

function sortTypes(values: string[]) {
  const uniqueValues = [...new Set(values.filter(Boolean))]
  return [
    ...financeEntryTypes.filter((item) => uniqueValues.includes(item) || item === '收入'),
    ...uniqueValues.filter((item) => !financeEntryTypes.includes(item)).sort((a, b) => a.localeCompare(b, 'zh-CN')),
  ]
}

export function createFilterOptions(snapshot: FinanceSnapshot) {
  return {
    months: uniqueSorted([...snapshot.meta.months, ...snapshot.entries.map((entry) => entry.month)]),
    types: sortTypes(snapshot.entries.map((entry) => entry.type)),
    categories: uniqueSorted([
      ...snapshot.config.budgets.map((item) => item.category),
      ...snapshot.entries.map((entry) => entry.category),
    ], ['其他']),
    assetAccounts: uniqueSorted([
      ...snapshot.config.assetAccounts.map((item) => item.name),
      ...snapshot.entries.map((entry) => entry.assetAccount),
    ]),
    debtAccounts: uniqueSorted([
      ...snapshot.config.debtAccounts.map((item) => item.name),
      ...snapshot.entries.map((entry) => entry.debtAccount),
      ...snapshot.installments.map((item) => item.debtAccount),
    ], ['其他负债']),
    contacts: uniqueSorted([
      ...snapshot.config.receivables.map((item) => item.contact),
      ...snapshot.config.personalDebts.map((item) => item.contact),
      ...snapshot.entries.map((entry) => entry.contact),
    ]),
  }
}

export function applyFilters(entries: FinanceEntry[], filters: Filters) {
  return entries.filter((entry) => {
    if (filters.month !== allValue && entry.month !== filters.month) return false
    if (filters.type !== allValue && entry.type !== filters.type) return false
    if (filters.category !== allValue && entry.category !== filters.category) return false
    if (filters.assetAccount !== allValue && entry.assetAccount !== filters.assetAccount) return false
    if (filters.debtAccount !== allValue && entry.debtAccount !== filters.debtAccount) return false
    if (filters.contact !== allValue && entry.contact !== filters.contact) return false
    return true
  })
}

export function sumByType(entries: FinanceEntry[], type: string) {
  return round(entries.filter((entry) => entry.type === type).reduce((total, entry) => total + entry.amount, 0))
}

export function round(value: number) {
  return Number((value || 0).toFixed(2))
}

export function latestEntry(entries: FinanceEntry[]) {
  return [...entries].sort((a, b) => {
    const byDate = b.date.localeCompare(a.date)
    if (byDate !== 0) return byDate
    return b.lineNo - a.lineNo
  })[0] ?? null
}

export function daysInMonth(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Date(year, monthNumber, 0).getDate()
}

export function dailyExpense(entries: FinanceEntry[], month: string): DailyExpensePoint[] {
  if (!/^\d{4}-\d{2}$/.test(month)) return []
  return Array.from({ length: daysInMonth(month) }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, '0')}`
    return {
      date,
      amount: sumByType(entries.filter((entry) => entry.date === date), '支出'),
    }
  })
}

function addMonths(month: string, offset: number) {
  const [year, monthNumber] = month.split('-').map(Number)
  const date = new Date(year, monthNumber - 1 + offset, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function threeMonthTrend(entries: FinanceEntry[], selectedMonth: string): ThreeMonthPoint[] {
  if (!/^\d{4}-\d{2}$/.test(selectedMonth)) return []
  return [-2, -1, 0].map((offset) => {
    const month = addMonths(selectedMonth, offset)
    const monthRows = entries.filter((entry) => entry.month === month)
    const income = sumByType(monthRows, '收入')
    const expense = sumByType(monthRows, '支出')
    const repayment = sumByType(monthRows, '还款')
    return {
      month,
      income,
      expense,
      repayment,
      net: round(income - expense),
    }
  })
}

export function categoryExpense(entries: FinanceEntry[], categories: string[]): CategoryExpensePoint[] {
  const expenseRows = entries.filter((entry) => entry.type === '支出')
  const total = round(expenseRows.reduce((amount, entry) => amount + entry.amount, 0))
  return categories.map((category) => {
    const amount = round(expenseRows.filter((entry) => entry.category === category).reduce((sum, entry) => sum + entry.amount, 0))
    return {
      category,
      amount,
      budget: 0,
      budgetRatio: 0,
      share: total > 0 ? round((amount / total) * 100) : 0,
    }
  })
}

export function withBudgets(points: CategoryExpensePoint[], snapshot: FinanceSnapshot) {
  const budgets = new Map(snapshot.config.budgets.map((item) => [item.category, item.monthlyBudget]))
  return points.map((point) => {
    const budget = budgets.get(point.category) || 0
    return {
      ...point,
      budget,
      budgetRatio: budget > 0 ? round((point.amount / budget) * 100) : 0,
    }
  })
}

export function displayNote(note: string) {
  return String(note || '').replace(/\s*\[计划:[^\]]+\]/g, '').trim()
}
