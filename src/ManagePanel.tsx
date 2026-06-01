/* eslint-disable react-refresh/only-export-components */

import type { Dispatch, ReactNode, SetStateAction } from 'react'
import { ArrowRightLeft, Edit3, PlusCircle, Save, Send, Trash2 } from 'lucide-react'
import { currency, financeEntryTypes, uniqueSorted } from './finance'
import type { BudgetItem, EntryPayload, FinanceEntry, FinanceSnapshot, InstallmentPlan } from './types'

const fallbackCategories = ['餐饮', '交通', '购物', '娱乐', '居住', '医疗', '收入', '转账', '还款', '借入', '借出', '收回', '其他']

export type InlineNotice = {
  tone: 'neutral' | 'success' | 'danger' | 'warning'
  text: string
} | null

type EntryComposerProps = {
  snapshot: FinanceSnapshot
  form: EntryPayload
  setForm: Dispatch<SetStateAction<EntryPayload>>
  editingEntry: FinanceEntry | null
  advancedOpen: boolean
  busy: boolean
  feedbackNotice: InlineNotice
  onToggleAdvanced: () => void
  onSubmit: () => Promise<void>
  onReset: () => void
}

type RecentEntriesPanelProps = {
  rows: FinanceEntry[]
  editingId: string
  busy: boolean
  onEdit: (entry: FinanceEntry) => void
  onReuse: (entry: FinanceEntry) => void
  onDelete: (entry: FinanceEntry) => Promise<void>
}

type BudgetSettingsPanelProps = {
  rows: BudgetItem[]
  setRows: Dispatch<SetStateAction<BudgetItem[]>>
  dirty: boolean
  busy: boolean
  feedback: InlineNotice
  onSave: () => Promise<void>
}

type AccountSettingsPanelProps = {
  config: FinanceSnapshot['config']
  setConfig: Dispatch<SetStateAction<FinanceSnapshot['config']>>
  dirty: boolean
  busy: boolean
  feedback: InlineNotice
  onSave: () => Promise<void>
}

type InstallmentSettingsPanelProps = {
  rows: InstallmentPlan[]
  setRows: Dispatch<SetStateAction<InstallmentPlan[]>>
  dirty: boolean
  busy: boolean
  feedback: InlineNotice
  onAdd: () => void
  onSave: () => Promise<void>
}

export function createDefaultEntryPayload(snapshot: FinanceSnapshot): EntryPayload {
  return {
    日期: today(),
    类型: '支出',
    金额: 0,
    分类: snapshot.config.budgets[0]?.category || fallbackCategories[0],
    账户: snapshot.config.assetAccounts[0]?.name || '',
    负债账户: '',
    备注: '',
    应还日期: '',
    往来对象: '',
    items: [],
  }
}

export function entryPayloadFromEntry(entry: FinanceEntry, includeSourceId = true): EntryPayload {
  return {
    source_id: includeSourceId ? entry.sourceId : undefined,
    日期: entry.date,
    类型: entry.type,
    金额: entry.amount,
    分类: entry.category,
    账户: entry.assetAccount,
    负债账户: entry.debtAccount,
    备注: entry.note,
    应还日期: entry.dueDate,
    往来对象: entry.contact,
    items: entry.items || [],
  }
}

export function hasAdvancedEntryData(payload: FinanceEntry | EntryPayload) {
  if ('assetAccount' in payload) {
    return Boolean(payload.debtAccount || payload.dueDate || payload.contact || payload.note || payload.items?.length)
  }
  return Boolean(payload['负债账户'] || payload['应还日期'] || payload['往来对象'] || payload['备注'] || payload.items?.length)
}

