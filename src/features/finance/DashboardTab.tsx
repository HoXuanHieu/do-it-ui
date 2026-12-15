import { t, tx } from '../../i18n'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { formatMoney } from '../../lib/money'
import { MonthSwitcher } from './components'
import { buildAdvice, buildDashboard, elapsedDays, useMonthExpenses, type Advice, type BudgetStatus, type CategorySpend } from './dashboard'
import { monthRange, useBudget, useSummary } from './queries'
import { Stat } from './TransactionsTab'

/** Spending dashboard: daily line chart, category vs budget bars, advice. Charts are hand-made SVG (no chart library). */
export function DashboardTab({ month, onMonthChange }: { month: string; onMonthChange: (m: string) => void }) {
  const { from, to } = monthRange(month)
  const expenses = useMonthExpenses(month)
  const budget = useBudget(month).data
  const summary = useSummary(from, to).data
  const currency = summary?.currencyCode ?? budget?.currencyCode ?? 'VND'

  const { daily, categories, total } = buildDashboard(month, expenses.data ?? [], budget)
  const elapsed = elapsedDays(month)
  const advice = expenses.data ? buildAdvice({ month, daily, categories, total, budget, summary, currency }) : []
  const peak = daily.indexOf(Math.max(...daily))

  return (
    <div className="stack-lg">
      <MonthSwitcher value={month} onChange={onMonthChange} />
      {expenses.isPending && <p className="muted">{t('Đang tải…')}</p>}
      {expenses.isError && <p className="form-error">{t('Không tải được dữ liệu.')}</p>}

      {expenses.data && (
        <>
          <div className="stat-grid">
            <Stat label={t('Tổng chi')} value={formatMoney(total, currency)} tone="expense" />
            <Stat label={t('Trung bình mỗi ngày')} value={formatMoney(total / (elapsed || daily.length), currency)} />
            <Stat label={t('Ngày chi nhiều nhất')} value={total ? formatMoney(daily[peak], currency) : '—'} hint={total ? t('Ngày {day}', { day: peak + 1 }) : undefined} />
            <Stat
              label={t('Ngân sách còn lại')}
              value={budget?.total ? formatMoney(budget.total.limit - total, currency) : '—'}
              tone={budget?.total ? (total > budget.total.limit ? 'expense' : 'income') : undefined}
            />
          </div>

          <section className="card">
            <h2>{t('Chi tiêu hàng ngày')}</h2>
            <LineChart data={daily} upTo={elapsed || daily.length} currency={currency} />
          </section>

          <section className="card">
            <h2>{t('Chi tiêu theo danh mục')}</h2>
            {categories.length === 0 ? <p className="muted">{t('Chưa có khoản chi nào trong tháng này.')}</p> : <CategoryBars items={categories} currency={currency} />}
            <Legend />
          </section>

          <section className="card">
            <h2>{t('Lời khuyên chi tiêu')}</h2>
            <ul className="advice-list">
              {advice.map((a, i) => (
                <li key={i} className={`advice advice-${a.level}`}>
                  <span aria-hidden>{ADVICE_ICON[a.level]}</span>
                  {a.text}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}

const ADVICE_ICON: Record<Advice['level'], string> = { danger: '⛔', warn: '⚠️', tip: '💡', ok: '✅' }

const STATUS_CLASS: Record<BudgetStatus, string> = { over: 'bar-over', match: 'bar-match', under: 'bar-under', none: 'bar-none' }

function Legend() {
  const items: [BudgetStatus, string][] = [
    ['under', t('Trong ngân sách')],
    ['match', t('Khớp ngân sách')],
    ['over', t('Vượt ngân sách')],
    ['none', t('Chưa đặt hạn mức')],
  ]
  return (
    <div className="row wrap chart-legend small">
      {items.map(([s, label]) => (
        <span key={s} className="row"><span className={`legend-swatch ${STATUS_CLASS[s]}`} aria-hidden />{label}</span>
      ))}
      <span className="row"><span className="legend-limit" aria-hidden />{t('Hạn mức')}</span>
    </div>
  )
}

// ---------- Chart primitives ----------

/** Width of a container, kept in sync on resize so SVG text stays at its real size. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current!
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

/** Axis tick values on round numbers: max 2×10^k → 4 steps, else 5. */
const ticks = (max: number, n = String(max)[0] === '2' ? 4 : 5) => [...Array(n + 1).keys()].map((k) => (max * k) / n)

/** Round up to 1/2/5 × 10^k so axis ticks are readable. */
function niceMax(v: number) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return ([1, 2, 5, 10].find((m) => m * p >= v) ?? 10) * p
}

function ChartBox({ boxRef, tooltip, children }: { boxRef: React.Ref<HTMLDivElement>; tooltip: { x: number; y: number; body: ReactNode } | null; children: ReactNode }) {
  return (
    <div ref={boxRef} className="chart">
      {children}
      {tooltip && (
        <div className="chart-tooltip" style={{ left: tooltip.x, top: tooltip.y }}>
          {tooltip.body}
        </div>
      )}
    </div>
  )
}

const H = 240
const M = { l: 64, r: 12, t: 12, b: 28 }

function LineChart({ data, upTo, currency }: { data: number[]; upTo: number; currency: string }) {
  const [ref, w] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const n = data.length
  const iw = Math.max(w - M.l - M.r, 1)
  const ih = H - M.t - M.b
  const max = niceMax(Math.max(...data))
  const x = (i: number) => M.l + (i * iw) / (n - 1)
  const y = (v: number) => M.t + ih - (v / max) * ih
  const shown = data.slice(0, upTo)
  const line = shown.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('')
  const area = `${line}L${x(shown.length - 1)},${M.t + ih}L${x(0)},${M.t + ih}Z`
  const avg = shown.reduce((s, v) => s + v, 0) / (shown.length || 1)
  const step = Math.ceil(n / Math.max(Math.floor(iw / 40), 1))

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const i = Math.round(((e.clientX - e.currentTarget.getBoundingClientRect().left - M.l) / iw) * (n - 1))
    setHover(i >= 0 && i < shown.length ? i : null)
  }

  return (
    <ChartBox
      boxRef={ref}
      tooltip={hover == null ? null : {
        x: x(hover), y: y(data[hover]),
        body: <><strong>{t('Ngày {day}', { day: hover + 1 })}</strong><span>{formatMoney(data[hover], currency)}</span></>,
      }}
    >
      {w > 0 && (
        <svg width={w} height={H} onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img"
          aria-label={t('Chi tiêu hàng ngày')}>
          {ticks(max).map((v) => (
            <g key={v}>
              <line className="chart-grid" x1={M.l} x2={M.l + iw} y1={y(v)} y2={y(v)} />
              <text className="chart-axis" x={M.l - 6} y={y(v)} dy="0.32em" textAnchor="end">
                {formatMoney(v, currency, { compact: true }).replace(` ${currency}`, '')}
              </text>
            </g>
          ))}
          {data.map((_, i) => i % step === 0 && (
            <text key={i} className="chart-axis" x={x(i)} y={H - 8} textAnchor="middle">{i + 1}</text>
          ))}
          {shown.length > 0 && (
            <>
              <path className="chart-area" d={area} />
              <path className="chart-line" d={line} />
              <line className="chart-avg" x1={M.l} x2={M.l + iw} y1={y(avg)} y2={y(avg)} />
              <text className="chart-axis" x={M.l + iw} y={y(avg) - 4} textAnchor="end">{t('Trung bình')}</text>
            </>
          )}
          {hover != null && (
            <>
              <line className="chart-cursor" x1={x(hover)} x2={x(hover)} y1={M.t} y2={M.t + ih} />
              <circle className="chart-dot" cx={x(hover)} cy={y(data[hover])} r={4} />
            </>
          )}
        </svg>
      )}
    </ChartBox>
  )
}

const ROW = 34
const LABEL_W = 120

function CategoryBars({ items, currency }: { items: CategorySpend[]; currency: string }) {
  const [ref, w] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const iw = Math.max(w - LABEL_W - 16, 1)
  const max = niceMax(Math.max(...items.map((c) => Math.max(c.spent, c.limit ?? 0))))
  const sx = (v: number) => LABEL_W + (v / max) * iw
  const h = items.length * ROW + 8
  const c = hover == null ? null : items[hover]

  return (
    <ChartBox
      boxRef={ref}
      tooltip={c == null || hover == null ? null : {
        x: sx(c.spent), y: hover * ROW + 4,
        body: (
          <>
            <strong>{tx(c.name)}</strong>
            <span>{t('Đã chi {spent} / {limit}', { spent: formatMoney(c.spent, currency), limit: c.limit == null ? '—' : formatMoney(c.limit, currency) })}</span>
            {c.limit != null && <span>{Math.round((c.spent / c.limit) * 100)}%</span>}
          </>
        ),
      }}
    >
      {w > 0 && (
        <svg width={w} height={h} onMouseLeave={() => setHover(null)} role="img" aria-label={t('Chi tiêu theo danh mục')}>
          {ticks(max).map((v) => (
            <line key={v} className="chart-grid" x1={sx(v)} x2={sx(v)} y1={0} y2={h - 8} />
          ))}
          {items.map((it, i) => (
            <g key={it.id} transform={`translate(0 ${i * ROW})`} onMouseEnter={() => setHover(i)}>
              <rect x={0} y={0} width={w} height={ROW} fill="transparent" />
              <text className="chart-label" x={LABEL_W - 8} y={ROW / 2} dy="0.32em" textAnchor="end">
                {truncate(tx(it.name), 16)}
              </text>
              <rect className={STATUS_CLASS[it.status]} x={LABEL_W} y={8} width={Math.max(sx(it.spent) - LABEL_W, 1)} height={ROW - 16} rx={3}
                opacity={hover == null || hover === i ? 1 : 0.55} />
              {it.limit != null && <line className="chart-limit" x1={sx(it.limit)} x2={sx(it.limit)} y1={4} y2={ROW - 4} />}
            </g>
          ))}
        </svg>
      )}
    </ChartBox>
  )
}

const truncate = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
