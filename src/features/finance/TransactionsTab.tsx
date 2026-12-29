import { t, t as tr, tx } from '../../i18n'
import { useEffect, useState } from 'react'
import { formatDate, parseDateKey, weekdayName } from '../../lib/dates'
import { JARS, type TransactionDto, type TransactionType } from './api'
import { formatAmountTyping, formatMoney, parseAmount } from '../../lib/money'
import { usePreferences } from '../account/queries'
import { MonthSwitcher } from './components'
import { monthRange, useCards, useCategories, useSummary, useTransactions } from './queries'
import { TransactionDialog, type TransactionDialogMode } from './TransactionDialog'
import { Select } from '../../components/Select'

export const PAGE_SIZE = 30

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/** FR-FI-001..006, 008: monthly transaction history with summary, filters and search. */
export function TransactionsTab({ month, jarMode, onMonthChange }: { month: string; jarMode: boolean; onMonthChange: (m: string) => void }) {
  const prefs = usePreferences().data
  const currency = prefs?.currency ?? 'VND'
  const { from, to } = monthRange(month)

  const [type, setType] = useState<TransactionType | ''>('')
  const [categoryId, setCategoryId] = useState('')
  const [search, setSearch] = useState('')
  const [minRaw, setMinRaw] = useState('')
  const [maxRaw, setMaxRaw] = useState('')
  const [page, setPage] = useState(1)
  const [dialog, setDialog] = useState<TransactionDialogMode | null>(null)

  const q = useDebounced(search, 300)
  const min = parseAmount(useDebounced(minRaw, 400), currency) ?? undefined
  const max = parseAmount(useDebounced(maxRaw, 400), currency) ?? undefined

  // Reset paging whenever the filter set changes.
  const filterKey = `${month}|${type}|${categoryId}|${q}|${min}|${max}`
  const [lastKey, setLastKey] = useState(filterKey)
  if (filterKey !== lastKey) {
    setLastKey(filterKey)
    setPage(1)
  }

  const { data: categories = [] } = useCategories(true)
  useCards() // loaded before the dialog opens, so it can preselect the last used card
  const summary = useSummary(from, to)
  const list = useTransactions({
    from, to, type: type || undefined, categoryId: categoryId || undefined, q: q || undefined,
    minAmount: min, maxAmount: max, page, pageSize: PAGE_SIZE,
  })

  const items = list.data?.items ?? []
  const filtered = !!(type || categoryId || q || min || max)
  const s = summary.data

  return (
    <div className="stack-lg">
      <div className="row-between wrap">
        <MonthSwitcher value={month} onChange={onMonthChange} />
        <div className="row">
          <button className="btn-ghost income-btn" onClick={() => setDialog({ kind: 'create', type: 'Income' })}>
            {t('+ Khoản thu')}
          </button>
          <button className="btn-primary" onClick={() => setDialog({ kind: 'create', type: 'Expense' })}>
            {t('+ Khoản chi')}
          </button>
        </div>
      </div>

      {/* Summary (BR-FI-004: income and expense separate) */}
      <div className="stat-grid">
        <Stat label={t('Tổng thu')} value={s ? formatMoney(s.income, s.currencyCode) : '…'} tone="income" />
        <Stat label={t('Tổng chi')} value={s ? formatMoney(s.expense, s.currencyCode) : '…'} tone="expense" />
        <Stat label={t('Chênh lệch')} value={s ? formatMoney(s.net, s.currencyCode, { signed: true }) : '…'} tone={s && s.net < 0 ? 'expense' : 'income'} />
        <Stat label={t('Tỷ lệ tiết kiệm')} value={s ? (s.savingsRate == null ? '—' : `${s.savingsRate.toLocaleString('en-US')}%`) : '…'} />
      </div>

      {/* FR-FI-006 / FR-FI-008 */}
      <div className="row filters">
        <input type="search" className="input grow" placeholder={t('Tìm mô tả, ghi chú, danh mục…')} value={search}
          onChange={(e) => setSearch(e.target.value)} aria-label={t('Tìm giao dịch')} />
        <Select className="input" value={type} onChange={(e) => { setType(e.target.value as TransactionType | ''); setCategoryId('') }} aria-label={t('Loại')}>
          <option value="">{t('Thu & chi')}</option>
          <option value="Income">{t('Chỉ khoản thu')}</option>
          <option value="Expense">{t('Chỉ khoản chi')}</option>
        </Select>
        <Select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label={t('Danh mục')}>
          <option value="">{t('Tất cả danh mục')}</option>
          {categories.filter((c) => !type || c.type === type).map((c) => (
            <option key={c.id} value={c.id}>{tx(c.name)}{c.isArchived ? ` (${t('đã lưu trữ')})` : ''}</option>
          ))}
        </Select>
        <input className="input amount-filter" inputMode="decimal" placeholder={t('Từ số tiền')} value={minRaw}
          onChange={(e) => setMinRaw(formatAmountTyping(e.target.value, currency))} aria-label={t('Số tiền tối thiểu')} />
        <input className="input amount-filter" inputMode="decimal" placeholder={t('Đến số tiền')} value={maxRaw}
          onChange={(e) => setMaxRaw(formatAmountTyping(e.target.value, currency))} aria-label={t('Số tiền tối đa')} />
        {filtered && (
          <button className="btn-link" onClick={() => { setType(''); setCategoryId(''); setSearch(''); setMinRaw(''); setMaxRaw('') }}>
            {t('Xóa bộ lọc')}
          </button>
        )}
      </div>

      <section className="card list-card">
        {list.isPending && <p className="muted pad">{t('Đang tải…')}</p>}
        {list.isError && <p className="form-error pad">{t('Không tải được giao dịch.')}</p>}
        {list.data && items.length === 0 && (
          <div className="empty pad">
            <p className="muted">{filtered ? t('Không có giao dịch phù hợp bộ lọc.') : t('Chưa có giao dịch nào trong tháng này.')}</p>
            {!filtered && (
              <button className="btn-primary" onClick={() => setDialog({ kind: 'create', type: 'Expense' })}>
                {t('Ghi khoản chi đầu tiên')}
              </button>
            )}
          </div>
        )}
        <TransactionGroups items={items} jarMode={jarMode} onOpen={(x) => setDialog({ kind: 'edit', tx: x })} />
      </section>

      <Pager page={page} total={list.data?.totalCount ?? 0} onChange={setPage} />

      <TransactionDialog mode={dialog} currency={currency} jarMode={jarMode} onClose={() => setDialog(null)} />
    </div>
  )
}