export function EntryComposer({
  snapshot,
  form,
  setForm,
  editingEntry,
  advancedOpen,
  busy,
  feedbackNotice,
  onToggleAdvanced,
  onSubmit,
  onReset,
}: EntryComposerProps) {
  const categories = createCategoryOptions(snapshot)
  const assetAccounts = snapshot.config.assetAccounts.map((item) => item.name)
  const debtAccounts = uniqueSorted(snapshot.config.debtAccounts.map((item) => item.name), ['其他负债'])

  return (
    <section className="surface composer-surface">
      <div className="surface-header">
        <div>
          <h2>{editingEntry ? '修改流水' : '记账表单'}</h2>
        </div>
      </div>

      <div className="entry-grid">
        <SelectField label="类型" value={form.类型} values={financeEntryTypes} onChange={(value) => setForm((current) => ({ ...current, 类型: value }))} />
        <InputField
          label="金额"
          type="number"
          value={form.金额 ? String(form.金额) : ''}
          onChange={(value) => setForm((current) => ({ ...current, 金额: Number(value || 0) }))}
        />
        <SelectField label="分类" value={form.分类} values={categories} onChange={(value) => setForm((current) => ({ ...current, 分类: value }))} />
        <InputField label="日期" type="date" value={form.日期} onChange={(value) => setForm((current) => ({ ...current, 日期: value }))} />
        <SelectField label="资产账户" value={form.账户} values={assetAccounts} allowEmpty onChange={(value) => setForm((current) => ({ ...current, 账户: value }))} />
      </div>

      <div className="composer-toolbar">
        <button className="ghost-button" type="button" onClick={onToggleAdvanced} aria-expanded={advancedOpen}>
          {advancedOpen ? '收起高级信息' : '高级信息'}
        </button>
      </div>

      {advancedOpen ? (
        <div className="advanced-panel">
          <div className="entry-grid advanced-grid">
            <SelectField
              label="负债账户"
              value={form.负债账户}
              values={debtAccounts}
              allowEmpty
              onChange={(value) => setForm((current) => ({ ...current, 负债账户: value }))}
            />
            <InputField label="应还日期" type="date" value={form.应还日期} onChange={(value) => setForm((current) => ({ ...current, 应还日期: value }))} />
            <InputField label="往来对象" value={form.往来对象} onChange={(value) => setForm((current) => ({ ...current, 往来对象: value }))} />
            <TextAreaField label="备注" value={form.备注} onChange={(value) => setForm((current) => ({ ...current, 备注: value }))} />
          </div>
          <ItemEditor items={form.items || []} onChange={(items) => setForm((current) => ({ ...current, items }))} />
        </div>
      ) : null}

      <div className="composer-actions">
        <div className="composer-submit-actions">
          <button className="primary-button" type="button" disabled={busy} onClick={onSubmit}>
            {editingEntry ? <Save size={16} /> : <Send size={16} />}
            {editingEntry ? '保存修改' : '写入'}
          </button>
        </div>
        <button className="danger-button composer-reset-button" type="button" disabled={busy} onClick={onReset}>
          {editingEntry ? '退出编辑' : '清空'}
        </button>
      </div>

      {feedbackNotice ? <Notice tone={feedbackNotice.tone} text={feedbackNotice.text} /> : null}
    </section>
  )
}

export function RecentEntriesPanel({ rows, editingId, busy, onEdit, onReuse, onDelete }: RecentEntriesPanelProps) {
  return (
    <section className="surface side-list-surface">
      <div className="surface-header">
        <div>
          <h2>最近流水</h2>
          <p>从这里编辑、删除，或者回填到表单继续记下一笔。</p>
        </div>
      </div>

      <div className="recent-entry-list">
        {rows.length ? (
          rows.map((row) => {
            const target = row.assetAccount || row.debtAccount || row.contact || '-'
            return (
              <article className={`recent-entry-card ${editingId === row.id ? 'active' : ''}`} key={row.id}>
                <div className="recent-entry-top">
                  <div>
                    <strong>{row.category}</strong>
                    <span>{row.date}</span>
                  </div>
                  <b>{currency(row.amount)}</b>
                </div>
                <p>{target}</p>
                <div className="inline-actions">
                  <button className="tool-button" type="button" onClick={() => onReuse(row)} disabled={busy}>
                    <ArrowRightLeft size={15} />
                    回填
                  </button>
                  <button className="tool-button" type="button" onClick={() => onEdit(row)} disabled={busy}>
                    <Edit3 size={15} />
                    编辑
                  </button>
                  <button className="danger-button" type="button" onClick={() => void onDelete(row)} disabled={busy}>
                    <Trash2 size={15} />
                    删除
                  </button>
                </div>
              </article>
            )
          })
        ) : (
          <EmptyState text="暂无最近流水" />
        )}
      </div>
    </section>
  )
}

export function BudgetSettingsPanel({ rows, setRows, dirty, busy, feedback, onSave }: BudgetSettingsPanelProps) {
  return (
    <section className="surface settings-surface">
      <div className="surface-header">
        <div>
          <h2>分类预算</h2>
        </div>
        <StateBadge dirty={dirty} />
      </div>

      <div className="settings-list compact-settings-list">
        {rows.map((row, index) => (
          <InputField
            key={row.category}
            label={row.category}
            type="number"
            value={String(row.monthlyBudget)}
            onChange={(value) =>
              setRows((current) =>
                current.map((item, itemIndex) =>
                  itemIndex === index ? { ...item, monthlyBudget: Number(value || 0) } : item,
                ),
              )
            }
          />
        ))}
      </div>

      <div className="panel-footer">
        <button className="primary-button" type="button" disabled={busy || !dirty} onClick={onSave}>
          <Save size={16} />
          保存预算
        </button>
      </div>
      {feedback ? <Notice tone={feedback.tone} text={feedback.text} /> : null}
    </section>
  )
}

