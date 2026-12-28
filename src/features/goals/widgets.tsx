import { t } from '../../i18n'
import { useState } from 'react'
import { addDays, DAY_MS, parseDateKey, startOfDay, startOfWeek, toDateKey } from '../../lib/dates'
import type { GoalDto } from './api'
import { checkInOn, daysLeft, formatValue, paceOf, streakOf, thisWeekCount, todayKey, useCheckIn, useRemoveCheckIn } from './queries'

/** Circular progress with the percentage in the middle. */
export function ProgressRing({ percent, size }: { percent: number; size: number }) {
  const r = 42
  const c = 2 * Math.PI * r
  return (
    <svg className="progress-ring" width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={t('Tiến độ {p}%', { p: percent })}>
      <circle className="ring-track" cx="50" cy="50" r={r} />
      <circle className="ring-fill" cx="50" cy="50" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - percent / 100)} />
      <text x="50" y="50" dominantBaseline="central" textAnchor="middle">
        {percent}%
      </text>
    </svg>
  )
}

/** Status / deadline pill: completed, paused, overdue, due soon. */
export function DueBadge({ goal }: { goal: GoalDto }) {
  if (goal.status === 'Completed') return <span className="due-badge done">{t('🎉 Hoàn thành')}</span>
  if (goal.status === 'Abandoned') return <span className="due-badge">{t('Tạm dừng')}</span>
  const d = daysLeft(goal)
  const cls = d < 0 ? 'over' : d <= 3 ? 'soon' : ''
  return (
    <span className={`due-badge ${cls}`}>
      {d < 0 ? t('Quá hạn {n} ngày', { n: -d }) : d === 0 ? t('Hạn hôm nay') : t('Còn {n} ngày', { n: d })}
    </span>
  )
}

/** Ahead / on track / behind, against the share of time already used. */
export function PaceBadge({ goal }: { goal: GoalDto }) {
  const pace = paceOf(goal)
  if (!pace) return null
  const n = Math.abs(pace.diff)
  return (
    <span className={`pace-badge pace-${pace.state}`} title={t('Theo thời gian, lẽ ra đạt {p}%', { p: pace.expected })}>
      {pace.state === 'ahead' ? t('🚀 Vượt {n}%', { n }) : pace.state === 'behind' ? t('🐢 Chậm {n}%', { n }) : t('👍 Đúng tiến độ')}
    </span>
  )
}

export function StreakBadge({ goal }: { goal: GoalDto }) {
  const n = streakOf(goal)
  return n > 0 ? <span className="streak-badge" title={t('Chuỗi ngày liên tiếp')}>🔥 {t('{n} ngày', { n })}</span> : null
}

/**
 * Today's check-in in one tap: toggles for milestone / habit goals, a number for target goals
 * (added up or the latest reading). Hidden for goals that are not active.
 */
export function CheckInButton({ goal }: { goal: GoalDto }) {
  const check = useCheckIn()
  const undo = useRemoveCheckIn()
  const [value, setValue] = useState('')
  if (goal.status !== 'Active') return null
  const date = todayKey()
  const done = checkInOn(goal, date)
  const busy = check.isPending || undo.isPending

  if (goal.type === 'Target') {
    const n = Number(value.replace(',', '.'))
    const valid = value.trim() !== '' && Number.isFinite(n)
    return (
      <form
        className="checkin-target"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) check.mutate({ id: goal.id, date, value: n, note: done?.note ?? null }, { onSuccess: () => setValue('') })
        }}
      >
        <input
          type="text"
          inputMode="decimal"
          value={value}
          placeholder={done ? formatValue(done.value) : goal.isCumulative ? t('+ thêm') : t('Hiện tại')}
          aria-label={goal.isCumulative ? t('Thêm hôm nay ({unit})', { unit: goal.unit ?? '' }) : t('Giá trị hôm nay ({unit})', { unit: goal.unit ?? '' })}
          onChange={(e) => setValue(e.target.value)}
        />
        <span className="checkin-unit">{goal.unit}</span>
        <button className="btn-checkin" disabled={busy || !valid}>
          {done ? t('Cập nhật') : t('Ghi')}
        </button>
        {done && <small className="checkin-done">✓ {t('Hôm nay: {v} {unit}', { v: formatValue(done.value), unit: goal.unit ?? '' })}</small>}
      </form>
    )
  }

  return (
    <button
      type="button"
      className={done ? 'btn-checkin done' : 'btn-checkin'}
      aria-pressed={!!done}
      disabled={busy}
      onClick={() => (done ? undo.mutate({ id: goal.id, date }) : check.mutate({ id: goal.id, date }))}
    >
      {done ? t('✓ Hôm nay đã làm') : t('Hôm nay đã làm?')}
    </button>
  )
}

