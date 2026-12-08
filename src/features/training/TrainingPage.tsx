import { locale, t } from '../../i18n'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ConfirmDialog } from '../../components/Dialog'
import { Select } from '../../components/Select'
import { addDays, startOfWeek, toDateKey, weekdayName } from '../../lib/dates'
import { Disclaimer } from '../health/HealthPage'
import { useHealthProfiles } from '../health/queries'
import type { PlanDay, TrainingPlanDto, WorkoutDto } from './api'
import { doseLabel, sumKcal } from './library'
import { dayLabel, DEFAULT_KG, planWeek } from './ui'
import { PlanWizard } from './PlanWizard'
import { GOALS, LEVELS, PLACES, usePlans, useRemovePlan, useRemoveSession, useSaveSession, useSessions, useShiftDay } from './queries'
import { SessionDialog, type SessionState } from './SessionDialog'

const draftFrom = (plan: TrainingPlanDto, day: PlanDay, date: string): SessionState => ({
  draft: {
    date, time: null, name: day.title, durationMinutes: plan.minutesPerSession, exercises: null, caloriesBurned: null, notes: null,
    isDone: false, profileId: plan.profileId, planId: plan.id, items: day.items.map((i) => ({ ...i, done: false })),
  },
})

const goalIcon = (p: TrainingPlanDto) => GOALS.find((g) => p.goals.includes(g.value))?.icon ?? '🏋️'
const goalLabel = (p: TrainingPlanDto) => GOALS.filter((g) => p.goals.includes(g.value)).map((g) => t(g.label)).join(', ')

/** /training: the user's training plans as cards; a card opens the plan. */
export function TrainingPage() {
  const { data: plans = [], isPending, isError } = usePlans()
  const { data: profiles = [] } = useHealthProfiles()
  const [monday] = useState(() => startOfWeek(new Date()))
  const { data: week = [] } = useSessions(toDateKey(monday), toDateKey(addDays(monday, 6)))
  const [creating, setCreating] = useState(false)
  const navigate = useNavigate()

  return (
    <div className="health-page">
      <header className="page-header row-between wrap">
        <div>
          <h1>{t('Luyện tập')}</h1>
          <p className="muted">{t('Lịch tập theo mục tiêu của bạn, hướng dẫn từng động tác và ghi lại buổi tập.')}</p>
        </div>
        <button className="btn-primary" onClick={() => setCreating(true)}>{t('+ Kế hoạch mới')}</button>
      </header>

      {isPending && <p className="muted">{t('Đang tải…')}</p>}
      {isError && <p className="form-error">{t('Không tải được kế hoạch tập.')}</p>}

      {!isPending && !plans.length && (
        <section className="card health-empty">
          <div aria-hidden className="health-empty-icon">🏋️</div>
          <h2>{t('Tạo kế hoạch tập đầu tiên')}</h2>
          <p className="muted">{t('Trả lời vài câu hỏi về mục tiêu, trình độ, nơi tập và thời gian để nhận lịch tập phù hợp.')}</p>
          <button className="btn-primary" onClick={() => setCreating(true)}>{t('Bắt đầu')}</button>
        </section>
      )}

      <div className="health-grid">
        {plans.map((p) => {
          const done = week.filter((w) => w.planId === p.id && w.isDone).length
          const total = p.days.length - planWeek(p, monday).filter((x) => x.away && !x.away.to).length
          const profile = profiles.find((x) => x.id === p.profileId)
          return (
            <Link key={p.id} className="card health-card plan-card" to={`/training/${p.id}`}>
              <div className="row-between">
                <h3>{p.name}</h3>
                <span aria-hidden className="plan-card-icon">{goalIcon(p)}</span>
              </div>
              <p className="muted">
                {goalLabel(p)} · {t(LEVELS.find((l) => l.value === p.level)!.label)} · {t(PLACES.find((x) => x.value === p.place)!.label)}
              </p>
              <p>{t('{n} buổi/tuần', { n: p.days.length })} · {p.minutesPerSession} {t('phút')}</p>
              <div className="pill-row" aria-label={t('Ngày tập')}>
                {p.days.map((d) => <span key={d.weekday} className="pill-btn active">{dayLabel(d.weekday, 'short')}</span>)}
              </div>
              <div className="kcal-bar"><span style={{ width: `${total ? Math.min(100, (done / total) * 100) : 100}%` }} /></div>
              <small className="muted">
                {t('Tuần này: {done}/{total} buổi', { done, total })}
                {profile ? ` · 🩺 ${profile.name}` : ''}
              </small>
            </Link>
          )
        })}
      </div>

      <Disclaimer />
      <PlanWizard open={creating} onClose={() => setCreating(false)} onSaved={(p) => navigate(`/training/${p.id}`)} />
    </div>
  )
}

