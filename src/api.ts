import type { BudgetItem, EntryPayload, FinanceEntry, FinanceSnapshot, InstallmentPlan } from './types'

const envBase = import.meta.env.VITE_FINANCE_API_BASE as string | undefined

export const apiBase = envBase || '/api'

export async function getDashboard(month?: string) {
  const query = month ? `?month=${encodeURIComponent(month)}` : ''
  try {
    return await request<FinanceSnapshot>(`/dashboard${query}`)
  } catch (error) {
    if (!import.meta.env.DEV) throw error
    const response = await fetch('/finance.json', {
      credentials: 'same-origin',
    })
    if (!response.ok) throw error
    return (await response.json()) as FinanceSnapshot
  }
}

export async function createEntryDryRun(payload: EntryPayload) {
  return request<{ status: string; message: string; source_id: string; entry: FinanceEntry }>('/entries/dry-run', {
    method: 'POST',
    body: payload,
  })
}

export async function createEntry(payload: EntryPayload) {
  return request<{ status: string; message: string; entry: FinanceEntry }>('/entries', {
    method: 'POST',
    body: payload,
  })
}

export async function updateEntry(id: string, payload: Partial<EntryPayload>) {
  return request<{ status: string; entry: FinanceEntry }>(`/entries/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
  })
}

export async function deleteEntry(id: string) {
  return request<{ status: string; entry: FinanceEntry }>(`/entries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function saveBudgets(rows: BudgetItem[]) {
  return request<BudgetItem[]>('/budgets', {
    method: 'PUT',
    body: rows,
  })
}

export async function saveInstallments(rows: InstallmentPlan[]) {
  return request<InstallmentPlan[]>('/installments', {
    method: 'PUT',
    body: rows,
  })
}

export async function saveConfig(snapshot: FinanceSnapshot) {
  return request<FinanceSnapshot['config']>('/config', {
    method: 'PUT',
    body: snapshot.config,
  })
}

export async function runSelfTest() {
  return request<{ status: string; pass: number; warn: number; fail: number; anomalies: unknown[] }>('/self-test')
}

export async function request<T>(path: string, options: { method?: string; body?: unknown } = {}) {
  const hasBody = options.body != null
  const method = options.method || 'GET'
  const readOnly = method === 'GET' && !hasBody
  const requestPath = readOnly ? withCacheBuster(path) : path
  const response = await fetch(`${apiBase}${requestPath}`, {
    method,
    credentials: 'include',
    cache: readOnly ? 'no-store' : 'default',
    headers: hasBody ? {
      'content-type': 'application/json',
    } : undefined,
    body: hasBody ? JSON.stringify(options.body) : undefined,
  })
  const raw = await response.text()
  const data = raw ? safeJson(raw) : null
  if (!response.ok) throw new Error(errorMessage(data) || `API ${response.status}`)
  return data as T
}

function withCacheBuster(path: string) {
  const separator = path.includes('?') ? '&' : '?'
  return `${path}${separator}_=${Date.now()}`
}

function errorMessage(data: unknown) {
  if (typeof data !== 'object' || data == null || !('error' in data)) return ''
  const error = data.error
  return typeof error === 'string' ? error : ''
}

function safeJson(raw: string) {
  try {
    return JSON.parse(raw)
  } catch {
    return { error: raw || 'Invalid JSON response' }
  }
}
