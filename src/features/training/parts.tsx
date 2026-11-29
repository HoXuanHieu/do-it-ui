import { t } from '../../i18n'
import { useState } from 'react'
import { Select } from '../../components/Select'
import { parseNum } from '../health/queries'
import type { WorkoutItem } from './api'
import { byKey, doseLabel, FOCUS_TITLE, itemKcal, sumKcal, sumMinutes, type Focus, type LibExercise } from './library'
import { lx } from './ui'

/** Step-by-step instructions, muscles, tips and source of a library exercise. */
export function ExerciseDetails({ e }: { e: LibExercise }) {
  return (
    <div className="exercise-details">
      <small className="muted">💪 {lx(e.muscles)} · MET {e.met}</small>
      <ol>{lx(e.steps).map((s) => <li key={s}>{s}</li>)}</ol>
      <small>💡 {lx(e.tips)}</small>
      <a href={e.source} target="_blank" rel="noreferrer" className="small">{t('Nguồn hướng dẫn')} ↗</a>
    </div>
  )
}

const int = (s: string) => {
  const n = parseNum(s)
  return n == null ? null : Math.round(n)
}

/** Editable exercise list for a plan day or a session (sets / reps or seconds / kg, done ticks, add / remove). */
export function ItemList({ items, onChange, kg, pool, showDone }: {
  items: WorkoutItem[]
  onChange: (items: WorkoutItem[]) => void
  kg: number
  /** Suitable library exercises to suggest when adding. */
  pool: LibExercise[]
  showDone?: boolean
}) {
  const [open, setOpen] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const set = (i: number, patch: Partial<WorkoutItem>) => onChange(items.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const done = items.filter((i) => i.done)

  return (
    <div className="item-list">
      {items.map((it, i) => {
        const lib = byKey(it.key)
        return (
          <div key={i} className={it.done ? 'item-row done' : 'item-row'}>
            <div className="item-head">
              {showDone && (
                <input type="checkbox" checked={it.done} aria-label={t('Đã tập xong {name}', { name: it.name })}
                  onChange={(e) => set(i, { done: e.target.checked })} />
              )}
              <button type="button" className="btn-link item-name" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                {it.name}
              </button>
              <small className="muted">{doseLabel(it, t('giây'), t('phút'))} · ~{itemKcal(it, kg)} kcal</small>
              <button type="button" className="btn-link danger small" onClick={() => onChange(items.filter((_, j) => j !== i))}>{t('Xóa')}</button>
            </div>
            {open === i && (
              <div className="item-edit">
                <NumInput label={t('Hiệp')} value={it.sets} min={1} max={20} onCommit={(sets) => set(i, { sets: sets ?? 1 })} />
                {it.seconds != null
                  ? <NumInput label={t('Giây')} value={it.seconds} min={5} max={7200} onCommit={(v) => set(i, { seconds: v ?? it.seconds })} />
                  : <NumInput label={t('Lần')} value={it.reps} min={1} max={200} onCommit={(v) => set(i, { reps: v ?? it.reps })} />}
                <NumInput label={t('Tạ (kg)')} value={it.weightKg} min={0} max={500} decimal onCommit={(weightKg) => set(i, { weightKg })} />
                <NumInput label={t('Nghỉ (giây)')} value={it.restSeconds} min={0} max={600} onCommit={(v) => set(i, { restSeconds: v ?? 0 })} />
                {lib ? <ExerciseDetails e={lib} /> : <small className="muted">{t('Bài tập tự thêm · MET {met}', { met: it.met })}</small>}
              </div>
            )}
          </div>
        )
      })}
      <div className="row-between wrap">
        <small className="muted">
          ⏱ ~{sumMinutes(items)} {t('phút')} · 🔥 ~{sumKcal(items, kg)} kcal
          {showDone && items.length > 0 && <> · ✅ {done.length}/{items.length} ({sumKcal(done, kg)} kcal)</>}
        </small>
        {!adding && <button type="button" className="btn-ghost btn-sm" onClick={() => setAdding(true)}>{t('+ Thêm bài tập')}</button>}
      </div>
      {adding && <AddExercise pool={pool} onAdd={(x) => onChange([...items, x])} onClose={() => setAdding(false)} />}
    </div>
  )
}

/** Number box that clamps on blur (so clearing it to type a new value does not snap back mid-typing). */
function NumInput({ label, value, min, max, decimal, onCommit }: {
  label: string
  value: number | null
  min: number
  max: number
  decimal?: boolean
  onCommit: (v: number | null) => void
}) {
  return (
    <label>
      {label}
      <input key={value ?? ''} className="input-sm" inputMode={decimal ? 'decimal' : 'numeric'} defaultValue={value ?? ''}
        onBlur={(e) => {
          const n = parseNum(e.target.value)
          const v = n == null ? null : Math.min(max, Math.max(min, decimal ? Math.round(n * 10) / 10 : Math.round(n)))
          if (v !== value) onCommit(v)
          else e.target.value = String(value ?? '')
        }} />
    </label>
  )
}

const INTENSITY = [
  { met: 3, label: 'Nhẹ (giãn cơ, đi bộ chậm)' },
  { met: 5, label: 'Vừa (tạ, bodyweight)' },
  { met: 8, label: 'Mạnh (chạy, HIIT)' },
] as const

/** Pick a suggested library exercise, or add one of the user's own. */
function AddExercise({ pool, onAdd, onClose }: { pool: LibExercise[]; onAdd: (i: WorkoutItem) => void; onClose: () => void }) {
  const [focus, setFocus] = useState<Focus | 'all'>('all')
  const [preview, setPreview] = useState<string | null>(null)
  const [custom, setCustom] = useState({ name: '', sets: '3', reps: '12', seconds: '', met: '5' })
  const [error, setError] = useState('')
  const shown = pool.filter((e) => focus === 'all' || e.focus === focus)

  const addCustom = () => {
    const sets = int(custom.sets), reps = int(custom.reps), seconds = int(custom.seconds)
    if (!custom.name.trim()) return setError(t('Nhập tên bài tập.'))
    if (sets == null || sets < 1 || sets > 20) return setError(t('Số hiệp từ 1 đến 20.'))
    if ((reps == null || reps < 1 || reps > 200) && (seconds == null || seconds < 5 || seconds > 7200))
      return setError(t('Nhập số lần (1–200) hoặc số giây (5–7200).'))
    onAdd({
      name: custom.name.trim(), sets, reps: seconds ? null : reps, seconds: seconds || null, weightKg: null,
      met: Number(custom.met), restSeconds: 60, key: null, done: false,
    })
    setCustom({ ...custom, name: '' })
    setError('')
  }

  return (
    <div className="card add-exercise">
      <div className="row-between wrap">
        <strong>{t('Gợi ý bài tập phù hợp với bạn')}</strong>
        <button type="button" className="btn-link" onClick={onClose}>{t('Đóng')}</button>
      </div>
      <div className="pill-row">
        {(['all', 'cardio', 'strength', 'core', 'flex'] as const).map((f) => (
          <button key={f} type="button" className={focus === f ? 'pill-btn active' : 'pill-btn'} onClick={() => setFocus(f)}>
            {f === 'all' ? t('Tất cả') : lx(FOCUS_TITLE[f])}
          </button>
        ))}
      </div>
      <ul className="lib-list">
        {shown.map((e) => (
          <li key={e.key}>
            <div className="row-between">
              <button type="button" className="btn-link" onClick={() => setPreview(preview === e.key ? null : e.key)}>{lx(e.name)}</button>
              <button type="button" className="btn-ghost btn-sm"
                onClick={() => onAdd({ name: lx(e.name), key: e.key, met: e.met, weightKg: null, done: false, sets: e.continuous ? 1 : 3,
                  reps: e.seconds ? null : e.reps ?? 10, seconds: e.seconds ?? null, restSeconds: e.continuous ? 0 : 60 })}>
                {t('+ Thêm')}
              </button>
            </div>
            {preview === e.key && <ExerciseDetails e={e} />}
          </li>
        ))}
      </ul>
      <strong>{t('Hoặc tự thêm bài tập của bạn')}</strong>
      <div className="item-edit">
        <label className="grow">{t('Tên bài tập')}<input maxLength={100} value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} /></label>
        <label>{t('Hiệp')}<input className="input-sm" inputMode="numeric" value={custom.sets} onChange={(e) => setCustom({ ...custom, sets: e.target.value })} /></label>
        <label>{t('Lần')}<input className="input-sm" inputMode="numeric" value={custom.reps} onChange={(e) => setCustom({ ...custom, reps: e.target.value })} /></label>
        <label>{t('hoặc Giây')}<input className="input-sm" inputMode="numeric" value={custom.seconds} onChange={(e) => setCustom({ ...custom, seconds: e.target.value })} /></label>
        <label>{t('Cường độ')}
          <Select value={custom.met} onChange={(e) => setCustom({ ...custom, met: e.target.value })}>
            {INTENSITY.map((x) => <option key={x.met} value={x.met}>{t(x.label)}</option>)}
          </Select>
        </label>
        <button type="button" className="btn-primary btn-sm" onClick={addCustom}>{t('Thêm')}</button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}