/** Check-in grid (weeks × weekdays) over the last ~6 months of the goal, GitHub style. */
export function CheckInHeatmap({ goal }: { goal: GoalDto }) {
  const start = parseDateKey(goal.startDate)!
  const today = startOfDay(new Date())
  const due = parseDateKey(goal.dueDate)!
  const end = due < today ? due : today
  const from = startOfWeek(new Date(Math.max(start.getTime(), addDays(end, -7 * 25).getTime())))
  const byDate = new Map(goal.checkIns.map((c) => [c.date, c]))
  const weeks: Date[][] = []
  for (let w = from; w <= end; w = addDays(w, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)))

  return (
    <div className="heatmap" role="img" aria-label={t('{n} ngày đã check-in', { n: goal.checkIns.length })}>
      {weeks.map((days) => (
        <div key={toDateKey(days[0])} className="heatmap-week">
          {days.map((d) => {
            const key = toDateKey(d)
            const c = byDate.get(key)
            const out = d < start || d > end
            const tip = c ? `${key}${c.value != null ? ` · ${formatValue(c.value)} ${goal.unit ?? ''}` : ''}${c.note ? ` · ${c.note}` : ''}` : key
            return <span key={key} className={c ? 'on' : out ? 'out' : undefined} title={out ? undefined : tip} />
          })}
        </div>
      ))}
    </div>
  )
}

/** Target goals: the real value over time against the straight line to the target. */
export function TargetChart({ goal }: { goal: GoalDto }) {
  const t0 = parseDateKey(goal.startDate)!.getTime()
  const span = Math.max(DAY_MS, parseDateKey(goal.dueDate)!.getTime() - t0)
  const start = goal.startValue ?? 0
  const points = [{ at: t0, v: start }]
  for (const c of goal.checkIns) {
    const prev = points[points.length - 1].v
    points.push({ at: parseDateKey(c.date)!.getTime(), v: goal.isCumulative ? prev + (c.value ?? 0) : (c.value ?? prev) })
  }
  const values = [start, goal.targetValue ?? 0, ...points.map((p) => p.v)]
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const x = (at: number) => 4 + ((at - t0) / span) * 292
  const y = (v: number) => 116 - ((v - lo) / (hi - lo || 1)) * 108
  return (
    // Stretched to the card width: strokes keep their width, so no dots (they would turn into ellipses).
    <svg className="target-chart" viewBox="0 0 300 120" preserveAspectRatio="none" role="img" aria-label={t('Biểu đồ tiến độ')}>
      <line className="ideal" x1={x(t0)} y1={y(start)} x2={x(t0 + span)} y2={y(goal.targetValue ?? 0)} />
      <polyline className="actual" points={points.map((p) => `${x(p.at)},${y(p.v)}`).join(' ')} />
    </svg>
  )
}

/** One line on where the goal stands, by type: steps done, value vs. target, or this week's count. */
export function GoalMeasure({ goal }: { goal: GoalDto }) {
  if (goal.type === 'Target')
    return (
      <small className="muted">
        {formatValue(goal.currentValue)} / {formatValue(goal.targetValue)} {goal.unit}
      </small>
    )
  if (goal.type === 'Habit')
    return <small className="muted">{t('Tuần này {n}/{total} lần', { n: thisWeekCount(goal), total: goal.timesPerWeek ?? 7 })}</small>
  const done = goal.steps.filter((s) => s.isDone).length
  return goal.steps.length > 0 ? <small className="muted">{t('{done}/{total} chặng', { done, total: goal.steps.length })}</small> : null
}
