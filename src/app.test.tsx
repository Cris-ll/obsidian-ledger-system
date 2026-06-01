/* @vitest-environment jsdom */

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import type { FinanceSnapshot } from './types'

const getDashboard = vi.fn(async (...args: [string?]) => {
  void args
  return snapshot
})

vi.mock('./api', () => ({
  getDashboard: (month?: string) => getDashboard(month),
  createEntryDryRun: vi.fn(async () => ({ message: '校验通过' })),
  createEntry: vi.fn(async () => ({ message: '已写入' })),
  updateEntry: vi.fn(async () => ({ message: '已修改' })),
  deleteEntry: vi.fn(async () => ({ message: '已删除' })),
  runSelfTest: vi.fn(async () => ({ status: 'PASS', pass: 1, warn: 0, fail: 0, anomalies: [] })),
  saveBudgets: vi.fn(async () => []),
  saveConfig: vi.fn(async () => ({})),
  saveInstallments: vi.fn(async () => []),
}))

beforeAll(() => {
  class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  vi.stubGlobal('ResizeObserver', ResizeObserverMock)
  vi.stubGlobal('matchMedia', vi.fn().mockImplementation(() => ({
    matches: false,
    media: '',
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })))
})

beforeEach(() => {
  window.history.replaceState({}, '', '/')
  getDashboard.mockClear()
})

describe('finance app routes', () => {
  it('默认进入看板页，并显示一级导航', async () => {
    render(<App />)

    await waitFor(() => expect(screen.getByRole('heading', { name: '财务看板' })).toBeInTheDocument())

    expect(screen.getByRole('link', { name: '看板' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: '记账' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '设置' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '筛选' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '刷新数据' })).toBeInTheDocument()
    expect(screen.queryByText(/已载入/)).not.toBeInTheDocument()
  })

  it('记账页默认只展示高频字段，高级信息需要手动展开', async () => {
    window.history.replaceState({}, '', '/entries')
    const user = userEvent.setup()

    render(<App />)

    await waitFor(() => expect(screen.getByRole('heading', { name: '快速记一笔' })).toBeInTheDocument())

    expect(screen.getByLabelText('类型')).toBeInTheDocument()
    expect(screen.getByLabelText('金额')).toBeInTheDocument()
    expect(screen.getByLabelText('分类')).toBeInTheDocument()
    expect(screen.queryByLabelText('负债账户')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('往来对象')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '高级信息' }))

    expect(screen.getByLabelText('负债账户')).toBeInTheDocument()
    expect(screen.getByLabelText('往来对象')).toBeInTheDocument()
    expect(screen.getByLabelText('备注')).toBeInTheDocument()
  })

  it('设置页拆成预算、账户、分期三个独立子区', async () => {
    window.history.replaceState({}, '', '/settings')
    render(<App />)

    await waitFor(() => expect(screen.getByRole('heading', { name: '系统设置' })).toBeInTheDocument())

    expect(screen.getByRole('tab', { name: '预算' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '账户' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '分期' })).toBeInTheDocument()
  })
})

const snapshot: FinanceSnapshot = {
  meta: {
    generatedAt: '2026-06-08T00:00:00.000Z',
    selectedMonth: '2026-06',
    months: ['2026-05', '2026-06'],
    ledgerFiles: ['2026-05.md', '2026-06.md'],
    entryCount: 4,
    vaultRoot: '/vault',
  },
  config: {
    incomeTarget: 10000,
    assetAccounts: [{ name: '微信', initialBalance: 500 }],
    debtAccounts: [{ name: '花呗', initialDebt: 1200 }],
    receivables: [{ contact: '李四', initialAmount: 0 }],
    personalDebts: [{ contact: '王五', initialAmount: 200 }],
    budgets: [
      { category: '餐饮', monthlyBudget: 1100 },
      { category: '医疗', monthlyBudget: 200 },
    ],
  },
  summary: {
    assetTotal: 500,
    receivableTotal: 0,
    platformDebtTotal: 1200,
    personalDebtTotal: 200,
    netAsset: -900,
    currentMonthDue: 200,
    currentMonthIncome: 10000,
    currentMonthExpense: 418.5,
    currentMonthRepayment: 0,
    assetBalances: [{ name: '微信', amount: 500 }],
    platformDebtBalances: [{ name: '花呗', amount: 1200 }],
    personalDebtBalances: [{ contact: '王五', amount: 200 }],
    receivables: [],
    dueItems: [{ name: '花呗', amount: 200 }],
    latestEntry: null,
  },
  entries: [
    entry('1', '2026-06-01', '支出', 18.5, '餐饮', '微信', '', ''),
    entry('2', '2026-06-02', '支出', 400, '医疗', '', '花呗', ''),
    entry('3', '2026-06-03', '收入', 10000, '收入', '微信', '', ''),
    entry('4', '2026-05-30', '支出', 20, '餐饮', '微信', '', '李四'),
  ],
  installments: [
    {
      id: 'FP-202606',
      startDate: '2026-06-01',
      debtAccount: '花呗',
      total: 1200,
      terms: 6,
      perTerm: 200,
      scheduleText: '2026-06 ~ 2026-11',
      firstDueDate: '2026-06-10',
      repaymentDay: 10,
      category: '购物',
      repayAccount: '微信',
      note: '',
      status: '进行中',
      paid: 200,
      remaining: 1000,
      remainingTerms: 5,
      currentMonthDue: 200,
      nextDueDate: '2026-07-10',
      progress: 16.7,
    },
  ],
  series: {
    dailyExpense: [],
    threeMonthTrend: [],
    categoryExpense: [],
  },
  anomalies: [],
}

function entry(
  id: string,
  date: string,
  type: string,
  amount: number,
  category: string,
  assetAccount: string,
  debtAccount: string,
  contact: string,
) {
  return {
    id,
    sourceId: id,
    date,
    month: date.slice(0, 7),
    type,
    amount,
    category,
    assetAccount,
    debtAccount,
    note: '',
    dueDate: '',
    contact,
    file: `${date.slice(0, 7)}.md`,
    lineNo: Number(id),
  }
}
