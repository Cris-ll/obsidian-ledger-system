import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode, SetStateAction } from 'react'
import {
  AlertTriangle,
  CalendarDays,
  CreditCard,
  Database,
  Filter,
  HandCoins,
  LayoutDashboard,
  PieChart as PieChartIcon,
  ReceiptText,
  RefreshCw,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { BrowserRouter, NavLink, useLocation } from 'react-router-dom'
import './App.css'
import {
  createEntry,
  deleteEntry,
  getDashboard,
  saveBudgets,
  saveConfig,
  saveInstallments,
  updateEntry,
} from './api'
import {
  AccountSettingsPanel,
  BudgetSettingsPanel,
  createDefaultEntryPayload,
  createInstallmentDraft,
  type InlineNotice,
  EntryComposer,
  entryPayloadFromEntry,
  hasAdvancedEntryData,
  InstallmentSettingsPanel,
  RecentEntriesPanel,
} from './ManagePanel'
import {
  allValue,
  applyFilters,
  categoryExpense,
  compactCurrency,
  createDefaultFilters,
  createFilterOptions,
  currency,
  dailyExpense,
  displayNote,
  latestEntry,
  monthLabel,
  shortDate,
  sumByType,
  threeMonthTrend,
  withBudgets,
} from './finance'
import type { Filters, FinanceEntry, FinanceSnapshot, InstallmentPlan } from './types'

const chartColors = ['#2d7a5e', '#b57a42', '#4c6e91', '#a65963', '#867360', '#2f6f7c', '#7f8a96']
const autoRefreshMs = 15_000

function App() {
  const [snapshot, setSnapshot] = useState<FinanceSnapshot | null>(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(true)

  const load = useCallback(async (month?: string) => {
    setRefreshing(true)
    setError('')
    try {
      const data = await getDashboard(month)
      setSnapshot(data)
      return data
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(message)
      return null
    } finally {
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  useEffect(() => {
    function refreshWhenVisible() {
      if (document.visibilityState !== 'hidden') void load()
    }

    function refreshOnVisible() {
      if (document.visibilityState === 'visible') void load()
    }

    const interval = window.setInterval(refreshWhenVisible, autoRefreshMs)
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshOnVisible)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshOnVisible)
    }
  }, [load])

  if (error && !snapshot) return <StatusScreen title="无法读取财务系统" detail={error} />
  if (!snapshot) return <StatusScreen title="正在读取财务系统" detail="finance-api" />

  return (
    <BrowserRouter>
      <FinanceRouter snapshot={snapshot} refreshing={refreshing} error={error} onRefresh={() => load()} />
    </BrowserRouter>
  )
}

function FinanceRouter({
  snapshot,
  refreshing,
  error,
  onRefresh,
}: {
  snapshot: FinanceSnapshot
  refreshing: boolean
  error: string
  onRefresh: () => Promise<FinanceSnapshot | null>
}) {
  const location = useLocation()
  const path = location.pathname

  let content: ReactNode
  if (path === '/entries') content = <EntriesPage snapshot={snapshot} onRefresh={onRefresh} />
  else if (path === '/settings') content = <SettingsPage key={snapshot.meta.generatedAt} snapshot={snapshot} onRefresh={onRefresh} />
  else content = <DashboardPage snapshot={snapshot} refreshing={refreshing} onRefresh={onRefresh} />

  return (
    <AppShell snapshot={snapshot}>
      {error ? <NoticeBanner tone="danger">{error}</NoticeBanner> : null}
      {content}
    </AppShell>
  )
}

function AppShell({ snapshot, children }: { snapshot: FinanceSnapshot; children: ReactNode }) {
  const isMobile = useMediaQuery('(max-width: 960px)')
  const navigation = [
    { to: '/', label: '看板', icon: <LayoutDashboard size={18} /> },
    { to: '/entries', label: '记账', icon: <ReceiptText size={18} /> },
    { to: '/settings', label: '设置', icon: <SlidersHorizontal size={18} /> },
  ]

  return (
    <div className="shell">
      <aside className="shell-nav">
        <div className="brand-mark">
          <div className="brand-icon">
            <Wallet size={20} />
          </div>
          <div className="brand-copy">
            <strong>Finance</strong>
            <span>{snapshot.meta.entryCount} 笔流水</span>
          </div>
        </div>

        <nav className="primary-nav" aria-label="主导航">
          {navigation.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="nav-footer">
          <span>当前月份</span>
          <strong>{monthLabel(snapshot.meta.selectedMonth)}</strong>
        </div>
      </aside>

      <div className="shell-main">
        <div className="shell-content">{children}</div>
      </div>

      {isMobile ? (
        <nav className="mobile-nav" aria-label="底部导航">
          {navigation.map((item) => (
            <NavLink key={`mobile-${item.to}`} to={item.to} end={item.to === '/'} className={({ isActive }) => `mobile-nav-link ${isActive ? 'active' : ''}`}>
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      ) : null}
    </div>
  )
}

function DashboardPage({
  snapshot,
  refreshing,
  onRefresh,
}: {
  snapshot: FinanceSnapshot
  refreshing: boolean
  onRefresh: () => Promise<FinanceSnapshot | null>
}) {
  const [draftFilters, setDraftFilters] = useState<Filters>(() => createDefaultFilters(snapshot))
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false)
  const options = useMemo(() => createFilterOptions(snapshot), [snapshot])
  const filters = useMemo(() => normalizeFilters(draftFilters, snapshot), [draftFilters, snapshot])
  const activeMonth = filters.month === allValue ? snapshot.meta.selectedMonth : filters.month
  const filteredEntries = useMemo(() => applyFilters(snapshot.entries, filters), [snapshot.entries, filters])
  const monthEntries = filteredEntries.filter((entry) => entry.month === activeMonth)
  const categoryRows = withBudgets(
    categoryExpense(
      filteredEntries,
      options.categories.length ? options.categories : snapshot.config.budgets.map((item) => item.category),
    ),
    snapshot,
  )
  const trendRows = threeMonthTrend(
    applyFilters(snapshot.entries, {
      ...filters,
      month: allValue,
    }),
    activeMonth,
  )
  const recentRows = filteredEntries.slice(0, 15)
  const latest = latestEntry(filteredEntries) ?? snapshot.summary.latestEntry
  const installmentRows = filterInstallments(snapshot.installments, filters)

  return (
    <div className="page dashboard-page">
      <header className="page-header">
        <div>
          <h1>财务看板</h1>
          <p>{monthLabel(activeMonth)} · 更新于 {formatGeneratedAt(snapshot.meta.generatedAt)}</p>
        </div>
        <div className="page-actions">
          <button className="ghost-button mobile-only" type="button" onClick={() => setMobileFiltersOpen((current) => !current)}>
            <Filter size={16} />
            筛选
          </button>
          <button className="ghost-button" type="button" disabled={refreshing} onClick={() => void onRefresh()}>
            <RefreshCw size={16} />
            刷新数据
          </button>
        </div>
      </header>

      <div className="dashboard-layout">
        <aside className={`dashboard-filter-rail ${mobileFiltersOpen ? 'open' : ''}`} aria-label="筛选">
          <div className="rail-head">
            <div className="rail-mark">
              <Filter size={17} />
            </div>
            <div>
              <strong>筛选</strong>
              <span>{filteredEntries.length} 笔命中流水</span>
            </div>
          </div>
          <FilterPanel filters={filters} setFilters={setDraftFilters} options={options} snapshot={snapshot} />
        </aside>

        <div className="dashboard-content">
          <section className="metric-grid" aria-label="总览卡片">
            <MetricCard icon={<Wallet size={18} />} label="资产" value={currency(snapshot.summary.assetTotal)} tone="positive" />
            <MetricCard icon={<HandCoins size={18} />} label="应收" value={currency(snapshot.summary.receivableTotal)} tone="accent" />
            <MetricCard
              icon={<CreditCard size={18} />}
              label="总负债"
              value={currency(snapshot.summary.platformDebtTotal + snapshot.summary.personalDebtTotal)}
              tone="warning"
            />
            <MetricCard
              icon={<TrendingUp size={18} />}
              label="净资产"
              value={currency(snapshot.summary.netAsset)}
              tone={snapshot.summary.netAsset >= 0 ? 'positive' : 'danger'}
            />
            <MetricCard icon={<CalendarDays size={18} />} label="本月应还" value={currency(snapshot.summary.currentMonthDue)} tone="warning" />
            <MetricCard icon={<AlertTriangle size={18} />} label="异常" value={String(snapshot.anomalies.length)} tone={snapshot.anomalies.length ? 'danger' : 'muted'} />
          </section>

          <SectionBlock title="本月概览">
            <div className="content-grid">
              <Panel title="本月概览" icon={<TrendingUp size={17} />} className="span-8">
                <MonthlyOverview entries={monthEntries} />
              </Panel>
              <Panel title="最近一笔" icon={<ReceiptText size={17} />} className="span-4">
                <LatestEntryCard entry={latest} />
              </Panel>
              <Panel title="分类预算" icon={<Filter size={17} />} className="span-5">
                <BudgetList rows={categoryRows} />
              </Panel>
              <Panel title="本月最近 15 笔" icon={<ReceiptText size={17} />} className="span-7">
                <EntryTable rows={recentRows} />
              </Panel>
            </div>
          </SectionBlock>

          <SectionBlock title="负债与应收">
            <div className="content-grid">
              <Panel title="平台负债" icon={<CreditCard size={17} />} className="span-4">
                <BalanceList rows={snapshot.summary.platformDebtBalances} empty="暂无平台负债" />
              </Panel>
              <Panel title="个人负债" icon={<HandCoins size={17} />} className="span-4">
                <ContactList rows={snapshot.summary.personalDebtBalances} empty="暂无个人负债" />
              </Panel>
              <Panel title="应收明细" icon={<HandCoins size={17} />} className="span-4">
                <ContactList rows={snapshot.summary.receivables} empty="暂无应收" />
              </Panel>
              <Panel title="分期计划" icon={<CalendarDays size={17} />} className="span-12">
                <InstallmentList rows={installmentRows} />
              </Panel>
            </div>
          </SectionBlock>

          <SectionBlock title="趋势与异常">
            <div className="content-grid">
              <Panel title="本月日消费趋势" icon={<TrendingDown size={17} />} className="span-7 chart-panel">
                <ChartEmptyGuard data={dailyExpense(filteredEntries, activeMonth)} valueKey="amount">
                  <ResponsiveContainer width="100%" height={248}>
                    <AreaChart data={dailyExpense(filteredEntries, activeMonth)} margin={{ left: -20, right: 8, top: 12, bottom: 0 }}>
                      <CartesianGrid stroke="rgba(122, 135, 148, 0.22)" strokeDasharray="3 3" />
                      <XAxis dataKey="date" tickFormatter={shortDate} tickLine={false} axisLine={false} minTickGap={20} />
                      <YAxis tickFormatter={compactCurrency} tickLine={false} axisLine={false} width={48} />
                      <Tooltip formatter={(value) => currency(Number(value))} />
                      <Area type="monotone" dataKey="amount" stroke="#2d7a5e" fill="rgba(45, 122, 94, 0.16)" strokeWidth={2.5} />
                    </AreaChart>
                  </ResponsiveContainer>
                </ChartEmptyGuard>
              </Panel>

              <Panel title="近 3 个月趋势" icon={<TrendingUp size={17} />} className="span-5 chart-panel">
                <ResponsiveContainer width="100%" height={248}>
                  <BarChart data={trendRows} margin={{ left: -18, right: 8, top: 12, bottom: 0 }}>
                    <CartesianGrid stroke="rgba(122, 135, 148, 0.22)" strokeDasharray="3 3" />
                    <XAxis dataKey="month" tickLine={false} axisLine={false} />
                    <YAxis tickFormatter={compactCurrency} tickLine={false} axisLine={false} width={48} />
                    <Tooltip formatter={(value) => currency(Number(value))} />
                    <Legend />
                    <Bar dataKey="income" name="收入" fill="#2d7a5e" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="expense" name="支出" fill="#a65963" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="repayment" name="还款" fill="#b57a42" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </Panel>

              <Panel title="分类消费饼图" icon={<PieChartIcon size={17} />} className="span-5 chart-panel">
                <ChartEmptyGuard data={categoryRows} valueKey="amount">
                  <ResponsiveContainer width="100%" height={248}>
                    <PieChart>
                      <Pie data={categoryRows.filter((item) => item.amount > 0)} dataKey="amount" nameKey="category" innerRadius={58} outerRadius={92} paddingAngle={2}>
                        {categoryRows.map((_, index) => (
                          <Cell key={index} fill={chartColors[index % chartColors.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => currency(Number(value))} />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </ChartEmptyGuard>
              </Panel>

              <Panel title="异常数据" icon={<AlertTriangle size={17} />} className="span-7">
                <AnomalyList snapshot={snapshot} />
              </Panel>
            </div>
          </SectionBlock>
        </div>
      </div>
    </div>
  )
}

function EntriesPage({
  snapshot,
  onRefresh,
}: {
  snapshot: FinanceSnapshot
  onRefresh: () => Promise<FinanceSnapshot | null>
}) {
  const [form, setForm] = useState(() => createDefaultEntryPayload(snapshot))
  const [editingEntry, setEditingEntry] = useState<FinanceEntry | null>(null)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedbackNotice, setFeedbackNotice] = useState<InlineNotice>(null)

  const recentRows = useMemo(() => snapshot.entries.slice(0, 12), [snapshot.entries])

  function resetComposer() {
    setEditingEntry(null)
    setAdvancedOpen(false)
    setForm(createDefaultEntryPayload(snapshot))
  }

  function fillForEdit(entry: FinanceEntry) {
    setEditingEntry(entry)
    setForm(entryPayloadFromEntry(entry))
    setAdvancedOpen(hasAdvancedEntryData(entry))
    setFeedbackNotice(null)
  }

  function reuseEntry(entry: FinanceEntry) {
    setEditingEntry(null)
    setForm(entryPayloadFromEntry(entry, false))
    setAdvancedOpen(hasAdvancedEntryData(entry))
    setFeedbackNotice({
      tone: 'neutral',
      text: `已将 ${entry.date} 的 ${entry.category} 回填到表单，可以直接调整后再写入。`,
    })
  }

  async function handleSubmit() {
    setBusy(true)
    setFeedbackNotice(null)
    try {
      if (editingEntry) {
        await updateEntry(editingEntry.id, form)
        setFeedbackNotice({ tone: 'success', text: '流水已修改。' })
      } else {
        const result = await createEntry(form)
        setFeedbackNotice({ tone: 'success', text: result.message || '流水已写入。' })
      }
      resetComposer()
      await onRefresh()
    } catch (error) {
      setFeedbackNotice({ tone: 'danger', text: error instanceof Error ? error.message : String(error) })
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(entry: FinanceEntry) {
    if (!window.confirm(`确认删除 ${entry.date} 的 ${entry.category} 吗？`)) return
    setBusy(true)
    setFeedbackNotice(null)
    try {
      await deleteEntry(entry.id)
      if (editingEntry?.id === entry.id) resetComposer()
      setFeedbackNotice({ tone: 'success', text: '流水已删除。' })
      await onRefresh()
    } catch (error) {
      setFeedbackNotice({ tone: 'danger', text: error instanceof Error ? error.message : String(error) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>快速记一笔</h1>
        </div>
      </header>

      {editingEntry ? (
        <div className="editing-banner">
          <div>
            <strong>正在修改</strong>
            <span>
              {editingEntry.date} · {editingEntry.category} · {currency(editingEntry.amount)}
            </span>
          </div>
          <button className="tool-button" type="button" onClick={resetComposer}>
            退出编辑
          </button>
        </div>
      ) : null}

      <div className="entries-layout">
        <EntryComposer
          snapshot={snapshot}
          form={form}
          setForm={setForm}
          editingEntry={editingEntry}
          advancedOpen={advancedOpen}
          busy={busy}
          feedbackNotice={feedbackNotice}
          onToggleAdvanced={() => setAdvancedOpen((current) => !current)}
          onSubmit={handleSubmit}
          onReset={resetComposer}
        />
        <RecentEntriesPanel rows={recentRows} editingId={editingEntry?.id || ''} busy={busy} onEdit={fillForEdit} onReuse={reuseEntry} onDelete={handleDelete} />
      </div>
    </div>
  )
}

function SettingsPage({
  snapshot,
  onRefresh,
}: {
  snapshot: FinanceSnapshot
  onRefresh: () => Promise<FinanceSnapshot | null>
}) {
  const [activeTab, setActiveTab] = useState<'budgets' | 'accounts' | 'installments'>('budgets')
  const [budgetRows, setBudgetRows] = useState(snapshot.config.budgets)
  const [configDraft, setConfigDraft] = useState(snapshot.config)
  const [installmentRows, setInstallmentRows] = useState(snapshot.installments)
  const [budgetDirty, setBudgetDirty] = useState(false)
  const [configDirty, setConfigDirty] = useState(false)
  const [installmentDirty, setInstallmentDirty] = useState(false)
  const [budgetBusy, setBudgetBusy] = useState(false)
  const [configBusy, setConfigBusy] = useState(false)
  const [installmentBusy, setInstallmentBusy] = useState(false)
  const [budgetFeedback, setBudgetFeedback] = useState<InlineNotice>(null)
  const [configFeedback, setConfigFeedback] = useState<InlineNotice>(null)
  const [installmentFeedback, setInstallmentFeedback] = useState<InlineNotice>(null)

  const tabs = [
    { id: 'budgets' as const, label: '预算', dirty: budgetDirty },
    { id: 'accounts' as const, label: '账户', dirty: configDirty },
    { id: 'installments' as const, label: '分期', dirty: installmentDirty },
  ]

  async function handleBudgetSave() {
    setBudgetBusy(true)
    setBudgetFeedback(null)
    try {
      await saveBudgets(budgetRows)
      setBudgetDirty(false)
      setBudgetFeedback({ tone: 'success', text: '预算已保存。' })
      await onRefresh()
    } catch (error) {
      setBudgetFeedback({ tone: 'danger', text: error instanceof Error ? error.message : String(error) })
    } finally {
      setBudgetBusy(false)
    }
  }

  async function handleConfigSave() {
    setConfigBusy(true)
    setConfigFeedback(null)
    try {
      await saveConfig({ ...snapshot, config: configDraft })
      setConfigDirty(false)
      setConfigFeedback({ tone: 'success', text: '账户配置已保存。' })
      await onRefresh()
    } catch (error) {
      setConfigFeedback({ tone: 'danger', text: error instanceof Error ? error.message : String(error) })
    } finally {
      setConfigBusy(false)
    }
  }

  async function handleInstallmentSave() {
    setInstallmentBusy(true)
    setInstallmentFeedback(null)
    try {
      await saveInstallments(installmentRows)
      setInstallmentDirty(false)
      setInstallmentFeedback({ tone: 'success', text: '分期计划已保存。' })
      await onRefresh()
    } catch (error) {
      setInstallmentFeedback({ tone: 'danger', text: error instanceof Error ? error.message : String(error) })
    } finally {
      setInstallmentBusy(false)
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>系统设置</h1>
        </div>
      </header>

      <div className="settings-tabs" role="tablist" aria-label="设置分区">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={activeTab === tab.id}
            className={`tab-button ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span>{tab.label}</span>
            {tab.dirty ? <i /> : null}
          </button>
        ))}
      </div>

      <div className="settings-body">
        {activeTab === 'budgets' ? (
          <BudgetSettingsPanel rows={budgetRows} setRows={updateBudgetRows} dirty={budgetDirty} busy={budgetBusy} feedback={budgetFeedback} onSave={handleBudgetSave} />
        ) : null}
        {activeTab === 'accounts' ? (
          <AccountSettingsPanel config={configDraft} setConfig={updateConfigDraft} dirty={configDirty} busy={configBusy} feedback={configFeedback} onSave={handleConfigSave} />
        ) : null}
        {activeTab === 'installments' ? (
          <InstallmentSettingsPanel
            rows={installmentRows}
            setRows={updateInstallmentRows}
            dirty={installmentDirty}
            busy={installmentBusy}
            feedback={installmentFeedback}
            onAdd={() => updateInstallmentRows((current) => [...current, createInstallmentDraft(snapshot)])}
            onSave={handleInstallmentSave}
          />
        ) : null}
      </div>
    </div>
  )

  function updateBudgetRows(next: SetStateAction<FinanceSnapshot['config']['budgets']>) {
    setBudgetDirty(true)
    setBudgetRows(next)
  }

  function updateConfigDraft(next: SetStateAction<FinanceSnapshot['config']>) {
    setConfigDirty(true)
    setConfigDraft(next)
  }

  function updateInstallmentRows(next: SetStateAction<InstallmentPlan[]>) {
    setInstallmentDirty(true)
    setInstallmentRows(next)
  }
}

function FilterPanel({
  filters,
  setFilters,
  options,
  snapshot,
}: {
  filters: Filters
  setFilters: (filters: Filters) => void
  options: ReturnType<typeof createFilterOptions>
  snapshot: FinanceSnapshot
}) {
  const update = (key: keyof Filters, value: string) => setFilters({ ...filters, [key]: value })

  return (
    <div className="filter-panel">
      <SelectControl label="月份" value={filters.month} values={options.months} onChange={(value) => update('month', value)} includeAll={false} />
      <SelectControl label="类型" value={filters.type} values={options.types} onChange={(value) => update('type', value)} />
      <SelectControl label="分类" value={filters.category} values={options.categories} onChange={(value) => update('category', value)} />
      <SelectControl label="资产账户" value={filters.assetAccount} values={options.assetAccounts} onChange={(value) => update('assetAccount', value)} />
      <SelectControl label="负债账户" value={filters.debtAccount} values={options.debtAccounts} onChange={(value) => update('debtAccount', value)} />
      <SelectControl label="往来对象" value={filters.contact} values={options.contacts} onChange={(value) => update('contact', value)} />
      <button className="ghost-button" type="button" onClick={() => setFilters(createDefaultFilters(snapshot))}>
        重置筛选
      </button>
    </div>
  )
}

function SelectControl({
  label,
  value,
  values,
  onChange,
  includeAll = true,
}: {
  label: string
  value: string
  values: string[]
  onChange: (value: string) => void
  includeAll?: boolean
}) {
  const normalized = values.length ? values : [value].filter(Boolean)
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {includeAll ? <option value={allValue}>{allValue}</option> : null}
        {normalized.map((item) => (
          <option value={item} key={item}>
            {item}
          </option>
        ))}
      </select>
    </label>
  )
}

function SectionBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="section-block">
      <div className="section-head">
        <div>
          <h2>{title}</h2>
        </div>
      </div>
      {children}
    </section>
  )
}

function Panel({
  title,
  icon,
  children,
  className = '',
}: {
  title: string
  icon: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`surface panel ${className}`}>
      <div className="panel-head">
        <div className="panel-title">
          {icon}
          <h3>{title}</h3>
        </div>
      </div>
      {children}
    </section>
  )
}

function MetricCard({
  icon,
  label,
  value,
  tone,
}: {
  icon: ReactNode
  label: string
  value: string
  tone: 'positive' | 'warning' | 'danger' | 'accent' | 'muted'
}) {
  return (
    <article className={`metric-card ${tone}`}>
      <div className="metric-icon">{icon}</div>
      <div>
        <div className="metric-label">{label}</div>
        <div className="metric-value">{value}</div>
      </div>
    </article>
  )
}

function LatestEntryCard({ entry }: { entry: FinanceEntry | null }) {
  if (!entry) return <EmptyState text="暂无流水" />
  const account = entry.assetAccount || entry.debtAccount || entry.contact || '-'
  return (
    <div className="latest-entry-card">
      <div className="latest-entry-main">
        <span className={`type-chip type-${entry.type}`}>{entry.type}</span>
        <strong>{currency(entry.amount)}</strong>
      </div>
      <div className="latest-entry-lines">
        <span>{entry.date}</span>
        <span>
          {entry.category} · {account}
        </span>
      </div>
      <p>{displayNote(entry.note) || '无备注'}</p>
    </div>
  )
}

function MonthlyOverview({ entries }: { entries: FinanceEntry[] }) {
  const income = sumByType(entries, '收入')
  const expense = sumByType(entries, '支出')
  const repayment = sumByType(entries, '还款')
  const lend = sumByType(entries, '借出')
  const collect = sumByType(entries, '收回')
  const balance = income - expense

  return (
    <div className="mini-metrics">
      <MiniMetric label="收入" value={currency(income)} tone="positive" />
      <MiniMetric label="支出" value={currency(expense)} tone="danger" />
      <MiniMetric label="还款" value={currency(repayment)} tone="warning" />
      <MiniMetric label="借出" value={currency(lend)} tone="warning" />
      <MiniMetric label="收回" value={currency(collect)} tone="positive" />
      <MiniMetric label="收支差" value={currency(balance)} tone={balance >= 0 ? 'positive' : 'danger'} />
    </div>
  )
}

function MiniMetric({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="mini-metric">
      <span>{label}</span>
      <strong className={tone}>{value}</strong>
    </div>
  )
}

function BalanceList({ rows, empty }: { rows: Array<{ name: string; amount: number }>; empty: string }) {
  const visible = rows.filter((row) => Math.abs(row.amount) > 0.005)
  if (!visible.length) return <EmptyState text={empty} />
  return (
    <div className="line-list">
      {visible.map((row) => (
        <div className="line-row" key={row.name}>
          <span>{row.name}</span>
          <strong>{currency(row.amount)}</strong>
        </div>
      ))}
    </div>
  )
}

function ContactList({ rows, empty }: { rows: Array<{ contact: string; amount: number }>; empty: string }) {
  const visible = rows.filter((row) => Math.abs(row.amount) > 0.005)
  if (!visible.length) return <EmptyState text={empty} />
  return (
    <div className="line-list">
      {visible.map((row) => (
        <div className="line-row" key={row.contact}>
          <span>{row.contact}</span>
          <strong>{currency(row.amount)}</strong>
        </div>
      ))}
    </div>
  )
}

function InstallmentList({ rows }: { rows: InstallmentPlan[] }) {
  if (!rows.length) return <EmptyState text="暂无分期计划" />
  return (
    <div className="installment-list">
      {rows.map((row) => (
        <article className="installment-row" key={row.id}>
          <div className="installment-top">
            <strong>{row.note || row.id}</strong>
            <span>{row.status}</span>
          </div>
          <p className="installment-meta">
            {row.debtAccount} · 剩余 {currency(row.remaining)} · {row.remainingTerms} 期
          </p>
          <div className="progress-track">
            <div style={{ width: `${Math.min(100, row.progress)}%` }} />
          </div>
          <div className="installment-bottom">
            <span>下次 {row.nextDueDate || '-'}</span>
            <span>本月 {currency(row.currentMonthDue)}</span>
          </div>
        </article>
      ))}
    </div>
  )
}

function BudgetList({ rows }: { rows: ReturnType<typeof withBudgets> }) {
  if (!rows.length) return <EmptyState text="暂无预算" />
  return (
    <div className="budget-list">
      {rows.map((row, index) => (
        <article className="budget-row" key={row.category}>
          <div className="budget-head">
            <span>
              <i style={{ background: chartColors[index % chartColors.length] }} />
              {row.category}
            </span>
            <strong>{currency(row.amount)}</strong>
          </div>
          <div className="budget-meta">
            <span>{row.budget > 0 ? `${Math.round(row.budgetRatio)}%` : '未设预算'}</span>
            <span>{row.budget > 0 ? currency(row.budget) : '-'}</span>
          </div>
          <div className="progress-track">
            <div className={row.budgetRatio > 100 ? 'over' : ''} style={{ width: `${Math.min(100, row.budgetRatio)}%` }} />
          </div>
        </article>
      ))}
    </div>
  )
}

function EntryTable({ rows }: { rows: FinanceEntry[] }) {
  if (!rows.length) return <EmptyState text="暂无流水" />
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>日期</th>
            <th>类型</th>
            <th>分类</th>
            <th>账户</th>
            <th>往来对象</th>
            <th className="amount-col">金额</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>{row.date}</td>
              <td>
                <span className={`type-chip type-${row.type}`}>{row.type}</span>
              </td>
              <td>{row.category}</td>
              <td>{row.assetAccount || row.debtAccount || '-'}</td>
              <td>{row.contact || '-'}</td>
              <td className="amount-col">{currency(row.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function AnomalyList({ snapshot }: { snapshot: FinanceSnapshot }) {
  if (!snapshot.anomalies.length) return <EmptyState text="未发现异常" />
  return (
    <div className="anomaly-list">
      {snapshot.anomalies.map((item, index) => (
        <article className={`anomaly-row ${item.level}`} key={`${item.type}-${index}`}>
          <AlertTriangle size={16} />
          <div>
            <strong>{item.message}</strong>
            <span>
              {item.file || '-'}
              {item.lineNo ? `:${item.lineNo}` : ''}
            </span>
          </div>
        </article>
      ))}
    </div>
  )
}

function ChartEmptyGuard<T extends Record<string, unknown>>({
  data,
  valueKey,
  children,
}: {
  data: T[]
  valueKey: keyof T
  children: ReactNode
}) {
  const hasValue = data.some((item) => Number(item[valueKey] || 0) > 0)
  if (!hasValue) return <EmptyState text="暂无图表数据" />
  return children
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-placeholder">{text}</div>
}

function StatusScreen({ title, detail }: { title: string; detail: string }) {
  return (
    <main className="status-screen">
      <Database size={28} />
      <h1>{title}</h1>
      <p>{detail}</p>
    </main>
  )
}

function NoticeBanner({ tone, children }: { tone: 'neutral' | 'success' | 'danger' | 'warning'; children: ReactNode }) {
  return <div className={`notice-banner ${tone}`}>{children}</div>
}

function useMediaQuery(query: string) {
  const getMatches = () => (typeof window === 'undefined' ? false : window.matchMedia(query).matches)
  const [matches, setMatches] = useState(getMatches)

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const media = window.matchMedia(query)
    const handler = () => setMatches(media.matches)
    handler()
    media.addEventListener?.('change', handler)
    return () => media.removeEventListener?.('change', handler)
  }, [query])

  return matches
}

function normalizeFilters(filters: Filters, snapshot: FinanceSnapshot): Filters {
  const options = createFilterOptions(snapshot)
  const availableMonths = new Set(options.months)
  return {
    month: availableMonths.has(filters.month) ? filters.month : snapshot.meta.selectedMonth,
    type: normalizeOption(filters.type, options.types),
    category: normalizeOption(filters.category, options.categories),
    assetAccount: normalizeOption(filters.assetAccount, options.assetAccounts),
    debtAccount: normalizeOption(filters.debtAccount, options.debtAccounts),
    contact: normalizeOption(filters.contact, options.contacts),
  }
}

function normalizeOption(value: string, values: string[]) {
  return value === allValue || values.includes(value) ? value : allValue
}

function filterInstallments(rows: InstallmentPlan[], filters: Filters) {
  return rows.filter((row) => {
    if (filters.category !== allValue && row.category !== filters.category) return false
    if (filters.debtAccount !== allValue && row.debtAccount !== filters.debtAccount) return false
    if (filters.assetAccount !== allValue && row.repayAccount !== filters.assetAccount) return false
    return true
  })
}

function formatGeneratedAt(value: string) {
  if (!value) return '-'
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value))
}

export default App
