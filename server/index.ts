import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import {
  buildDashboard,
  deleteEntry,
  exportObsidianBackup,
  getConfig,
  getInstallments,
  insertEntry,
  listEntries,
  normalizeEntryInput,
  openFinanceDb,
  replaceConfigKind,
  replaceInstallments,
  selfTest,
  updateEntry,
} from './core.js'

const host = process.env.FINANCE_API_HOST || '127.0.0.1'
const port = Number(process.env.FINANCE_API_PORT || 8732)
const allowedOrigins = (process.env.FINANCE_ALLOWED_ORIGINS || 'http://localhost:5173,https://finance.vsdoex.asia')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)
const db = openFinanceDb()

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`)
    setCors(request, response)
    if (request.method === 'OPTIONS') {
      response.writeHead(204)
      response.end()
      return
    }

    if (url.pathname.startsWith('/api/')) requireApiAccess(request)

    if (request.method === 'GET' && url.pathname === '/healthz') return sendJson(response, { ok: true })
    if (request.method === 'GET' && url.pathname === '/api/dashboard') return sendJson(response, buildDashboard(db, url.searchParams.get('month') || undefined))
    if (request.method === 'GET' && url.pathname === '/api/options') return sendJson(response, buildOptions())
    if (request.method === 'GET' && url.pathname === '/api/entries') return sendJson(response, listEntries(db, Object.fromEntries(url.searchParams.entries())))
    if (request.method === 'POST' && url.pathname === '/api/entries/dry-run') {
      const entry = normalizeEntryInput(await readJson(request))
      return sendJson(response, {
        status: 'DRY_RUN',
        message: `确认写入：${entry.date}，${entry.type} ${entry.amount.toFixed(2)}，${entry.category}`,
        source_id: entry.sourceId,
        entry,
      })
    }
    if (request.method === 'POST' && url.pathname === '/api/entries') {
      const result = insertEntry(db, await readJson(request))
      await exportAfterMutation()
      return sendJson(response, result)
    }
    const entryMatch = url.pathname.match(/^\/api\/entries\/([^/]+)$/)
    if (entryMatch && request.method === 'PATCH') {
      const entry = updateEntry(db, decodeURIComponent(entryMatch[1]), await readJson(request))
      await exportAfterMutation()
      return sendJson(response, { status: 'WRITTEN', entry })
    }
    if (entryMatch && request.method === 'DELETE') {
      const entry = deleteEntry(db, decodeURIComponent(entryMatch[1]))
      await exportAfterMutation()
      return sendJson(response, { status: 'WRITTEN', entry })
    }
    if (request.method === 'GET' && url.pathname === '/api/installments') return sendJson(response, getInstallments(db, url.searchParams.get('month') || undefined))
    if (request.method === 'PUT' && url.pathname === '/api/installments') {
      replaceInstallments(db, await readJson(request))
      await exportAfterMutation()
      return sendJson(response, getInstallments(db))
    }
    if (request.method === 'GET' && url.pathname === '/api/budgets') return sendJson(response, getConfig(db).budgets)
    if (request.method === 'PUT' && url.pathname === '/api/budgets') {
      const rows = await readJson(request) as Array<{ category: string; monthlyBudget: number }>
      replaceConfigKind(db, 'budget', rows.map((item) => ({ name: item.category, amount: item.monthlyBudget })))
      await exportAfterMutation()
      return sendJson(response, getConfig(db).budgets)
    }
    if (request.method === 'GET' && url.pathname === '/api/config') return sendJson(response, getConfig(db))
    if (request.method === 'PUT' && url.pathname === '/api/config') {
      const config = await readJson(request) as ReturnType<typeof getConfig>
      replaceConfigKind(db, 'asset', config.assetAccounts.map((item) => ({ name: item.name, amount: item.initialBalance })))
      replaceConfigKind(db, 'debt', config.debtAccounts.map((item) => ({ name: item.name, amount: item.initialDebt })))
      replaceConfigKind(db, 'receivable', config.receivables.map((item) => ({ name: item.contact, amount: item.initialAmount })))
      replaceConfigKind(db, 'personal_debt', config.personalDebts.map((item) => ({ name: item.contact, amount: item.initialAmount })))
      replaceConfigKind(db, 'income_target', [{ name: '月收入目标', amount: config.incomeTarget }])
      await exportAfterMutation()
      return sendJson(response, getConfig(db))
    }
    if (request.method === 'POST' && url.pathname === '/api/export/obsidian') return sendJson(response, exportObsidianBackup(db, process.env.OBSIDIAN_EXPORT_ROOT || '/srv/obsidian-vault/CN'))
    if (request.method === 'GET' && url.pathname === '/api/self-test') return sendJson(response, selfTest(db))

    sendJson(response, { error: 'not_found' }, 404)
  } catch (error) {
    sendJson(response, { error: error instanceof Error ? error.message : String(error) }, 500)
  }
})

server.listen(port, host, () => {
  process.stdout.write(`finance-api listening on http://${host}:${port}\n`)
})

function buildOptions() {
  const dashboard = buildDashboard(db)
  return {
    months: dashboard.meta.months,
    types: [...new Set(dashboard.entries.map((entry) => entry.type))].sort(),
    categories: [...new Set([...dashboard.config.budgets.map((item) => item.category), ...dashboard.entries.map((entry) => entry.category)])].sort(),
    assetAccounts: [...new Set([...dashboard.config.assetAccounts.map((item) => item.name), ...dashboard.entries.map((entry) => entry.assetAccount).filter(Boolean)])].sort(),
    debtAccounts: [...new Set([...dashboard.config.debtAccounts.map((item) => item.name), ...dashboard.entries.map((entry) => entry.debtAccount).filter(Boolean)])].sort(),
    contacts: [...new Set([...dashboard.config.receivables.map((item) => item.contact), ...dashboard.config.personalDebts.map((item) => item.contact), ...dashboard.entries.map((entry) => entry.contact).filter(Boolean)])].sort(),
  }
}

async function exportAfterMutation() {
  if (!process.env.OBSIDIAN_EXPORT_ROOT) return
  exportObsidianBackup(db, process.env.OBSIDIAN_EXPORT_ROOT)
}

async function readJson(request: IncomingMessage) {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  const text = Buffer.concat(chunks).toString('utf8')
  return text ? JSON.parse(text) : {}
}

function sendJson(response: ServerResponse, data: unknown, status = 200) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  response.end(`${JSON.stringify(data, null, 2)}\n`)
}

function setCors(request: IncomingMessage, response: ServerResponse) {
  const origin = request.headers.origin
  if (typeof origin === 'string' && (allowedOrigins.includes(origin) || allowedOrigins.includes('*'))) {
    response.setHeader('access-control-allow-origin', origin)
    response.setHeader('access-control-allow-credentials', 'true')
    response.setHeader('vary', 'Origin')
  }
  response.setHeader('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
  response.setHeader('access-control-allow-headers', 'content-type,x-finance-token,cf-access-jwt-assertion')
}

function requireApiAccess(request: IncomingMessage) {
  const token = process.env.FINANCE_API_TOKEN
  if (!token) return
  const provided = request.headers['x-finance-token']
  const accessEmail = request.headers['cf-access-authenticated-user-email']
  if (provided === token || accessEmail) return
  throw new Error('未授权访问')
}
