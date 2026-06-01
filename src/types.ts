export type FinanceEntry = {
  id: string
  sourceId: string
  date: string
  month: string
  type: string
  amount: number
  category: string
  assetAccount: string
  debtAccount: string
  note: string
  dueDate: string
  contact: string
  file: string
  lineNo: number
  items?: Array<{ name: string; amount: number }>
}

export type MoneyItem = {
  name: string
  amount: number
}

export type ContactBalance = {
  contact: string
  amount: number
}

export type BudgetItem = {
  category: string
  monthlyBudget: number
}

export type InstallmentPlan = {
  id: string
  startDate: string
  debtAccount: string
  total: number
  terms: number
  perTerm: number
  scheduleText: string
  firstDueDate: string
  repaymentDay: number
  category: string
  repayAccount: string
  note: string
  status: string
  paid: number
  remaining: number
  remainingTerms: number
  currentMonthDue: number
  nextDueDate: string
  progress: number
}

export type DailyExpensePoint = {
  date: string
  amount: number
}

export type ThreeMonthPoint = {
  month: string
  income: number
  expense: number
  repayment: number
  net: number
}

export type CategoryExpensePoint = {
  category: string
  amount: number
  budget: number
  budgetRatio: number
  share: number
}

export type FinanceAnomaly = {
  level: string
  type: string
  message: string
  file: string
  lineNo: number | null
}

export type FinanceSnapshot = {
  meta: {
    generatedAt: string
    selectedMonth: string
    months: string[]
    ledgerFiles: string[]
    entryCount: number
    vaultRoot: string
  }
  config: {
    incomeTarget: number
    assetAccounts: Array<{ name: string; initialBalance: number }>
    debtAccounts: Array<{ name: string; initialDebt: number }>
    receivables: Array<{ contact: string; initialAmount: number }>
    personalDebts: Array<{ contact: string; initialAmount: number }>
    budgets: BudgetItem[]
  }
  summary: {
    assetTotal: number
    receivableTotal: number
    platformDebtTotal: number
    personalDebtTotal: number
    netAsset: number
    currentMonthDue: number
    currentMonthIncome: number
    currentMonthExpense: number
    currentMonthRepayment: number
    assetBalances: MoneyItem[]
    platformDebtBalances: MoneyItem[]
    personalDebtBalances: ContactBalance[]
    receivables: ContactBalance[]
    dueItems: MoneyItem[]
    latestEntry: FinanceEntry | null
  }
  entries: FinanceEntry[]
  installments: InstallmentPlan[]
  series: {
    dailyExpense: DailyExpensePoint[]
    threeMonthTrend: ThreeMonthPoint[]
    categoryExpense: CategoryExpensePoint[]
  }
  anomalies: FinanceAnomaly[]
}

export type Filters = {
  month: string
  type: string
  category: string
  assetAccount: string
  debtAccount: string
  contact: string
}

export type EntryPayload = {
  source_id?: string
  日期: string
  类型: string
  金额: number
  分类: string
  账户: string
  负债账户: string
  备注: string
  应还日期: string
  往来对象: string
  items?: Array<{ name: string; amount: number }>
}