export function AccountSettingsPanel({ config, setConfig, dirty, busy, feedback, onSave }: AccountSettingsPanelProps) {
  return (
    <section className="surface settings-surface">
      <div className="surface-header">
        <div>
          <h2>账户与基线</h2>
        </div>
        <StateBadge dirty={dirty} />
      </div>

      <div className="settings-stack">
        <SettingsGroup title="资产账户">
          <div className="settings-list compact-settings-list">
            {config.assetAccounts.map((row, index) => (
              <InputField
                key={row.name}
                label={row.name}
                type="number"
                value={String(row.initialBalance)}
                onChange={(value) =>
                  setConfig((current) => ({
                    ...current,
                    assetAccounts: current.assetAccounts.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, initialBalance: Number(value || 0) } : item,
                    ),
                  }))
                }
              />
            ))}
          </div>
        </SettingsGroup>

        <SettingsGroup title="负债账户">
          <div className="settings-list compact-settings-list">
            {config.debtAccounts.map((row, index) => (
              <InputField
                key={row.name}
                label={row.name}
                type="number"
                value={String(row.initialDebt)}
                onChange={(value) =>
                  setConfig((current) => ({
                    ...current,
                    debtAccounts: current.debtAccounts.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, initialDebt: Number(value || 0) } : item,
                    ),
                  }))
                }
              />
            ))}
          </div>
        </SettingsGroup>

        <SettingsGroup title="往来基线">
          <div className="settings-grid two-column">
            <div className="settings-list compact-settings-list">
              {config.receivables.map((row, index) => (
                <InputField
                  key={row.contact}
                  label={`应收 · ${row.contact}`}
                  type="number"
                  value={String(row.initialAmount)}
                  onChange={(value) =>
                    setConfig((current) => ({
                      ...current,
                      receivables: current.receivables.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, initialAmount: Number(value || 0) } : item,
                      ),
                    }))
                  }
                />
              ))}
            </div>
            <div className="settings-list compact-settings-list">
              {config.personalDebts.map((row, index) => (
                <InputField
                  key={row.contact}
                  label={`个人负债 · ${row.contact}`}
                  type="number"
                  value={String(row.initialAmount)}
                  onChange={(value) =>
                    setConfig((current) => ({
                      ...current,
                      personalDebts: current.personalDebts.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, initialAmount: Number(value || 0) } : item,
                      ),
                    }))
                  }
                />
              ))}
            </div>
          </div>
        </SettingsGroup>

        <SettingsGroup title="收入目标">
          <div className="settings-list compact-settings-list">
            <InputField
              label="月收入目标"
              type="number"
              value={String(config.incomeTarget)}
              onChange={(value) => setConfig((current) => ({ ...current, incomeTarget: Number(value || 0) }))}
            />
          </div>
        </SettingsGroup>
      </div>

      <div className="panel-footer">
        <button className="primary-button" type="button" disabled={busy || !dirty} onClick={onSave}>
          <Save size={16} />
          保存账户配置
        </button>
      </div>
      {feedback ? <Notice tone={feedback.tone} text={feedback.text} /> : null}
    </section>
  )
}

export function InstallmentSettingsPanel({ rows, setRows, dirty, busy, feedback, onAdd, onSave }: InstallmentSettingsPanelProps) {
  return (
    <section className="surface settings-surface">
      <div className="surface-header">
        <div>
          <h2>分期计划</h2>
        </div>
        <StateBadge dirty={dirty} />
      </div>

      <div className="installment-editor-list">
        {rows.length ? (
          rows.map((row, index) => (
            <article className="installment-editor-card" key={row.id}>
              <div className="settings-grid installment-grid">
                <InputField label="计划 ID" value={row.id} onChange={(value) => updateInstallment(setRows, index, { id: value })} />
                <InputField label="负债账户" value={row.debtAccount} onChange={(value) => updateInstallment(setRows, index, { debtAccount: value })} />
                <InputField label="还款账户" value={row.repayAccount} onChange={(value) => updateInstallment(setRows, index, { repayAccount: value })} />
                <InputField label="总金额" type="number" value={String(row.total)} onChange={(value) => updateInstallment(setRows, index, { total: Number(value || 0) })} />
                <InputField label="期数" type="number" value={String(row.terms)} onChange={(value) => updateInstallment(setRows, index, { terms: Number(value || 0) })} />
                <InputField
                  label="首期日期"
                  type="date"
                  value={row.firstDueDate}
                  onChange={(value) => updateInstallment(setRows, index, { firstDueDate: value, nextDueDate: value })}
                />
                <InputField label="分类" value={row.category} onChange={(value) => updateInstallment(setRows, index, { category: value })} />
                <InputField label="备注" value={row.note} onChange={(value) => updateInstallment(setRows, index, { note: value })} />
              </div>
            </article>
          ))
        ) : (
          <EmptyState text="暂无分期计划" />
        )}
      </div>

      <div className="panel-footer between">
        <button className="ghost-button" type="button" onClick={onAdd}>
          <PlusCircle size={16} />
          新增分期
        </button>
        <button className="primary-button" type="button" disabled={busy || !dirty} onClick={onSave}>
          <Save size={16} />
          保存分期
        </button>
      </div>
      {feedback ? <Notice tone={feedback.tone} text={feedback.text} /> : null}
    </section>
  )
}

