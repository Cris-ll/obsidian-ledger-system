import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export const TYPES = ['支出', '收入', '转账', '还款', '借入', '借出', '收回'] as const
export const EXPENSE_CATEGORIES = ['餐饮', '交通', '购物', '娱乐', '居住', '医疗', '其他'] as const
export const CATEGORIES = ['餐饮', '交通', '购物', '娱乐', '居住', '医疗', '收入', '转账', '还款', '借入', '借出', '收回', '其他'] as const
export const ASSET_ACCOUNTS = ['微信', '支付宝', '中国银行储蓄卡', '现金'] as const
export const DEBT_ACCOUNTS = ['花呗', '借呗', '美团月付', '中国银行信用卡', '其他负债'] as const

const tableStart = '<!-- LEDGER_TABLE_START -->'
const tableEnd = '<!-- LEDGER_TABLE_END -->'
const installmentStart = '<!-- INSTALLMENT_TABLE_START -->'
const installmentEnd = '<!-- INSTALLMENT_TABLE_END -->'
const voidNoteRe = /\[误记(?:删除)?\]/

export type EntryInput = {
  source_id?: string
  transaction_id?: string
  日期?: string
  类型?: string
  金额?: number | string
  分类?: string
  账户?: string
  负债账户?: string
  备注?: string
  应还日期?: string
  往来对象?: string
  date?: string
  type?: string
  amount?: number | string
  category?: string
  assetAccount?: string
  debtAccount?: string
  note?: string
  dueDate?: string
  contact?: string
  items?: Array<{ name: string; amount: number }>
}

export type EntryRecord = {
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
  items: Array<{ name: string; amount: number }>
}