export function Stat({ label, value, tone, hint }: { label: string; value: string; tone?: 'income' | 'expense'; hint?: string }) {
  return (
    <div className="card stat">
      <span className="muted">{label}</span>
      <strong className={tone ? `amount-${tone}` : undefined}>{value}</strong>
      {hint && <small className="muted">{hint}</small>}
    </div>
  )
}

/** Transactions grouped by day; a row opens its transaction. */
export function TransactionGroups({ items, jarMode, onOpen }: { items: TransactionDto[]; jarMode: boolean; onOpen: (x: TransactionDto) => void }) {
  const dateFormat = usePreferences().data?.dateFormat
  return (
    <>
      {groupByDate(items).map(([date, txs]) => {
        const d = parseDateKey(date)!
        const dayNet = txs.reduce((sum, t) => sum + (t.type === 'Income' ? t.amount : t.type === 'Expense' ? -t.amount : 0), 0)
        return (
          <div key={date} className="tx-group">
            <div className="tx-date">
              <span>{weekdayName(d, 'long')}, {formatDate(d, dateFormat)}</span>
              <span className={dayNet >= 0 ? 'amount-income' : 'amount-expense'}>
                {formatMoney(dayNet, txs[0].currencyCode, { signed: true })}
              </span>
            </div>
            <ul className="tx-list">
              {txs.map((t) => (
                <li key={t.id}>
                  <button className="tx-row" onClick={() => onOpen(t)}>
                    <span className="cat-badge" style={{ background: t.categoryColor }} aria-hidden>
                      {tx(t.categoryName).charAt(0)}
                    </span>
                    <span className="tx-main">
                      <strong>{t.type === 'CardPayment' ? tr('Thanh toán thẻ {name}', { name: t.cardName ?? '' }) : t.description || tx(t.categoryName)}</strong>
                      <small className="muted">
                        {[
                          t.description && tx(t.categoryName),
                          t.type === 'CardPayment' ? tr('Không tính vào tổng chi') : t.cardName,
                          jarMode && t.type === 'Expense' && (t.jar ? tr('Hũ {name}', { name: tr(JARS[t.jar].label) }) : tr('Chưa xếp hũ')),
                          t.note,
                        ].filter(Boolean).join(' · ')}
                      </small>
                    </span>
                    <span className={`tx-amount ${t.type === 'Income' ? 'amount-income' : t.type === 'Expense' ? 'amount-expense' : 'muted'}`}>
                      {formatMoney(t.type === 'Expense' ? -t.amount : t.amount, t.currencyCode, { signed: t.type !== 'CardPayment' })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </>
  )
}

export function Pager({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  const totalPages = Math.ceil(total / PAGE_SIZE)
  if (totalPages <= 1) return null
  return (
    <nav className="pager" aria-label={t('Phân trang')}>
      <button className="btn-ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>{t('← Trước')}</button>
      <span className="muted">{t('Trang {page}/{pages} · {count} giao dịch', { page, pages: totalPages, count: total })}</span>
      <button className="btn-ghost" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>{t('Sau →')}</button>
    </nav>
  )
}

function groupByDate(items: TransactionDto[]) {
  const map = new Map<string, TransactionDto[]>()
  for (const t of items) map.set(t.date, [...(map.get(t.date) ?? []), t])
  return [...map.entries()]
}