function createCategoryOptions(snapshot: FinanceSnapshot) {
  return uniqueSorted([
    ...fallbackCategories,
    ...snapshot.config.budgets.map((item) => item.category),
    ...snapshot.entries.map((item) => item.category),
  ], ['其他'])
}

function updateInstallment(
  setRows: Dispatch<SetStateAction<InstallmentPlan[]>>,
  index: number,
  patch: Partial<InstallmentPlan>,
) {
  setRows((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)))
}

function InputField({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type={type} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function TextAreaField({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <label className="field field-span-2">
      <span>{label}</span>
      <textarea value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}

function SelectField({
  label,
  value,
  values,
  onChange,
  allowEmpty = false,
}: {
  label: string
  value: string
  values: string[]
  onChange: (value: string) => void
  allowEmpty?: boolean
}) {
  const options = [...new Set(values.filter(Boolean))]
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {allowEmpty ? (
          <option value="">
            -
          </option>
        ) : null}
        {options.map((item) => (
          <option value={item} key={item}>
            {item}
          </option>
        ))}
      </select>
    </label>
  )
}

function ItemEditor({
  items,
  onChange,
}: {
  items: Array<{ name: string; amount: number }>
  onChange: (items: Array<{ name: string; amount: number }>) => void
}) {
  const normalized = items.length ? items : [{ name: '', amount: 0 }]

  return (
    <div className="items-editor">
      <div className="items-editor-head">
        <strong>明细项</strong>
        <button className="tool-button" type="button" onClick={() => onChange([...normalized, { name: '', amount: 0 }])}>
          <PlusCircle size={15} />
          新增明细
        </button>
      </div>
      <div className="items-list">
        {normalized.map((item, index) => (
          <div className="item-row" key={`${item.name}-${index}`}>
            <InputField
              label={`名称 ${index + 1}`}
              value={item.name}
              onChange={(value) =>
                onChange(normalized.map((row, rowIndex) => (rowIndex === index ? { ...row, name: value } : row)))
              }
            />
            <InputField
              label={`金额 ${index + 1}`}
              type="number"
              value={item.amount ? String(item.amount) : ''}
              onChange={(value) =>
                onChange(normalized.map((row, rowIndex) => (rowIndex === index ? { ...row, amount: Number(value || 0) } : row)))
              }
            />
            <button
              className="danger-button icon-only-button"
              type="button"
              onClick={() => onChange(normalized.filter((_, rowIndex) => rowIndex !== index))}
              aria-label={`删除明细 ${index + 1}`}
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

function StateBadge({ dirty }: { dirty: boolean }) {
  return <span className={`state-badge ${dirty ? 'dirty' : 'saved'}`}>{dirty ? '未保存' : '已同步'}</span>
}

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      <div className="settings-group-head">
        <h3>{title}</h3>
      </div>
      {children}
    </section>
  )
}

function Notice({ tone, text }: { tone: NonNullable<InlineNotice>['tone']; text: string }) {
  return <div className={`notice notice-${tone}`}>{text}</div>
}

function EmptyState({ text }: { text: string }) {
  return <div className="empty-placeholder">{text}</div>
}

function today() {
  return new Date().toISOString().slice(0, 10)
}

export function createInstallmentDraft(snapshot: FinanceSnapshot): InstallmentPlan {
  const currentDate = today()
  return {
    id: `FP-${currentDate.replaceAll('-', '')}-${Math.round(Math.random() * 1000)}`,
    startDate: currentDate,
    debtAccount: snapshot.config.debtAccounts[0]?.name || '',
    total: 0,
    terms: 1,
    perTerm: 0,
    scheduleText: '',
    firstDueDate: currentDate,
    repaymentDay: Number(currentDate.slice(-2)),
    category: '其他',
    repayAccount: snapshot.config.assetAccounts[0]?.name || '',
    note: '',
    status: '进行中',
    paid: 0,
    remaining: 0,
    remainingTerms: 1,
    currentMonthDue: 0,
    nextDueDate: currentDate,
    progress: 0,
  }
}