/** /training/:id: one plan with its weekly schedule and workout log. */
export function TrainingPlanPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { data: plans = [], isPending, isError } = usePlans()
  const { data: profiles = [] } = useHealthProfiles()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const removePlan = useRemovePlan()

  const back = <Link to="/training" className="goal-back">{t('← Tất cả kế hoạch')}</Link>
  if (isPending) return <p className="muted">{t('Đang tải…')}</p>
  if (isError) return <p className="form-error">{t('Không tải được kế hoạch tập.')}</p>
  const plan = plans.find((p) => p.id === id)
  if (!plan) return <div>{back}<p className="muted">{t('Không tìm thấy kế hoạch này.')}</p></div>
  const profile = profiles.find((p) => p.id === plan.profileId)

  return (
    <div className="health-page">
      {back}
      <header className="page-header row-between wrap">
        <div>
          <h1>{goalIcon(plan)} {plan.name}</h1>
          <p className="muted">
            {goalLabel(plan)} · {t(LEVELS.find((l) => l.value === plan.level)!.label)} · {t(PLACES.find((p) => p.value === plan.place)!.label)} ·{' '}
            {t('{n} buổi/tuần', { n: plan.days.length })} · {plan.minutesPerSession} {t('phút')}
          </p>
          {profile ? (
            <Link to={`/health/${profile.id}?tab=activity`} className="small">🩺 {t('Liên kết hồ sơ: {name}', { name: profile.name })}</Link>
          ) : <small className="muted">{t('Chưa liên kết hồ sơ sức khỏe')}</small>}
        </div>
        <div className="row">
          <button className="btn-ghost" onClick={() => setEditing(true)}>{t('Sửa')}</button>
          <button className="btn-ghost danger" onClick={() => setDeleting(true)}>{t('Xóa')}</button>
        </div>
      </header>

      <WeekView plan={plan} plans={plans} kg={profile?.weightKg ?? plan.weightKg ?? DEFAULT_KG} />

      <Disclaimer />
      <PlanWizard open={editing} plan={plan} onClose={() => setEditing(false)} />
      <ConfirmDialog
        open={deleting}
        title={t('Xóa kế hoạch tập?')}
        message={t('Các buổi tập đã ghi vẫn được giữ lại.')}
        busy={removePlan.isPending}
        onCancel={() => setDeleting(false)}
        onConfirm={() => removePlan.mutate(plan.id, { onSuccess: () => navigate('/training', { replace: true }) })}
      />
    </div>
  )
}

