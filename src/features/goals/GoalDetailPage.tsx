import { t } from '../../i18n'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ConfirmDialog } from '../../components/Dialog'
import { DateInput } from '../../components/DateInput'
import { formatDate, parseDateKey } from '../../lib/dates'
import { usePreferences } from '../account/queries'
import type { GoalDto, GoalStepDto } from './api'
import { GoalFormDialog } from './GoalFormDialog'
import {
  checkInOn,
  forecastOf,
  formatValue,
  nextStep,
  PERIODS,
  progressOf,
  streakOf,
  todayKey,
  TYPES,
  useCheckIn,
  useDeleteGoal,
  useGoals,
  useRemoveCheckIn,
  useSetGoalStatus,
  useUpdateStep,
} from './queries'
import { CheckInButton, CheckInHeatmap, DueBadge, GoalMeasure, PaceBadge, ProgressRing, StreakBadge, TargetChart } from './widgets'

/** /goals/:id: one goal with its details, plan and steps. */
export function GoalDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: goals, isPending, isError } = useGoals()
  const toggle = useUpdateStep()
  const setStatus = useSetGoalStatus()
  const remove = useDeleteGoal()
  const [confirm, setConfirm] = useState(false)
  const [editing, setEditing] = useState(false)
  const dateFormat = usePreferences().data?.dateFormat
  const fmt = (key: string) => formatDate(parseDateKey(key)!, dateFormat)

  const back = (
    <Link to="/goals" className="goal-back">
      {t('← Tất cả mục tiêu')}
    </Link>
  )
  if (isPending) return <p className="muted">{t('Đang tải…')}</p>
  if (isError) return <p className="form-error">{t('Không tải được mục tiêu.')}</p>
  const goal = goals.find((g) => g.id === id)
  if (!goal)
    return (
      <div className="goals-page">
        {back}
        <p className="muted">{t('Không tìm thấy mục tiêu này.')}</p>
      </div>
    )

  const period = PERIODS.find((p) => p.value === goal.period)!
  const type = TYPES.find((x) => x.value === goal.type)!
  const done = goal.steps.filter((s) => s.isDone).length
  const allDone = progressOf(goal) === 100
  const next = nextStep(goal)
  const busy = setStatus.isPending

  return (
    <div className={`goals-page goal-detail-page period-${goal.period.toLowerCase()}`}>
      {back}

      <section className="goal-hero">
        <ProgressRing percent={progressOf(goal)} size={120} />
        <div className="goal-hero-body">
          <span className="goal-hero-label">
            <span aria-hidden>{type.icon}</span> {t(type.label)} · <span aria-hidden>{period.icon}</span> {t(period.label)} · {fmt(goal.startDate)} → {fmt(goal.dueDate)}
          </span>
          <h1 className="goal-hero-title">{goal.title}</h1>
          {goal.why && <p className="goal-hero-why">💡 {goal.why}</p>}
          <div className="row wrap">
            <DueBadge goal={goal} />
            <PaceBadge goal={goal} />
            <StreakBadge goal={goal} />
            {goal.reminderTime && goal.status === 'Active' && (
              <small>🔔 {t('Nhắc lúc {time} mỗi ngày', { time: goal.reminderTime.slice(0, 5) })}</small>
            )}
          </div>
          <CheckInButton goal={goal} />
        </div>
        <div className="goal-hero-actions">
          {goal.status === 'Active' ? (
            <>
              {!allDone && (
                <button className="btn-hero" disabled={busy} onClick={() => setStatus.mutate({ id: goal.id, status: 'Completed' })}>
                  {t('Hoàn thành')}
                </button>
              )}
              <button className="btn-hero-ghost" onClick={() => setEditing(true)}>
                {t('Sửa')}
              </button>
              <button className="btn-hero-ghost" disabled={busy} onClick={() => setStatus.mutate({ id: goal.id, status: 'Abandoned' })}>
                {t('Tạm dừng')}
              </button>
            </>
          ) : (
            <button className="btn-hero" disabled={busy} onClick={() => setStatus.mutate({ id: goal.id, status: 'Active' })}>
              {t('Tiếp tục thực hiện')}
            </button>
          )}
          <button className="btn-hero-ghost" onClick={() => setConfirm(true)}>
            {t('Xóa')}
          </button>
        </div>
      </section>

      {allDone && goal.status === 'Active' && (
        <div className="goal-celebrate" role="status">
          <span aria-hidden>🎉</span> {goal.type === 'Milestone' ? t('Tuyệt vời! Bạn đã hoàn thành mọi chặng.') : t('Tuyệt vời! Bạn đã chạm đích.')}
          <button className="btn-primary" disabled={busy} onClick={() => setStatus.mutate({ id: goal.id, status: 'Completed' })}>
            {t('Đánh dấu hoàn thành')}
          </button>
        </div>
      )}
      {(toggle.isError || setStatus.isError) && <p className="form-error">{t('Không lưu được, vui lòng thử lại.')}</p>}

      <TrackingCard goal={goal} fmt={fmt} />

      <div className="goal-detail-grid">
        <div className="stack-lg">
          <section className="card">
            <h2>🎯 {t('Cần đạt được')}</h2>
            <p className="prewrap">{goal.description ?? <span className="muted">{t('Chưa có mô tả.')}</span>}</p>
          </section>
          <section className="card">
            <h2>🧭 {t('Cách thực hiện')}</h2>
            <p className="prewrap">{goal.plan ?? <span className="muted">{t('Chưa có kế hoạch.')}</span>}</p>
          </section>
        </div>

        <section className="card goal-steps-card">
          <div className="row-between">
            <h2>✅ {t('Các chặng')}</h2>
            {goal.steps.length > 0 && <small className="muted">{t('{done}/{total} chặng', { done, total: goal.steps.length })}</small>}
          </div>
          {goal.steps.length === 0 && (
            <p className="muted">
              {goal.type === 'Milestone' ? t('Chưa có chặng nào. Bấm “Sửa” để chia nhỏ mục tiêu.') : t('Không bắt buộc: thêm chặng nếu muốn chia nhỏ mục tiêu.')}
            </p>
          )}
          <ol className="step-timeline">
            {goal.steps.map((s) => (
              <StepItem key={s.id} goal={goal} step={s} isNext={s === next} due={s.dueDate && fmt(s.dueDate)} />
            ))}
          </ol>
        </section>
      </div>

      <GoalFormDialog mode={editing ? { kind: 'edit', goal } : null} onClose={() => setEditing(false)} />
      <ConfirmDialog
        open={confirm}
        title={t('Xóa mục tiêu?')}
        message={t('Mục tiêu “{title}” và các chặng của nó sẽ bị xóa.', { title: goal.title })}
        busy={remove.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={() => remove.mutate(goal.id, { onSuccess: () => navigate('/goals', { replace: true }) })}
      />
    </div>
  )
}