export type InstallmentRecord = {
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

export type ConfigData = {
  incomeTarget: number
  assetAccounts: Array<{ name: string; initialBalance: number }>
  debtAccounts: Array<{ name: string; initialDebt: number }>
  receivables: Array<{ contact: string; initialAmount: number }>
  personalDebts: Array<{ contact: string; initialAmount: number }>
  budgets: Array<{ category: string; monthlyBudget: number }>
}

export type FinanceAnomaly = {
  level: 'error' | 'warning'
  type: string
  message: string
  file: string
  lineNo: number | null
}

type ConfigRow = { kind: string; name: string; amount: number }
type EntryRow = {
  id: string
  source_id: string
  date: string
  type: string
  amount: number
  category: string
  asset_account: string
  debt_account: string
  note: string
  due_date: string
  contact: string
}
type ItemRow = { entry_id: string; name: string; amount: number }
type InstallmentRow = {
  id: string
  start_date: string
  debt_account: string
  total: number
  terms: number
  per_term: number
  schedule_text: string
  first_due_date: string
  repayment_day: number
  category: string
  repay_account: string
  note: string
  status: string
}

export function defaultDbPath() {
  return process.env.FINANCE_DB_PATH || path.resolve(process.cwd(), 'data', 'finance.db')
}

export function openFinanceDb(dbPath = defaultDbPath()) {
  mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  initializeDatabase(db)
  return db
}

export function initializeDatabase(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS config_items (
      kind TEXT NOT NULL,
      name TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (kind, name)
    );
    CREATE TABLE IF NOT EXISTS entries (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL UNIQUE,
      date TEXT NOT NULL,
      type TEXT NOT NULL,
      amount REAL NOT NULL,
      category TEXT NOT NULL,
      asset_account TEXT NOT NULL DEFAULT '',
      debt_account TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      due_date TEXT NOT NULL DEFAULT '',
      contact TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS entry_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_id TEXT NOT NULL,
      name TEXT NOT NULL,
      amount REAL NOT NULL,
      FOREIGN KEY (entry_id) REFERENCES entries(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS installments (
      id TEXT PRIMARY KEY,
      start_date TEXT NOT NULL,
      debt_account TEXT NOT NULL,
      total REAL NOT NULL,
      terms INTEGER NOT NULL,
      per_term REAL NOT NULL,
      schedule_text TEXT NOT NULL,
      first_due_date TEXT NOT NULL,
      repayment_day INTEGER NOT NULL,
      category TEXT NOT NULL,
      repay_account TEXT NOT NULL,
      note TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      time TEXT NOT NULL,
      status TEXT NOT NULL,
      source_id TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS export_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      time TEXT NOT NULL,
      target_root TEXT NOT NULL,
      status TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT ''
    );
  `)
  seedDefaults(db)
}

function seedDefaults(db: DatabaseSync) {
  const count = Number((db.prepare('SELECT count(*) AS count FROM config_items').get() as { count: number }).count)
  if (count > 0) return
  const now = new Date().toISOString()
  const insert = db.prepare('INSERT INTO config_items (kind, name, amount, updated_at) VALUES (?, ?, ?, ?)')
  for (const name of ASSET_ACCOUNTS) insert.run('asset', name, 0, now)
  for (const name of DEBT_ACCOUNTS) insert.run('debt', name, 0, now)
  for (const category of EXPENSE_CATEGORIES) insert.run('budget', category, defaultBudget(category), now)
  insert.run('income_target', '月收入目标', 10000, now)
}

function defaultBudget(category: string) {
  const defaults = new Map([
    ['餐饮', 1100],
    ['交通', 200],
    ['购物', 300],
    ['娱乐', 400],
    ['居住', 2200],
    ['医疗', 200],
    ['其他', 200],
  ])
  return defaults.get(category) || 0
}

export function normalizeEntryInput(raw: EntryInput): EntryRecord {
  const entry = {
    sourceId: normalizeSourceId(raw.source_id ?? raw.transaction_id ?? ''),
    date: stringField(raw.日期 ?? raw.date),
    type: stringField(raw.类型 ?? raw.type),
    amount: parsePositiveAmount(raw.金额 ?? raw.amount),
    category: stringField(raw.分类 ?? raw.category),
    assetAccount: stringField(raw.账户 ?? raw.assetAccount),
    debtAccount: stringField(raw.负债账户 ?? raw.debtAccount),
    note: stringField(raw.备注 ?? raw.note),
    dueDate: stringField(raw.应还日期 ?? raw.dueDate),
    contact: stringField(raw.往来对象 ?? raw.contact),
    items: normalizeItems(raw.items || []),
  }
  if (!entry.sourceId) entry.sourceId = makeSourceId(entry)
  validateEntry(entry)
  return {
    ...entry,
    id: '',
    month: entry.date.slice(0, 7),
    file: 'database',
    lineNo: 0,
  }
}

function normalizeItems(items: Array<{ name: string; amount: number }>) {
  return items
    .map((item) => ({ name: stringField(item.name), amount: roundMoney(item.amount) }))
    .filter((item) => item.name && item.amount > 0)
}

function validateEntry(entry: Omit<EntryRecord, 'id' | 'month' | 'file' | 'lineNo'>) {
  if (!isValidDate(entry.date)) throw new Error(`日期无效：${entry.date}`)
  if (!TYPES.includes(entry.type as (typeof TYPES)[number])) throw new Error(`类型不在预设列表：${entry.type}`)
  if (!CATEGORIES.includes(entry.category as (typeof CATEGORIES)[number])) throw new Error(`分类不在预设列表：${entry.category}`)
  if (entry.dueDate && !isValidDate(entry.dueDate)) throw new Error(`应还日期无效：${entry.dueDate}`)

  if (entry.type === '支出') {
    if (!EXPENSE_CATEGORIES.includes(entry.category as (typeof EXPENSE_CATEGORIES)[number])) throw new Error('支出分类必须是消费分类')
    if (!entry.assetAccount && !entry.debtAccount) throw new Error('缺少账户或负债账户')
    if (entry.assetAccount && !ASSET_ACCOUNTS.includes(entry.assetAccount as (typeof ASSET_ACCOUNTS)[number])) throw new Error(`账户不在预设列表：${entry.assetAccount}`)
    if (entry.debtAccount && !DEBT_ACCOUNTS.includes(entry.debtAccount as (typeof DEBT_ACCOUNTS)[number])) throw new Error(`负债账户不在预设列表：${entry.debtAccount}`)
    if (entry.assetAccount && entry.debtAccount) throw new Error('支出不能同时填写账户和负债账户')
  }
  if (entry.type === '收入') {
    if (entry.category !== '收入') throw new Error('收入分类必须是收入')
    requireAsset(entry.assetAccount)
    requireEmptyDebt(entry.type, entry.debtAccount)
  }
  if (entry.type === '转账') {
    if (entry.category !== '转账') throw new Error('转账分类必须是转账')
    if (!parseTransfer(entry.assetAccount)) throw new Error('转账账户必须写成“转出账户→转入账户”')
    requireEmptyDebt(entry.type, entry.debtAccount)
  }
  if (entry.type === '还款') {
    if (entry.category !== '还款') throw new Error('还款分类必须是还款')
    requireAsset(entry.assetAccount)
    requireDebt(entry.debtAccount)
    if (entry.debtAccount === '其他负债' && !entry.contact) throw new Error('个人还款必须填写往来对象')
  }
  if (entry.type === '借入') {
    if (entry.category !== '借入') throw new Error('借入分类必须是借入')
    requireAsset(entry.assetAccount)
    requireDebt(entry.debtAccount)
    if (entry.debtAccount === '其他负债' && !entry.contact) throw new Error('向个人借入必须填写往来对象')
  }
  if (entry.type === '借出' || entry.type === '收回') {
    if (entry.category !== entry.type) throw new Error(`${entry.type}分类必须是${entry.type}`)
    requireAsset(entry.assetAccount)
    requireEmptyDebt(entry.type, entry.debtAccount)
    if (!entry.contact) throw new Error(`${entry.type}必须填写往来对象`)
  }
}

function requireAsset(account: string) {
  if (!ASSET_ACCOUNTS.includes(account as (typeof ASSET_ACCOUNTS)[number])) throw new Error(`账户不在预设列表：${account}`)
}

function requireDebt(account: string) {
  if (!DEBT_ACCOUNTS.includes(account as (typeof DEBT_ACCOUNTS)[number])) throw new Error(`负债账户不在预设列表：${account}`)
}

function requireEmptyDebt(type: string, account: string) {
  if (account) throw new Error(`${type}不应填写负债账户`)
}

export function insertEntry(db: DatabaseSync, raw: EntryInput) {
  const entry = normalizeEntryInput(raw)
  const duplicate = db.prepare('SELECT id FROM entries WHERE source_id = ?').get(entry.sourceId) as { id: string } | undefined
  if (duplicate) {
    appendAuditLog(db, 'DUPLICATE', entry.sourceId, entrySummary(entry), 'source_id 已存在，未重复写入')
    return { status: 'DUPLICATE', entry: getEntryById(db, duplicate.id), message: 'source_id 已存在，未重复写入' }
  }
  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  db.exec('BEGIN')
  try {
    db.prepare(`
      INSERT INTO entries
        (id, source_id, date, type, amount, category, asset_account, debt_account, note, due_date, contact, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, entry.sourceId, entry.date, entry.type, entry.amount, entry.category, entry.assetAccount, entry.debtAccount, entry.note, entry.dueDate, entry.contact, now, now)
    replaceEntryItems(db, id, entry.items)
    appendAuditLog(db, 'WRITTEN', entry.sourceId, entrySummary(entry), '')
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return { status: 'WRITTEN', entry: getEntryById(db, id), message: '已写入流水' }
}

export function updateEntry(db: DatabaseSync, id: string, raw: EntryInput) {
  const current = getEntryById(db, id)
  if (!current) throw new Error(`流水不存在：${id}`)
  const normalized = normalizeEntryInput({
    source_id: current.sourceId,
    date: current.date,
    type: current.type,
    amount: current.amount,
    category: current.category,
    assetAccount: current.assetAccount,
    debtAccount: current.debtAccount,
    note: current.note,
    dueDate: current.dueDate,
    contact: current.contact,
    items: current.items,
    ...raw,
  })
  const now = new Date().toISOString()
  db.exec('BEGIN')
  try {
    db.prepare(`
      UPDATE entries SET
        date = ?, type = ?, amount = ?, category = ?, asset_account = ?, debt_account = ?,
        note = ?, due_date = ?, contact = ?, updated_at = ?
      WHERE id = ? AND deleted_at IS NULL
    `).run(normalized.date, normalized.type, normalized.amount, normalized.category, normalized.assetAccount, normalized.debtAccount, normalized.note, normalized.dueDate, normalized.contact, now, id)
    replaceEntryItems(db, id, normalized.items)
    appendAuditLog(db, 'UPDATED', normalized.sourceId, entrySummary(normalized), id)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
  return getEntryById(db, id)
}

export function deleteEntry(db: DatabaseSync, id: string) {
  const current = getEntryById(db, id)
  if (!current) throw new Error(`流水不存在：${id}`)
  db.prepare('UPDATE entries SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL').run(new Date().toISOString(), new Date().toISOString(), id)
  appendAuditLog(db, 'DELETED', current.sourceId, entrySummary(current), id)
  return current
}

function replaceEntryItems(db: DatabaseSync, entryId: string, items: Array<{ name: string; amount: number }>) {
  db.prepare('DELETE FROM entry_items WHERE entry_id = ?').run(entryId)
  const insert = db.prepare('INSERT INTO entry_items (entry_id, name, amount) VALUES (?, ?, ?)')
  for (const item of items) insert.run(entryId, item.name, item.amount)
}

export function getEntryById(db: DatabaseSync, id: string) {
  const row = db.prepare('SELECT * FROM entries WHERE id = ? AND deleted_at IS NULL').get(id) as EntryRow | undefined
  return row ? mapEntry(row, getEntryItems(db).get(row.id) || []) : null
}

export function listEntries(db: DatabaseSync, filters: Record<string, string | number | undefined> = {}) {
  const rows = db.prepare('SELECT * FROM entries WHERE deleted_at IS NULL ORDER BY date DESC, created_at DESC').all() as EntryRow[]
  let entries = rows.map((row) => mapEntry(row, getEntryItems(db).get(row.id) || []))
  const month = stringField(filters.month)
  const type = stringField(filters.type)
  const category = stringField(filters.category)
  const assetAccount = stringField(filters.assetAccount)
  const debtAccount = stringField(filters.debtAccount)
  const contact = stringField(filters.contact)
  if (month) entries = entries.filter((entry) => entry.month === month)
  if (type) entries = entries.filter((entry) => entry.type === type)
  if (category) entries = entries.filter((entry) => entry.category === category)
  if (assetAccount) entries = entries.filter((entry) => entry.assetAccount === assetAccount)
  if (debtAccount) entries = entries.filter((entry) => entry.debtAccount === debtAccount)
  if (contact) entries = entries.filter((entry) => entry.contact === contact)
  const limit = Number(filters.limit || 0)
  return limit > 0 ? entries.slice(0, limit) : entries
}

function getEntryItems(db: DatabaseSync) {
  const rows = db.prepare('SELECT entry_id, name, amount FROM entry_items ORDER BY id').all() as ItemRow[]
  const map = new Map<string, Array<{ name: string; amount: number }>>()
  for (const row of rows) {
    const current = map.get(row.entry_id) || []
    current.push({ name: row.name, amount: roundMoney(row.amount) })
    map.set(row.entry_id, current)
  }
  return map
}

function mapEntry(row: EntryRow, items: Array<{ name: string; amount: number }>): EntryRecord {
  return {
    id: row.id,
    sourceId: row.source_id,
    date: row.date,
    month: row.date.slice(0, 7),
    type: row.type,
    amount: roundMoney(row.amount),
    category: row.category,
    assetAccount: row.asset_account,
    debtAccount: row.debt_account,
    note: row.note,
    dueDate: row.due_date,
    contact: row.contact,
    file: 'database',
    lineNo: 0,
    items,
  }
}

export function getConfig(db: DatabaseSync): ConfigData {
  const rows = db.prepare('SELECT kind, name, amount FROM config_items ORDER BY name').all() as ConfigRow[]
  const byKind = (kind: string) => rows.filter((row) => row.kind === kind)
  const amountOf = (kind: string, name: string) => rows.find((row) => row.kind === kind && row.name === name)?.amount || 0
  return {
    incomeTarget: roundMoney(amountOf('income_target', '月收入目标')),
    assetAccounts: byKind('asset').map((row) => ({ name: row.name, initialBalance: roundMoney(row.amount) })),
    debtAccounts: byKind('debt').map((row) => ({ name: row.name, initialDebt: roundMoney(row.amount) })),
    receivables: byKind('receivable').map((row) => ({ contact: row.name, initialAmount: roundMoney(row.amount) })),
    personalDebts: byKind('personal_debt').map((row) => ({ contact: row.name, initialAmount: roundMoney(row.amount) })),
    budgets: byKind('budget').map((row) => ({ category: row.name, monthlyBudget: roundMoney(row.amount) })),
  }
}

export function replaceConfigKind(db: DatabaseSync, kind: string, rows: Array<{ name: string; amount: number }>) {
  const now = new Date().toISOString()
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM config_items WHERE kind = ?').run(kind)
    const insert = db.prepare('INSERT INTO config_items (kind, name, amount, updated_at) VALUES (?, ?, ?, ?)')
    for (const row of rows) insert.run(kind, row.name, roundMoney(row.amount), now)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

export function replaceInstallments(db: DatabaseSync, records: InstallmentRecord[]) {
  const now = new Date().toISOString()
  db.exec('BEGIN')
  try {
    db.prepare('UPDATE installments SET deleted_at = ?, updated_at = ? WHERE deleted_at IS NULL').run(now, now)
    const upsert = db.prepare(`
      INSERT INTO installments
        (id, start_date, debt_account, total, terms, per_term, schedule_text, first_due_date, repayment_day, category, repay_account, note, status, updated_at, deleted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      ON CONFLICT(id) DO UPDATE SET
        start_date = excluded.start_date, debt_account = excluded.debt_account, total = excluded.total,
        terms = excluded.terms, per_term = excluded.per_term, schedule_text = excluded.schedule_text,
        first_due_date = excluded.first_due_date, repayment_day = excluded.repayment_day,
        category = excluded.category, repay_account = excluded.repay_account, note = excluded.note,
        status = excluded.status, updated_at = excluded.updated_at, deleted_at = NULL
    `)
    for (const record of records) {
      const normalized = normalizeInstallment(record)
      upsert.run(
        normalized.id,
        normalized.startDate,
        normalized.debtAccount,
        normalized.total,
        normalized.terms,
        normalized.perTerm,
        normalized.scheduleText,
        normalized.firstDueDate,
        normalized.repaymentDay,
        normalized.category,
        normalized.repayAccount,
        normalized.note,
        normalized.status,
        now,
      )
    }
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

function normalizeInstallment(record: InstallmentRecord) {
  if (!record.id) throw new Error('计划ID 不能为空')
  if (!isValidDate(record.startDate)) throw new Error(`开始日期无效：${record.startDate}`)
  if (!isValidDate(record.firstDueDate)) throw new Error(`首还日期无效：${record.firstDueDate}`)
  if (!DEBT_ACCOUNTS.includes(record.debtAccount as (typeof DEBT_ACCOUNTS)[number])) throw new Error(`负债账户不在预设列表：${record.debtAccount}`)
  if (!ASSET_ACCOUNTS.includes(record.repayAccount as (typeof ASSET_ACCOUNTS)[number])) throw new Error(`还款账户不在预设列表：${record.repayAccount}`)
  if (record.total <= 0) throw new Error('总金额必须大于 0')
  if (record.terms <= 0) throw new Error('期数必须大于 0')
  return {
    ...record,
    total: roundMoney(record.total),
    perTerm: roundMoney(record.perTerm),
    repaymentDay: Math.max(1, Math.min(31, Number(record.repaymentDay || 1))),
    category: CATEGORIES.includes(record.category as (typeof CATEGORIES)[number]) ? record.category : '其他',
  }
}

export function getInstallments(db: DatabaseSync, selectedMonth = currentMonthKey()) {
  const rows = db.prepare('SELECT * FROM installments WHERE deleted_at IS NULL ORDER BY first_due_date, id').all() as InstallmentRow[]
  return enrichInstallments(rows.map(mapInstallment), listEntries(db), selectedMonth)
}

function mapInstallment(row: InstallmentRow): InstallmentRecord {
  return {
    id: row.id,
    startDate: row.start_date,
    debtAccount: row.debt_account,
    total: roundMoney(row.total),
    terms: row.terms,
    perTerm: roundMoney(row.per_term),
    scheduleText: row.schedule_text,
    firstDueDate: row.first_due_date,
    repaymentDay: row.repayment_day,
    category: row.category,
    repayAccount: row.repay_account,
    note: row.note,
    status: row.status,
    paid: 0,
    remaining: 0,
    remainingTerms: 0,
    currentMonthDue: 0,
    nextDueDate: '',
    progress: 0,
  }
}

export function buildDashboard(db: DatabaseSync, selectedMonth = currentMonthKey()) {
  if (!isValidMonth(selectedMonth)) throw new Error(`月份无效：${selectedMonth}`)
  const config = getConfig(db)
  const entries = listEntries(db)
  const installments = getInstallments(db, selectedMonth)
  const monthRows = entries.filter((entry) => entry.month === selectedMonth)
  const assets = assetBalances(entries, new Map(config.assetAccounts.map((item) => [item.name, item.initialBalance])))
  const platformDebts = platformDebtBalances(entries, new Map(config.debtAccounts.map((item) => [item.name, item.initialDebt])), installments)
  const receivables = receivableBalances(entries, new Map(config.receivables.map((item) => [item.contact, item.initialAmount])))
  const personalDebts = personalDebtBalances(entries, new Map(config.personalDebts.map((item) => [item.contact, item.initialAmount])))
  const currentDueItems = dueItems(entries, installments, selectedMonth)
  const assetTotal = roundMoney(assets.reduce((total, item) => total + item.amount, 0))
  const receivableTotal = roundMoney(receivables.reduce((total, item) => total + Math.max(0, item.amount), 0))
  const platformDebtTotal = roundMoney(platformDebts.reduce((total, item) => total + Math.max(0, item.amount), 0))
  const personalDebtTotal = roundMoney(personalDebts.reduce((total, item) => total + Math.max(0, item.amount), 0))
  const months = [...new Set([...entries.map((entry) => entry.month), selectedMonth])].sort()

  return {
    meta: {
      generatedAt: new Date().toISOString(),
      selectedMonth,
      months,
      ledgerFiles: ['finance.db'],
      entryCount: entries.length,
      vaultRoot: process.env.OBSIDIAN_EXPORT_ROOT || '',
    },
    config,
    summary: {
      assetTotal,
      receivableTotal,
      platformDebtTotal,
      personalDebtTotal,
      netAsset: roundMoney(assetTotal + receivableTotal - platformDebtTotal - personalDebtTotal),
      currentMonthDue: roundMoney(currentDueItems.reduce((total, item) => total + item.amount, 0)),
      currentMonthIncome: sum(monthRows.filter((row) => row.type === '收入')),
      currentMonthExpense: sum(monthRows.filter((row) => row.type === '支出')),
      currentMonthRepayment: sum(monthRows.filter((row) => row.type === '还款')),
      assetBalances: assets,
      platformDebtBalances: platformDebts,
      personalDebtBalances: personalDebts,
      receivables,
      dueItems: currentDueItems,
      latestEntry: entries[0] || null,
    },
    entries,
    installments,
    series: {
      dailyExpense: buildDailyExpenseSeries(monthRows, selectedMonth),
      threeMonthTrend: buildThreeMonthTrend(entries, selectedMonth),
      categoryExpense: buildCategoryExpense(monthRows, new Map(config.budgets.map((item) => [item.category, item.monthlyBudget]))),
    },
    anomalies: selfTest(db).anomalies,
  }
}

export function selfTest(db: DatabaseSync) {
  const anomalies: FinanceAnomaly[] = []
  for (const entry of listEntries(db)) {
    try {
      validateEntry(entry)
    } catch (error) {
      anomalies.push(anomaly('error', 'invalid_entry', error instanceof Error ? error.message : String(error), { file: 'finance.db' }))
    }
  }
  for (const installment of getInstallments(db)) {
    try {
      normalizeInstallment(installment)
    } catch (error) {
      anomalies.push(anomaly('error', 'invalid_installment', error instanceof Error ? error.message : String(error), { file: 'finance.db' }))
    }
  }
  const dashboard = buildDashboardForSelfTest(db)
  for (const item of dashboard.assets.filter((entry) => entry.amount < -0.005)) {
    anomalies.push(anomaly('warning', 'negative_asset_balance', `${item.name} 余额为负，请检查初始余额、转账或付款账户`))
  }
  for (const item of dashboard.receivables.filter((entry) => entry.amount < -0.005)) {
    anomalies.push(anomaly('warning', 'negative_receivable', `${item.contact} 收回金额超过已记录借出/初始应收`))
  }
  for (const item of dashboard.personalDebts.filter((entry) => entry.amount < -0.005)) {
    anomalies.push(anomaly('warning', 'negative_personal_debt', `${item.contact} 还款金额超过已记录借入/初始欠款`))
  }
  const fail = anomalies.filter((item) => item.level === 'error').length
  const warn = anomalies.filter((item) => item.level === 'warning').length
  return { status: fail ? 'FAIL' : 'PASS', pass: fail ? 0 : 1, warn, fail, anomalies }
}

function buildDashboardForSelfTest(db: DatabaseSync) {
  const config = getConfig(db)
  const entries = listEntries(db)
  const installments = getInstallments(db)
  return {
    assets: assetBalances(entries, new Map(config.assetAccounts.map((item) => [item.name, item.initialBalance]))),
    receivables: receivableBalances(entries, new Map(config.receivables.map((item) => [item.contact, item.initialAmount]))),
    personalDebts: personalDebtBalances(entries, new Map(config.personalDebts.map((item) => [item.contact, item.initialAmount]))),
    debts: platformDebtBalances(entries, new Map(config.debtAccounts.map((item) => [item.name, item.initialDebt])), installments),
  }
}

export function exportObsidianBackup(db: DatabaseSync, targetRoot: string) {
  const result = selfTest(db)
  if (result.fail > 0) throw new Error('自检失败，禁止覆盖 Obsidian 备份')
  const financeRoot = path.join(targetRoot, '00_财务')
  const ledgerRoot = path.join(financeRoot, '流水')
  mkdirSync(ledgerRoot, { recursive: true })
  writeAtomic(path.join(financeRoot, '财务配置.md'), renderConfig(getConfig(db)))
  writeAtomic(path.join(financeRoot, '分期计划.md'), renderInstallments(getInstallments(db)))
  const byMonth = new Map<string, EntryRecord[]>()
  for (const entry of listEntries(db).slice().sort((a, b) => a.date.localeCompare(b.date))) {
    const rows = byMonth.get(entry.month) || []
    rows.push(entry)
    byMonth.set(entry.month, rows)
  }
  const months = byMonth.size ? [...byMonth.keys()] : [currentMonthKey()]
  for (const month of months) writeAtomic(path.join(ledgerRoot, `${month}.md`), renderLedger(month, byMonth.get(month) || []))
  db.prepare('INSERT INTO export_log (time, target_root, status, detail) VALUES (?, ?, ?, ?)').run(new Date().toISOString(), targetRoot, 'OK', `${months.length} months`)
  return { status: 'OK', targetRoot, months }
}

export function importObsidianVault(db: DatabaseSync, vaultRoot: string, reset = false) {
  const config = parseMarkdownConfig(readIfExists(path.join(vaultRoot, '00_财务', '财务配置.md')))
  const entries = parseMarkdownLedgers(vaultRoot)
  const installments = parseMarkdownInstallments(readIfExists(path.join(vaultRoot, '00_财务', '分期计划.md')))
  if (reset) {
    db.exec('DELETE FROM entry_items; DELETE FROM entries; DELETE FROM installments; DELETE FROM config_items;')
  }
  replaceConfigKind(db, 'asset', config.assetAccounts.map((item) => ({ name: item.name, amount: item.initialBalance })))
  replaceConfigKind(db, 'debt', config.debtAccounts.map((item) => ({ name: item.name, amount: item.initialDebt })))
  replaceConfigKind(db, 'receivable', config.receivables.map((item) => ({ name: item.contact, amount: item.initialAmount })))
  replaceConfigKind(db, 'personal_debt', config.personalDebts.map((item) => ({ name: item.contact, amount: item.initialAmount })))
  replaceConfigKind(db, 'budget', config.budgets.map((item) => ({ name: item.category, amount: item.monthlyBudget })))
  replaceConfigKind(db, 'income_target', [{ name: '月收入目标', amount: config.incomeTarget }])
  replaceInstallments(db, installments)
  for (const entry of entries) {
    if (!db.prepare('SELECT id FROM entries WHERE source_id = ?').get(entry.source_id || '')) {
      insertEntry(db, entry)
    }
  }
  return { entries: entries.length, installments: installments.length, config }
}

function parseMarkdownConfig(text: string): ConfigData {
  const incomeTarget = parseTwoColumnTable(text, '字段', '金额').get('月收入目标') || 0
  return {
    incomeTarget: roundMoney(incomeTarget),
    assetAccounts: [...parseTwoColumnTable(text, '账户', '初始余额')].map(([name, amount]) => ({ name, initialBalance: roundMoney(amount) })),
    debtAccounts: [...parseTwoColumnTable(text, '负债账户', '初始欠款')].map(([name, amount]) => ({ name, initialDebt: roundMoney(amount) })),
    receivables: [...parseTwoColumnTable(text, '往来对象', '初始应收')].map(([contact, amount]) => ({ contact, initialAmount: roundMoney(amount) })),
    personalDebts: [...parseTwoColumnTable(text, '往来对象', '初始欠款')].map(([contact, amount]) => ({ contact, initialAmount: roundMoney(amount) })),
    budgets: [...parseTwoColumnTable(text, '分类', '月预算')].map(([category, amount]) => ({ category, monthlyBudget: roundMoney(amount) })),
  }
}

function parseMarkdownLedgers(vaultRoot: string): EntryInput[] {
  const ledgerRoot = path.join(vaultRoot, '00_财务', '流水')
  if (!existsSync(ledgerRoot)) return []
  const rows: EntryInput[] = []
  for (const file of readdirSync(ledgerRoot).filter((item) => /^\d{4}-\d{2}\.md$/.test(item)).sort()) {
    const marked = readMarkedTable(readFileSync(path.join(ledgerRoot, file), 'utf8'), tableStart, tableEnd)
    const lines = marked.split(/\r?\n/)
    const headerIndex = lines.findIndex((line) => /^\|\s*日期\s*\|\s*类型\s*\|\s*金额\s*\|\s*分类\s*\|\s*账户\s*\|/.test(line))
    if (headerIndex < 0) continue
    for (const line of lines.slice(headerIndex + 2)) {
      if (!/^\|/.test(line.trim())) continue
      const marker = line.match(/<!--\s*source_id:([^>]+?)\s*-->/)?.[1]?.trim() || ''
      const cells = splitTableRow(line.replace(/\s*<!--.*?-->\s*$/g, ''))
      if (cells.length < 9 || voidNoteRe.test(cells[6] || '')) continue
      rows.push({
        source_id: marker || `import-${stableId([file, line])}`,
        日期: cells[0],
        类型: cells[1],
        金额: cells[2],
        分类: cells[3],
        账户: cells[4],
        负债账户: cells[5],
        备注: cells[6],
        应还日期: cells[7],
        往来对象: cells[8],
      })
    }
  }
  return rows
}

function parseMarkdownInstallments(text: string): InstallmentRecord[] {
  const marked = readMarkedTable(text, installmentStart, installmentEnd)
  const lines = marked.split(/\r?\n/)
  const headerIndex = lines.findIndex((line) => /^\|\s*计划ID\s*\|\s*开始日期\s*\|/.test(line))
  if (headerIndex < 0) return []
  return lines
    .slice(headerIndex + 2)
    .filter((line) => /^\|/.test(line.trim()))
    .map(splitTableRow)
    .filter((cells) => cells.length >= 13)
    .map((cells) => ({
      id: cells[0],
      startDate: cells[1],
      debtAccount: cells[2],
      total: parseAmount(cells[3]),
      terms: Number(String(cells[4]).replace(/[^0-9]/g, '')) || 0,
      perTerm: parseAmount(cells[5]),
      scheduleText: cells[6],
      firstDueDate: cells[7],
      repaymentDay: Number(String(cells[8]).replace(/[^0-9]/g, '')) || 1,
      category: cells[9],
      repayAccount: cells[10],
      note: cells[11],
      status: cells[12],
      paid: 0,
      remaining: 0,
      remainingTerms: 0,
      currentMonthDue: 0,
      nextDueDate: '',
      progress: 0,
    }))
}

function renderConfig(config: ConfigData) {
  return [
    '---',
    'type: finance-config',
    'status: backup',
    '---',
    '# 财务配置',
    '',
    '> 本文件由独立财务网站数据库自动导出，只作为 Obsidian 备份。',
    '',
    '## 账户初始余额',
    renderTable(['账户', '初始余额'], config.assetAccounts.map((item) => [item.name, money(item.initialBalance)])),
    '## 负债初始欠款',
    renderTable(['负债账户', '初始欠款'], config.debtAccounts.map((item) => [item.name, money(item.initialDebt)])),
    '## 应收初始余额',
    renderTable(['往来对象', '初始应收'], config.receivables.map((item) => [item.contact, money(item.initialAmount)])),
    '## 个人负债初始余额',
    renderTable(['往来对象', '初始欠款'], config.personalDebts.map((item) => [item.contact, money(item.initialAmount)])),
    '## 月收入目标',
    renderTable(['字段', '金额'], [['月收入目标', money(config.incomeTarget)]]),
    '## 月度分类预算',
    renderTable(['分类', '月预算'], config.budgets.map((item) => [item.category, money(item.monthlyBudget)])),
    '',
  ].join('\n')
}

function renderInstallments(rows: InstallmentRecord[]) {
  return [
    '---',
    'type: finance-installments',
    'status: backup',
    '---',
    '# 分期计划',
    '',
    '> 本文件由独立财务网站数据库自动导出，只作为 Obsidian 备份。',
    '',
    installmentStart,
    renderTable(
      ['计划ID', '开始日期', '负债账户', '总金额', '期数', '每期金额', '每期应还', '首还日期', '还款日', '分类', '还款账户', '备注', '状态'],
      rows.map((item) => [
        item.id,
        item.startDate,
        item.debtAccount,
        money(item.total),
        String(item.terms),
        money(item.perTerm),
        item.scheduleText,
        item.firstDueDate,
        String(item.repaymentDay),
        item.category,
        item.repayAccount,
        item.note,
        item.status,
      ]),
    ),
    installmentEnd,
    '',
  ].join('\n')
}

function renderLedger(month: string, rows: EntryRecord[]) {
  const lines = [
    '---',
    'type: finance-ledger',
    `month: ${month}`,
    'status: backup',
    '---',
    `# ${month} 流水`,
    '',
    tableStart,
    '| 日期 | 类型 | 金额 | 分类 | 账户 | 负债账户 | 备注 | 应还日期 | 往来对象 |',
    '|---|---|---:|---|---|---|---|---|---|',
    ...rows.map((entry) => `${renderTableRow([entry.date, entry.type, money(entry.amount), entry.category, entry.assetAccount, entry.debtAccount, entry.note, entry.dueDate, entry.contact])} <!-- source_id:${entry.sourceId} -->`),
    tableEnd,
    '',
  ]
  return lines.join('\n')
}

function renderTable(headers: string[], rows: string[][]) {
  return [
    renderTableRow(headers),
    `|${headers.map((_, index) => (index === 1 ? '---:' : '---')).join('|')}|`,
    ...rows.map(renderTableRow),
    '',
  ].join('\n')
}

function renderTableRow(cells: string[]) {
  return `| ${cells.map(cell).join(' | ')} |`
}

function readIfExists(filePath: string) {
  return existsSync(filePath) ? readFileSync(filePath, 'utf8') : ''
}

function writeAtomic(filePath: string, content: string) {
  mkdirSync(path.dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(tmp, content, 'utf8')
  renameSync(tmp, filePath)
}

function parseTwoColumnTable(text: string, h1: string, h2: string) {
  const lines = text.split(/\r?\n/)
  const headerIndex = lines.findIndex((line) => {
    if (!/^\|/.test(line.trim())) return false
    const cells = splitTableRow(line)
    return cells[0] === h1 && cells[1] === h2
  })
  if (headerIndex < 0) return new Map<string, number>()
  const map = new Map<string, number>()
  for (const line of lines.slice(headerIndex + 2)) {
    if (!/^\|/.test(line.trim())) break
    const cells = splitTableRow(line)
    if (cells.length >= 2) map.set(cells[0], parseAmount(cells[1]) || 0)
  }
  return map
}

function readMarkedTable(text: string, start: string, end: string) {
  const s = text.indexOf(start)
  const e = text.indexOf(end)
  return s >= 0 && e > s ? text.slice(s + start.length, e) : text
}

function splitTableRow(line: string) {
  const token = '\uE000'
  return String(line || '')
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .replace(/\\\|/g, token)
    .split('|')
    .map((item) => item.replaceAll(token, '|').trim())
}

function assetBalances(rows: EntryRecord[], initialAssets: Map<string, number>) {
  return ASSET_ACCOUNTS.map((name) => ({
    name,
    amount: roundMoney((initialAssets.get(name) || 0) + rows.reduce((total, row) => total + assetDelta(row, name), 0)),
  }))
}

function platformDebtBalances(rows: EntryRecord[], initialDebts: Map<string, number>, plans: InstallmentRecord[]) {
  return DEBT_ACCOUNTS.map((name) => ({
    name,
    amount: roundMoney((initialDebts.get(name) || 0) + initializedInstallmentPrincipal(plans, name) + rows.reduce((total, row) => total + platformDebtDelta(row, name), 0)),
  }))
}

function receivableBalances(rows: EntryRecord[], initialReceivables: Map<string, number>) {
  const map = new Map(initialReceivables)
  for (const row of rows) {
    if (!row.contact || (row.type !== '借出' && row.type !== '收回')) continue
    map.set(row.contact, (map.get(row.contact) || 0) + (row.type === '借出' ? row.amount : -row.amount))
  }
  return [...map.entries()].map(([contact, amount]) => ({ contact, amount: roundMoney(amount) })).filter((item) => Math.abs(item.amount) >= 0.005)
}

function personalDebtBalances(rows: EntryRecord[], initialPersonalDebts: Map<string, number>) {
  const map = new Map(initialPersonalDebts)
  for (const row of rows) {
    if (!row.contact || row.debtAccount !== '其他负债' || (row.type !== '借入' && row.type !== '还款')) continue
    map.set(row.contact, (map.get(row.contact) || 0) + (row.type === '借入' ? row.amount : -row.amount))
  }
  return [...map.entries()].map(([contact, amount]) => ({ contact, amount: roundMoney(amount) })).filter((item) => Math.abs(item.amount) >= 0.005)
}

function enrichInstallments(plans: InstallmentRecord[], rows: EntryRecord[], selectedMonth: string) {
  const today = new Date().toISOString().slice(0, 10)
  return plans.map((plan) => {
    const paid = installmentPaid(rows, plan.id)
    const remaining = roundMoney(Math.max(0, plan.total - paid))
    const nextIndex = Array.from({ length: plan.terms }, (_, index) => index).find((index) => dueDateForPlan(plan, index) >= today)
    return {
      ...plan,
      paid,
      remaining,
      remainingTerms: remainingInstallmentTerms(plan, paid),
      currentMonthDue: installmentDueForMonth(plan, rows, selectedMonth),
      nextDueDate: nextIndex == null ? '' : dueDateForPlan(plan, nextIndex),
      progress: plan.total > 0 ? Math.min(100, Math.round((paid / plan.total) * 100)) : 0,
    }
  })
}

function dueItems(rows: EntryRecord[], installments: InstallmentRecord[], month: string) {
  const map = new Map<string, number>(DEBT_ACCOUNTS.map((name) => [name, 0]))
  for (const account of DEBT_ACCOUNTS) {
    const amount = rows
      .filter((row) => row.debtAccount === account && row.dueDate && row.dueDate.startsWith(month))
      .reduce((total, row) => {
        if (row.type === '还款') return total - row.amount
        if (row.type === '支出' || row.type === '借入') return total + row.amount
        return total
      }, 0)
    if (amount > 0) map.set(account, roundMoney((map.get(account) || 0) + amount))
  }
  for (const plan of installments) {
    if (plan.currentMonthDue > 0) map.set(plan.debtAccount, roundMoney((map.get(plan.debtAccount) || 0) + plan.currentMonthDue))
  }
  return [...map.entries()].map(([name, amount]) => ({ name, amount: roundMoney(amount) })).filter((item) => item.amount > 0)
}

function buildDailyExpenseSeries(monthRows: EntryRecord[], selectedMonth: string) {
  const [year, month] = selectedMonth.split('-').map(Number)
  return Array.from({ length: daysInMonth(year, month) }, (_, index) => {
    const date = `${selectedMonth}-${String(index + 1).padStart(2, '0')}`
    return { date, amount: sum(monthRows.filter((row) => row.date === date && row.type === '支出')) }
  })
}

function buildThreeMonthTrend(rows: EntryRecord[], selectedMonth: string) {
  return [-2, -1, 0].map((offset) => {
    const month = addMonths(`${selectedMonth}-01`, offset).slice(0, 7)
    const monthRows = rows.filter((row) => row.month === month)
    const income = sum(monthRows.filter((row) => row.type === '收入'))
    const expense = sum(monthRows.filter((row) => row.type === '支出'))
    const repayment = sum(monthRows.filter((row) => row.type === '还款'))
    return { month, income, expense, repayment, net: roundMoney(income - expense) }
  })
}

function buildCategoryExpense(monthRows: EntryRecord[], budgets: Map<string, number>) {
  const total = sum(monthRows.filter((row) => row.type === '支出'))
  return EXPENSE_CATEGORIES.map((category) => {
    const amount = sum(monthRows.filter((row) => row.type === '支出' && row.category === category))
    const budget = roundMoney(budgets.get(category) || 0)
    return {
      category,
      amount,
      budget,
      budgetRatio: budget > 0 ? roundMoney((amount / budget) * 100) : 0,
      share: total > 0 ? roundMoney((amount / total) * 100) : 0,
    }
  })
}

function assetDelta(row: EntryRecord, account: string) {
  if (row.type === '收入' && row.assetAccount === account) return row.amount
  if (row.type === '支出' && row.assetAccount === account) return -row.amount
  if (row.type === '还款' && row.assetAccount === account) return -row.amount
  if (row.type === '借入' && row.assetAccount === account) return row.amount
  if (row.type === '借出' && row.assetAccount === account) return -row.amount
  if (row.type === '收回' && row.assetAccount === account) return row.amount
  if (row.type === '转账') {
    const transfer = parseTransfer(row.assetAccount)
    if (transfer?.from === account) return -row.amount
    if (transfer?.to === account) return row.amount
  }
  return 0
}

function platformDebtDelta(row: EntryRecord, account: string) {
  if (row.debtAccount !== account) return 0
  if (account === '其他负债' && row.contact) return 0
  if (row.type === '支出' || row.type === '借入') return row.amount
  if (row.type === '还款') return -row.amount
  return 0
}

function initializedInstallmentPrincipal(plans: InstallmentRecord[], account: string) {
  return plans.filter((plan) => plan.status === '初始化' && plan.debtAccount === account).reduce((total, plan) => total + plan.total, 0)
}

function installmentSchedule(plan: InstallmentRecord) {
  const values = String(plan.scheduleText || '')
    .split(/[/,，、\s]+/)
    .map((value) => parseAmount(value))
    .filter((value) => Number.isFinite(value) && value > 0)
    .map(roundMoney)
  if (values.length === plan.terms) return values
  return Array.from({ length: plan.terms }, (_, index) => roundMoney(Math.max(0, Math.min(plan.perTerm, plan.total - plan.perTerm * index))))
}

function installmentPaid(rows: EntryRecord[], planId: string) {
  return sum(rows.filter((row) => row.type === '还款' && planTag(row) === planId))
}

function remainingInstallmentTerms(plan: InstallmentRecord, paid: number) {
  let paidLeft = Math.max(0, paid)
  let remaining = 0
  for (const amount of installmentSchedule(plan)) {
    if (paidLeft >= amount - 0.005) paidLeft -= amount
    else remaining += 1
  }
  return remaining
}

function installmentDueForMonth(plan: InstallmentRecord, rows: EntryRecord[], month: string) {
  const scheduled = installmentSchedule(plan).reduce((total, amount, index) => dueDateForPlan(plan, index).startsWith(month) ? total + amount : total, 0)
  const paid = sum(rows.filter((row) => row.type === '还款' && planTag(row) === plan.id && (row.dueDate || row.date).startsWith(month)))
  return roundMoney(Math.max(0, scheduled - paid))
}

function dueDateForPlan(plan: InstallmentRecord, index: number) {
  const base = addMonths(plan.firstDueDate, index)
  if (!base) return ''
  const [year, month] = base.split('-').map(Number)
  const day = Math.max(1, plan.repaymentDay || Number(plan.firstDueDate.slice(-2)))
  return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(day, daysInMonth(year, month))).padStart(2, '0')}`
}

function planTag(row: EntryRecord) {
  return String(row.note || '').match(/\[计划:([^\]]+)\]/)?.[1] || ''
}

function parseTransfer(value: string) {
  const parts = String(value || '').split('→').map((item) => item.trim())
  if (parts.length !== 2) return null
  const [from, to] = parts
  if (!ASSET_ACCOUNTS.includes(from as (typeof ASSET_ACCOUNTS)[number]) || !ASSET_ACCOUNTS.includes(to as (typeof ASSET_ACCOUNTS)[number]) || from === to) return null
  return { from, to }
}

function addMonths(dateString: string, months: number) {
  if (!isValidDate(dateString)) return ''
  const [year, month, day] = dateString.split('-').map(Number)
  const zeroBased = month - 1 + months
  const nextYear = year + Math.floor(zeroBased / 12)
  const nextMonthIndex = ((zeroBased % 12) + 12) % 12
  const nextMonth = nextMonthIndex + 1
  const nextDay = Math.min(day, daysInMonth(nextYear, nextMonth))
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`
}

function daysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate()
}

function currentMonthKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function isValidDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00`).getTime())
}

function isValidMonth(value: string) {
  return /^\d{4}-\d{2}$/.test(value) && isValidDate(`${value}-01`)
}

function parsePositiveAmount(value: unknown) {
  const amount = parseAmount(value)
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('金额必须是大于 0 的数字')
  return roundMoney(amount)
}

function parseAmount(value: unknown) {
  const amount = Number(String(value ?? '').replace(/[^0-9.-]/g, ''))
  return Number.isFinite(amount) ? amount : NaN
}

function sum(rows: EntryRecord[]) {
  return roundMoney(rows.reduce((total, row) => total + row.amount, 0))
}

function roundMoney(value: number) {
  return Number((Number(value || 0)).toFixed(2))
}

function money(value: number) {
  return roundMoney(value).toFixed(2)
}

function stringField(value: unknown) {
  return String(value ?? '').trim()
}

function normalizeSourceId(value: unknown) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  if (/^[A-Za-z0-9_.:-]{1,120}$/.test(raw)) return raw
  return `hash-${crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24)}`
}

function makeSourceId(entry: Pick<EntryRecord, 'date' | 'type' | 'amount' | 'category' | 'assetAccount' | 'debtAccount' | 'note' | 'dueDate' | 'contact'>) {
  return `auto-${stableId([entry.date, entry.type, String(entry.amount), entry.category, entry.assetAccount, entry.debtAccount, entry.note, entry.dueDate, entry.contact])}`
}

function stableId(parts: string[]) {
  return crypto.createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 16)
}

function appendAuditLog(db: DatabaseSync, status: string, sourceId: string, summary: string, detail: string) {
  db.prepare('INSERT INTO audit_log (time, status, source_id, summary, detail) VALUES (?, ?, ?, ?, ?)').run(new Date().toISOString(), status, sourceId, summary, detail)
}

function entrySummary(entry: Pick<EntryRecord, 'date' | 'type' | 'amount' | 'category' | 'assetAccount' | 'debtAccount' | 'note'>) {
  const account = entry.assetAccount || entry.debtAccount || '未填账户'
  return `${entry.date}，${entry.type} ${money(entry.amount)}，${entry.category}，${account}${entry.note ? `，备注${entry.note}` : ''}`
}

function anomaly(level: 'error' | 'warning', type: string, message: string, source: { file?: string; lineNo?: number } = {}): FinanceAnomaly {
  return { level, type, message, file: source.file || '', lineNo: source.lineNo || null }
}

function cell(value: string | number) {
  return String(value ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim()
}