function WeekView({ plan, plans, kg }: { plan: TrainingPlanDto; plans: TrainingPlanDto[]; kg: number }) {
  const [monday, setMonday] = useState(() => startOfWeek(new Date()))
  const { data: sessions = [], isPending } = useSessions(toDateKey(monday), toDateKey(addDays(monday, 6)))
  const save = useSaveSession()
  const remove = useRemoveSession()
  const shift = useShiftDay()
  const week = planWeek(plan, monday)
  const move = (date: string, to: string | null) => shift.mutate({ id: plan.id, date, to })
  const [dialog, setDialog] = useState<SessionState | null>(null)
  const [deleting, setDeleting] = useState<WorkoutDto | null>(null)
  const [todayKey] = useState(() => toDateKey(new Date()))
  const done = sessions.filter((s) => s.isDone)

  const blank = (date: string): SessionState => ({
    draft: {
      date, time: null, name: '', durationMinutes: 30, exercises: null, caloriesBurned: null, notes: null, isDone: false,
      profileId: plan?.profileId ?? null, planId: null, items: [],
    },
  })

  return (
    <div className="stack-lg">
      <div className="row-between wrap">
        <div className="row">
          <button className="btn-ghost" onClick={() => setMonday(addDays(monday, -7))} aria-label={t('Tuần trước')}>‹</button>
          <strong>{t('Tuần {from} – {to}', { from: monday.toLocaleDateString(locale()), to: addDays(monday, 6).toLocaleDateString(locale()) })}</strong>
          <button className="btn-ghost" onClick={() => setMonday(addDays(monday, 7))} aria-label={t('Tuần sau')}>›</button>
          <button className="btn-link" onClick={() => setMonday(startOfWeek(new Date()))}>{t('Tuần này')}</button>
        </div>
        <button className="btn-ghost" onClick={() => setDialog(blank(todayKey))}>{t('+ Buổi tập')}</button>
      </div>

      <section className="card">
        <div className="macro-row">
          <span>✅ {t('Đã hoàn thành')} <strong>{done.length}/{sessions.length}</strong> {t('buổi')}</span>
          <span>⏱ <strong>{done.reduce((s, w) => s + w.durationMinutes, 0)}</strong> {t('phút')}</span>
          <span>🔥 <strong>{done.reduce((s, w) => s + (w.caloriesBurned ?? 0), 0)}</strong> kcal</span>
        </div>
      </section>

      {isPending && <p className="muted">{t('Đang tải…')}</p>}
      {(save.isError || shift.isError) && <p className="form-error">{t('Không lưu được, vui lòng thử lại.')}</p>}

      <div className="workout-week">
        {Array.from({ length: 7 }, (_, i) => {
          const d = addDays(monday, i)
          const key = toDateKey(d)
          const daySessions = sessions.filter((s) => s.date === key)
          const { held, away } = week[i]
          const planDay = held?.day
          const suggest = planDay && !daySessions.some((s) => s.planId === plan.id)
          const undo = (from: string) => <button className="btn-link small" disabled={shift.isPending} onClick={() => move(from, from)}>{t('Hoàn tác')}</button>
          return (
            <section key={key} className={key === todayKey ? 'workout-day today' : 'workout-day'}>
              <header className="row-between">
                <strong>{weekdayName(d, 'long')}</strong>
                <button className="btn-link" aria-label={t('Thêm buổi tập')} onClick={() => setDialog(blank(key))}>+</button>
              </header>
              <small className="muted">{d.toLocaleDateString(locale())}</small>

              {daySessions.map((w) => (
                <div key={w.id} className={w.isDone ? 'workout-item done' : 'workout-item'}>
                  <button className="btn-link" onClick={() => setDialog({ session: w })}>{w.isDone ? '✅ ' : ''}{w.name}</button>
                  <small className="muted">
                    {w.time && `${w.time.slice(0, 5)} · `}{w.durationMinutes} {t('phút')}{w.caloriesBurned ? ` · ${w.caloriesBurned} kcal` : ''}
                  </small>
                  {w.items.length > 0 && <small className="muted">{t('{done}/{total} bài', { done: w.items.filter((x) => x.done).length, total: w.items.length })}</small>}
                  <button className="btn-link danger small" onClick={() => setDeleting(w)}>{t('Xóa')}</button>
                </div>
              ))}

              {away && (
                <small className="muted">
                  {away.to
                    ? t('{title} dời sang {day}', { title: away.day.title, day: weekdayName(addDays(monday, week.findIndex((x) => x.key === away.to)), 'long') })
                    : t('Đã hủy buổi {title}', { title: away.day.title })}{' '}
                  {undo(away.from)}
                </small>
              )}

              {suggest && (
                <div className="workout-item suggestion">
                  <span className="muted small">
                    {held.from !== key ? <>{t('Dời từ {day}', { day: dayLabel(planDay.weekday) })} {undo(held.from)}</>
                      : key < todayKey ? t('Chưa ghi lại') : t('Theo kế hoạch')}
                  </span>
                  <strong>{planDay.title}</strong>
                  <small className="muted">{t('{n} bài', { n: planDay.items.length })} · ~{sumKcal(planDay.items, kg)} kcal</small>
                  <ul className="plain small">
                    {planDay.items.map((x, j) => <li key={j}>{x.name} <span className="muted">{doseLabel(x, t('giây'), t('phút'))}</span></li>)}
                  </ul>
                  <button className="btn-primary btn-sm" onClick={() => setDialog(draftFrom(plan!, planDay, key))}>{key < todayKey ? t('Ghi lại buổi tập') : t('▶ Bắt đầu tập')}</button>
                  <div className="row">
                    <Select aria-label={t('Dời sang ngày khác')} value="" disabled={shift.isPending} onChange={(e) => move(held.from, e.target.value)}>
                      <option value="" disabled>{t('Dời sang…')}</option>
                      {week.map((x, j) => !x.held && <option key={x.key} value={x.key}>{weekdayName(addDays(monday, j), 'long')}</option>)}
                    </Select>
                    <button className="btn-link danger small" disabled={shift.isPending} onClick={() => move(held.from, null)}>{t('Hủy buổi')}</button>
                  </div>
                </div>
              )}
              {!daySessions.length && !suggest && !away && <small className="muted">{key < todayKey ? '—' : t('Nghỉ ngơi')}</small>}
            </section>
          )
        })}
      </div>

      <SessionDialog state={dialog} plans={plans} onClose={() => setDialog(null)} />
      <ConfirmDialog
        open={!!deleting}
        title={t('Xóa buổi tập?')}
        message={deleting?.name}
        busy={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
      />
    </div>
  )
}
