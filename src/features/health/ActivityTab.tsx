import { locale, t } from '../../i18n'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { addDays, parseDateKey, startOfWeek, toDateKey, weekdayName } from '../../lib/dates'
import type { HealthProfileDto } from './api'
import { useFoods, useWorkouts } from './queries'

/** WHO: at least 150 minutes of moderate activity per week. */
const WHO_MINUTES = 150

/** Burned calories from done training sessions linked to this profile, against food intake. */
export function ActivityTab({ p }: { p: HealthProfileDto }) {
  const [monday, setMonday] = useState(() => startOfWeek(new Date()))
  const from = toDateKey(monday), to = toDateKey(addDays(monday, 6))
  const { data: sessions = [], isPending } = useWorkouts(p.id, from, to)
  const { data: foods = [] } = useFoods(p.id, from, to)
  const done = sessions.filter((s) => s.isDone)
  const minutes = done.reduce((s, w) => s + w.durationMinutes, 0)
  const burned = done.reduce((s, w) => s + (w.caloriesBurned ?? 0), 0)
  const target = p.assessment.dailyCalories
  const days = Array.from({ length: 7 }, (_, i) => {
    const key = toDateKey(addDays(monday, i))
    const out = done.filter((w) => w.date === key).reduce((s, w) => s + (w.caloriesBurned ?? 0), 0)
    const eaten = foods.filter((f) => f.date === key && !f.isPlanned).reduce((s, f) => s + f.calories, 0)
    return { key, date: addDays(monday, i), out, eaten }
  })
  const maxOut = Math.max(1, ...days.map((d) => d.out))

  return (
    <div className="stack-lg">
      <div className="row-between wrap">
        <div className="row">
          <button className="btn-ghost" onClick={() => setMonday(addDays(monday, -7))} aria-label={t('Tuần trước')}>‹</button>
          <strong>{t('Tuần {from} – {to}', { from: monday.toLocaleDateString(locale()), to: addDays(monday, 6).toLocaleDateString(locale()) })}</strong>
          <button className="btn-ghost" onClick={() => setMonday(addDays(monday, 7))} aria-label={t('Tuần sau')}>›</button>
        </div>
        <Link className="btn-ghost" to="/training">{t('Mở Luyện tập →')}</Link>
      </div>

      <section className="card">
        <h2>{t('Calo tiêu hao khi tập')}</h2>
        <p className="health-big">🔥 {burned} kcal</p>
        <div className="macro-row">
          <span>✅ <strong>{done.length}</strong> {t('buổi hoàn thành')}</span>
          <span>⏱ <strong>{minutes}</strong>/{WHO_MINUTES} {t('phút (khuyến nghị WHO)')}</span>
        </div>
        <div className="kcal-bar"><span style={{ width: `${Math.min(100, (minutes / WHO_MINUTES) * 100)}%` }} /></div>
        <p className="muted small">
          {minutes >= WHO_MINUTES
            ? t('Bạn đã đạt mức vận động khuyến nghị tuần này, tuyệt vời!')
            : t('Còn {n} phút để đạt mức vận động khuyến nghị.', { n: WHO_MINUTES - minutes })}
        </p>
      </section>

      <section className="card">
        <h2>{t('Cân bằng năng lượng')}</h2>
        <p className="muted small">{t('Ròng = đã nạp − tiêu hao khi tập; so với mục tiêu {kcal} kcal/ngày.', { kcal: target })}</p>
        <table className="health-table">
          <thead><tr><th>{t('Ngày')}</th><th>{t('Đã nạp')}</th><th>{t('Tiêu hao')}</th><th>{t('Ròng')}</th></tr></thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.key}>
                <td>{weekdayName(d.date)} {d.date.toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' })}</td>
                <td>{d.eaten || '—'}</td>
                <td>
                  <span className="burn-bar" style={{ width: `${(d.out / maxOut) * 4}rem` }} /> {d.out || '—'}
                </td>
                <td className={d.eaten && d.eaten - d.out > target * 1.1 ? 'delta-up' : undefined}>{d.eaten ? d.eaten - d.out : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>{t('Buổi tập đã hoàn thành')}</h2>
        {isPending && <p className="muted">{t('Đang tải…')}</p>}
        {!isPending && !done.length && (
          <p className="muted">{t('Chưa có buổi tập nào. Tạo kế hoạch trong Luyện tập và liên kết với hồ sơ này để tính calo tiêu hao.')}</p>
        )}
        <ul className="plain stack">
          {done.map((w) => (
            <li key={w.id} className="row-between">
              <span>{parseDateKey(w.date)!.toLocaleDateString(locale())} · <strong>{w.name}</strong></span>
              <span className="muted">{w.durationMinutes} {t('phút')} · {w.caloriesBurned ?? 0} kcal</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