/** Check-in history: chart (target goals), heatmap, back-filling a day, and the latest entries. */
function TrackingCard({ goal, fmt }: { goal: GoalDto; fmt: (key: string) => string }) {
  const forecast = forecastOf(goal)
  const remove = useRemoveCheckIn()
  const streak = streakOf(goal)
  const recent = goal.checkIns.slice(-10).reverse()
  const late = forecast && forecast > parseDateKey(goal.dueDate)!
  return (
    <section className="card goal-tracking">
      <div className="row-between wrap">
        <h2>📊 {t('Theo dõi')}</h2>
        <small className="muted">
          {t('{n} ngày đã check-in', { n: goal.checkIns.length })}
          {streak > 0 && ` · 🔥 ${t('chuỗi {n} ngày', { n: streak })}`}
        </small>
      </div>
      <GoalMeasure goal={goal} />
      {goal.type === 'Target' && <TargetChart goal={goal} />}
      {forecast && (
        <p className={late ? 'goal-forecast late' : 'goal-forecast'}>
          {late
            ? t('Với tốc độ hiện tại, bạn sẽ đạt đích vào {date}, trễ hạn. Hãy tăng tốc một chút!', { date: formatDate(forecast) })
            : t('Với tốc độ hiện tại, bạn sẽ đạt đích vào {date}.', { date: formatDate(forecast) })}
        </p>
      )}
      <CheckInHeatmap goal={goal} />
      {goal.status === 'Active' && <CheckInForm goal={goal} />}
      {recent.length > 0 && (
        <ul className="checkin-log">
          {recent.map((c) => (
            <li key={c.date}>
              <strong>{fmt(c.date)}</strong>
              {c.value != null && (
                <span className="checkin-value">
                  {goal.isCumulative ? '+' : ''}
                  {formatValue(c.value)} {goal.unit}
                </span>
              )}
              <span className="grow">{c.note}</span>
              {goal.status === 'Active' && (
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('Xóa check-in ngày {date}', { date: fmt(c.date) })}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate({ id: goal.id, date: c.date })}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Check in any day from the start until today, with a value (target goals) and a note. */
function CheckInForm({ goal }: { goal: GoalDto }) {
  const check = useCheckIn()
  const [date, setDate] = useState(todayKey)
  const [value, setValue] = useState('')
  const [note, setNote] = useState('')
  const n = Number(value.replace(',', '.'))
  const needsValue = goal.type === 'Target'
  const valid = !!date && (!needsValue || (value.trim() !== '' && Number.isFinite(n)))
  const existing = checkInOn(goal, date)
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    if (!valid) return
    check.mutate(
      { id: goal.id, date, value: needsValue ? n : null, note: note.trim() || null },
      { onSuccess: () => { setValue(''); setNote('') } },
    )
  }
  return (
    <form className="checkin-form" onSubmit={save}>
      <DateInput aria-label={t('Ngày')} min={goal.startDate} max={todayKey()} value={date} onChange={setDate} />
      {needsValue && (
        <input
          type="text"
          inputMode="decimal"
          className="checkin-form-value"
          aria-label={goal.isCumulative ? t('Thêm ({unit})', { unit: goal.unit ?? '' }) : t('Giá trị ({unit})', { unit: goal.unit ?? '' })}
          placeholder={goal.isCumulative ? t('+ {unit}', { unit: goal.unit ?? '' }) : (goal.unit ?? '')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      )}
      <input
        type="text"
        className="grow"
        maxLength={1000}
        aria-label={t('Ghi chú')}
        placeholder={t('Hôm nay bạn đã làm gì? (không bắt buộc)')}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <button className="btn-primary btn-sm" disabled={!valid || check.isPending}>
        {existing ? t('Cập nhật') : t('Check-in')}
      </button>
      {check.isError && <small className="form-error">{t('Không lưu được, vui lòng thử lại.')}</small>}
    </form>
  )
}

/** One step: tick it, and write down what was actually achieved. */
function StepItem({ goal, step, isNext, due }: { goal: GoalDto; step: GoalStepDto; isNext: boolean; due: string | null }) {
  const update = useUpdateStep()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const active = goal.status === 'Active'

  const save = () =>
    update.mutate({ id: goal.id, stepId: step.id, result: draft.trim() }, { onSuccess: () => setEditing(false) })

  return (
    <li className={step.isDone ? 'done' : isNext ? 'next' : undefined}>
      <div className="step-row">
        <label className="check">
          <input
            type="checkbox"
            checked={step.isDone}
            disabled={update.isPending || !active}
            onChange={(e) => update.mutate({ id: goal.id, stepId: step.id, isDone: e.target.checked })}
          />
          <span className="step-title">{step.title}</span>
        </label>
        {due && <small className="muted">{due}</small>}
      </div>

      {editing ? (
        <div className="step-result-edit">
          <textarea
            autoFocus
            rows={2}
            maxLength={2000}
            value={draft}
            aria-label={t('Kết quả của chặng “{title}”', { title: step.title })}
            placeholder={t('VD: Chạy được 7km trong 48 phút, chân hơi mỏi.')}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save()
              if (e.key === 'Escape') setEditing(false)
            }}
          />
          <div className="row-tight">
            <button type="button" className="btn-primary btn-sm" disabled={update.isPending} onClick={save}>
              {update.isPending ? t('Đang lưu…') : t('Lưu')}
            </button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setEditing(false)}>
              {t('Hủy bỏ')}
            </button>
          </div>
          {update.isError && <small className="form-error">{t('Không lưu được, vui lòng thử lại.')}</small>}
        </div>
      ) : step.result ? (
        <button type="button" className="step-result" disabled={!active} onClick={() => { setDraft(step.result ?? ''); setEditing(true) }}>
          <span className="step-result-label">{t('Kết quả:')}</span> {step.result}
        </button>
      ) : (
        active && (
          <button type="button" className="btn-link step-result-add" onClick={() => { setDraft(''); setEditing(true) }}>
            {t('+ Ghi kết quả')}
          </button>
        )
      )}
    </li>
  )
}
