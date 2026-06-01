import { describe, expect, it } from 'vitest'
import {
  allValue,
  applyFilters,
  categoryExpense,
  createDefaultFilters,
  createFilterOptions,
  dailyExpense,
  latestEntry,
  sumByType,
  threeMonthTrend,
  withBudgets,
} from './finance'
import type { FinanceSnapshot } from './types'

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
    assetAccounts: [{ name: '微信', initialBalance: 0 }],
    debtAccounts: [{ name: '花呗', initialDebt: 0 }],
    receivables: [{ contact: '李四', initialAmount: 0 }],
    personalDebts: [],
    budgets: [
      { category: '餐饮', monthlyBudget: 1100 },
      { category: '医疗', monthlyBudget: 200 },
    ],
  },
  summary: {
    assetTotal: 0,
    receivableTotal: 0,
    platformDebtTotal: 0,
    personalDebtTotal: 0,
    netAsset: 0,
    currentMonthDue: 0,
    currentMonthIncome: 0,
    currentMonthExpense: 0,
    currentMonthRepayment: 0,
    assetBalances: [],
    platformDebtBalances: [],
    personalDebtBalances: [],
    receivables: [],
    dueItems: [],
    latestEntry: null,
  },
  entries: [
    entry('1', '2026-06-01', '支出', 18.5, '餐饮', '微信', '', ''),
    entry('2', '2026-06-02', '支出', 400, '医疗', '', '花呗', ''),
    entry('3', '2026-06-03', '收入', 10000, '收入', '微信', '', ''),
    entry('4', '2026-05-30', '支出', 20, '餐饮', '微信', '', '李四'),
  ],
  installments: [],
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

describe('finance helpers', () => {
  it('默认筛选使用导出的选中月份', () => {
    expect(createDefaultFilters(snapshot)).toMatchObject({
      month: '2026-06',
      type: allValue,
    })
  })

  it('筛选选项合并配置和流水字段', () => {
    const options = createFilterOptions(snapshot)

    expect(options.months).toEqual(['2026-05', '2026-06'])
    expect(options.types).toEqual(['支出', '收入'])
    expect(options.categories).toContain('医疗')
    expect(options.assetAccounts).toContain('微信')
    expect(options.debtAccounts).toContain('花呗')
    expect(options.contacts).toContain('李四')
  })

  it('筛选选项固定常用顺序和其他项位置', () => {
    const options = createFilterOptions({
      ...snapshot,
      config: {
        ...snapshot.config,
        debtAccounts: [
          { name: '其他负债', initialDebt: 0 },
          { name: '花呗', initialDebt: 0 },
          { name: '借呗', initialDebt: 0 },
        ],
        budgets: [
          { category: '其他', monthlyBudget: 0 },
          { category: '餐饮', monthlyBudget: 1100 },
          { category: '医疗', monthlyBudget: 200 },
        ],
      },
      entries: [
        entry('1', '2026-06-01', '支出', 18.5, '其他', '微信', '其他负债', ''),
        entry('2', '2026-06-02', '支出', 400, '餐饮', '', '花呗', ''),
      ],
    })

    expect(options.types).toContain('收入')
    expect(options.categories.at(-1)).toBe('其他')
    expect(options.debtAccounts.at(-1)).toBe('其他负债')
  })

  it('多条件筛选同时作用于流水和图表输入', () => {
    const rows = applyFilters(snapshot.entries, {
      month: '2026-06',
      type: '支出',
      category: '医疗',
      assetAccount: allValue,
      debtAccount: '花呗',
      contact: allValue,
    })

    expect(rows.map((row) => row.id)).toEqual(['2'])
    expect(sumByType(rows, '支出')).toBe(400)
  })

  it('生成本月日消费趋势和近三个月趋势', () => {
    const juneRows = applyFilters(snapshot.entries, { ...createDefaultFilters(snapshot) })

    expect(dailyExpense(juneRows, '2026-06')).toHaveLength(30)
    expect(dailyExpense(juneRows, '2026-06')[0].amount).toBe(18.5)
    expect(threeMonthTrend(snapshot.entries, '2026-06').map((item) => item.month)).toEqual([
      '2026-04',
      '2026-05',
      '2026-06',
    ])
  })

  it('生成分类消费并叠加预算', () => {
    const points = withBudgets(categoryExpense(snapshot.entries, ['餐饮', '医疗']), snapshot)

    expect(points.find((item) => item.category === '餐饮')).toMatchObject({
      amount: 38.5,
      budget: 1100,
    })
  })

  it('最近一笔按日期和行号倒序', () => {
    expect(latestEntry(snapshot.entries)?.id).toBe('3')
  })
})
