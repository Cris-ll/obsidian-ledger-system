import { readFileSync } from 'node:fs'
import { writeFileSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const command = process.argv[2] || ''
const args = parseArgs(process.argv.slice(3))
const base = process.env.FINANCE_API_BASE || 'http://127.0.0.1:8732/api'

try {
  if (command === 'write') await writeEntry()
  else if (command === 'query') await query()
  else if (command === 'correct') await correct()
  else if (command === 'self-test') await getJson('/self-test')
  else if (command === 'export-obsidian') await postJson('/export/obsidian', {})
  else if (command === 'export-site') await exportSite()
  else usage()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}

async function writeEntry() {
  const payload = readPayload()
  const path = args.write ? '/entries' : '/entries/dry-run'
  await postJson(path, payload)
}

async function query() {
  const intent = args.intent || 'recent'
  const date = args.date || new Date().toISOString().slice(0, 10)
  const month = date.slice(0, 7)
  const dashboard = await fetchJson<{
    entries: Array<Record<string, string | number>>
    summary: {
      assetBalances: Array<{ name: string; amount: number }>
      currentMonthDue: number
      dueItems: unknown[]
    }
  }>(`/dashboard?month=${encodeURIComponent(month)}`)
  const entries = dashboard.entries as Array<Record<string, string | number>>
  const money = (value: number) => Number(value || 0).toFixed(2)
  if (intent === 'recent') {
    const rows = entries.slice(0, Number(args.limit || 5)).map((entry) => `${entry.date} ${entry.type} ${money(Number(entry.amount))}，${entry.category}，${entry.assetAccount || entry.debtAccount || '-'}`)
    return print({ status: 'OK', intent, rows, reply: rows.length ? `最近 ${rows.length} 笔流水：\n${rows.map((row, index) => `${index + 1}. ${row}`).join('\n')}` : '最近没有流水。' })
  }
  if (intent === 'today-expense') {
    const amount = sum(entries.filter((entry) => entry.date === date && entry.type === '支出'))
    return print({ status: 'OK', intent, date, amount, reply: `${date} 支出：${money(amount)}。` })
  }
  if (intent === 'month-expense') {
    const amount = sum(entries.filter((entry) => String(entry.date).startsWith(month) && entry.type === '支出'))
    return print({ status: 'OK', intent, month, amount, reply: `${month} 支出：${money(amount)}。` })
  }
  if (intent === 'category-month') {
    const amount = sum(entries.filter((entry) => String(entry.date).startsWith(month) && entry.type === '支出' && entry.category === args.category))
    return print({ status: 'OK', intent, month, category: args.category, amount, reply: `${month} ${args.category}支出：${money(amount)}。` })
  }
  if (intent === 'account-balance') {
    const account = args.account || ''
    const row = dashboard.summary.assetBalances.find((item) => item.name === account)
    return print({ status: 'OK', intent, account, balance: row?.amount || 0, reply: `${account}余额约：${money(row?.amount || 0)}。` })
  }
  if (intent === 'month-due') {
    return print({ status: 'OK', intent, month, amount: dashboard.summary.currentMonthDue, items: dashboard.summary.dueItems, reply: `${month} 本月应还：${money(dashboard.summary.currentMonthDue)}。` })
  }
  throw new Error(`不支持的查询意图：${intent}`)
}

async function correct() {
  const limit = Number(args.limit || 20)
  const index = Number(args.index || 1)
  const rows = await fetchJson(`/entries?limit=${limit}`) as Array<Record<string, unknown>>
  const target = rows[index - 1]
  if (!target) throw new Error(`只能操作最近 ${limit} 笔流水，当前没有第 ${index} 笔`)
  if (!args.write) {
    const after = { ...target, [fieldMap(args.field || '')]: args.value || '' }
    return print({ status: 'DRY_RUN', action: args.action || 'update', index, before: target, after, reply: `确认改错：最近第 ${index} 笔。回复“确认”后执行。` })
  }
  if ((args.action || 'update') === 'delete') await deleteJson(`/entries/${target.id}`)
  else await patchJson(`/entries/${target.id}`, { [fieldMap(args.field || '')]: args.value || '' })
}

async function exportSite() {
  const dashboard = await fetchJson(`/dashboard${args.month ? `?month=${encodeURIComponent(args.month)}` : ''}`)
  if (!args.out || args.out === '-') return print(dashboard)
  mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true })
  writeFileSync(args.out, `${JSON.stringify(dashboard, null, 2)}\n`, 'utf8')
  print({ status: 'OK', out: args.out })
}

function fieldMap(field: string) {
  const map: Record<string, string> = {
    金额: 'amount',
    分类: 'category',
    账户: 'assetAccount',
    负债账户: 'debtAccount',
    备注: 'note',
    应还日期: 'dueDate',
    往来对象: 'contact',
  }
  if (!map[field]) throw new Error(`只允许修改：${Object.keys(map).join('、')}`)
  return map[field]
}

function readPayload() {
  if (args.json) return JSON.parse(args.json)
  if (args.jsonFile) return JSON.parse(readFileSync(args.jsonFile, 'utf8'))
  throw new Error('缺少 --json')
}

async function getJson(path: string) {
  print(await fetchJson(path))
}

async function postJson(path: string, body: unknown) {
  print(await fetchJson(path, { method: 'POST', body }))
}

async function patchJson(path: string, body: unknown) {
  print(await fetchJson(path, { method: 'PATCH', body }))
}

async function deleteJson(path: string) {
  print(await fetchJson(path, { method: 'DELETE' }))
}

async function fetchJson<T = unknown>(path: string, options: { method?: string; body?: unknown } = {}) {
  const response = await fetch(`${base}${path}`, {
    method: options.method || 'GET',
    headers: {
      'content-type': 'application/json',
      ...(process.env.FINANCE_API_TOKEN ? { 'x-finance-token': process.env.FINANCE_API_TOKEN } : {}),
    },
    body: options.body == null ? undefined : JSON.stringify(options.body),
  })
  const data = await response.json() as { error?: string } & T
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`)
  return data
}

type CliArgs = Record<string, string | undefined> & { write?: boolean }

function parseArgs(items: string[]) {
  const parsed: CliArgs = {}
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]
    if (item === '--write') parsed.write = true
    else if (item === '--dry-run') parsed.write = false
    else if (item.startsWith('--')) parsed[toCamel(item.slice(2))] = items[++index]
  }
  return parsed
}

function toCamel(value: string) {
  return value.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase())
}

function sum(rows: Array<Record<string, string | number>>) {
  return Number(rows.reduce((total, row) => total + Number(row.amount || 0), 0).toFixed(2))
}

function print(data: unknown) {
  console.log(JSON.stringify(data, null, 2))
}

function usage() {
  console.log('用法：finance-cli <write|query|correct|self-test|export-obsidian> ...')
}
