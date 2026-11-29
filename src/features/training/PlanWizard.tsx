import { locale, t, tx } from '../../i18n'
import { useState } from 'react'
import { Modal } from '../../components/Dialog'
import { Field } from '../../components/Form'
import { Select } from '../../components/Select'
import { applyServerErrors } from '../../lib/forms'
import type { HealthCondition, HealthGoal, HealthProfileDto } from '../health/api'
import { CONDITIONS, parseNum, useHealthProfiles } from '../health/queries'
import type { PlanDay, TrainingGoal, TrainingPlanDto } from './api'
import { byKey, generatePlan, suitable, type PlanAnswers } from './library'
import { ItemList } from './parts'
import { dayLabel, DEFAULT_KG } from './ui'
import { GOALS, LEVELS, MINUTES, PLACES, useSavePlan } from './queries'

const FROM_HEALTH_GOAL: Record<HealthGoal, TrainingGoal> = { LoseWeight: 'LoseFat', GainWeight: 'BuildMuscle', Fitness: 'Endurance', Maintain: 'General' }
const DEFAULT_DAYS = { Beginner: [0, 2, 4], Intermediate: [0, 1, 3, 5], Advanced: [0, 1, 2, 4, 5] }

interface Form extends PlanAnswers {
  name: string
  profileId: string
  weight: string
  ageText: string
}

/** Create (questionnaire → suggested plan → edit) or edit a training plan. */
export function PlanWizard({ open, plan, onClose, onSaved }: {
  open: boolean
  plan?: TrainingPlanDto
  onClose: () => void
  onSaved?: (p: TrainingPlanDto) => void
}) {
  return (
    <Modal open={open} title={plan ? t('Sửa kế hoạch tập') : t('Tạo kế hoạch tập')} onClose={onClose}>
      {open && <WizardBody key={plan?.id ?? 'new'} plan={plan} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  )
}

function WizardBody({ plan, onClose, onSaved }: { plan?: TrainingPlanDto; onClose: () => void; onSaved?: (p: TrainingPlanDto) => void }) {
  const { data: profiles = [] } = useHealthProfiles()
  const save = useSavePlan()
  const [f, setF] = useState<Form>(() => plan ? {
    name: plan.name, profileId: plan.profileId ?? '', goal: plan.goal, level: plan.level, place: plan.place, minutes: plan.minutesPerSession,
    weekdays: plan.days.map((d) => d.weekday), conditions: plan.conditions, weight: plan.weightKg == null ? '' : String(plan.weightKg), ageText: '', age: null,
    hasDumbbells: plan.days.some((d) => d.items.some((i) => byKey(i.key)?.equipment === 'dumbbell')),
  } : {
    name: '', profileId: '', goal: 'General', level: 'Beginner', place: 'Home', hasDumbbells: false, minutes: 30,
    weekdays: DEFAULT_DAYS.Beginner, conditions: [], weight: '', ageText: '', age: null,
  })
  const [days, setDays] = useState<PlanDay[] | null>(plan?.days ?? null)
  const [seed, setSeed] = useState(0)
  const [error, setError] = useState('')

  const profile: HealthProfileDto | undefined = profiles.find((p) => p.id === f.profileId)
  // A linked plan reads age, weight and conditions from the health profile.
  const answers: PlanAnswers = profile
    ? { ...f, conditions: profile.conditions, age: profile.assessment.age }
    : { ...f, age: parseNum(f.ageText) }
  const kg = profile?.weightKg ?? parseNum(f.weight) ?? DEFAULT_KG
  const pool = suitable(answers)

  const linkProfile = (id: string) => {
    const p = profiles.find((x) => x.id === id)
    setF({ ...f, profileId: id, ...(p && !plan ? { goal: FROM_HEALTH_GOAL[p.goal], name: f.name || t('Kế hoạch của {name}', { name: p.name }) } : {}) })
  }

  const toggleDay = (d: number) => setF({ ...f, weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d] })
  const toggleCondition = (c: HealthCondition) =>
    setF({ ...f, conditions: f.conditions.includes(c) ? f.conditions.filter((x) => x !== c) : [...f.conditions, c] })

  const suggest = (s: number) => {
    if (!f.weekdays.length) return setError(t('Chọn ít nhất một ngày tập.'))
    const w = parseNum(f.weight), age = parseNum(f.ageText)
    if (!profile && w != null && (w < 10 || w > 400)) return setError(t('Cân nặng từ 10 đến 400 kg.'))
    if (!profile && age != null && (age < 5 || age > 120)) return setError(t('Tuổi từ 5 đến 120.'))
    setError('')
    setSeed(s)
    setDays(generatePlan(answers, locale(), s))
  }

  const submit = async () => {
    if (!days) return
    if (!f.name.trim()) return setError(t('Nhập tên kế hoạch.'))
    if (days.some((d) => !d.items.length)) return setError(t('Mỗi ngày tập cần ít nhất một bài tập.'))
    try {
      const saved = await save.mutateAsync({
        id: plan?.id,
        body: {
          name: f.name.trim(), profileId: f.profileId || null, goal: f.goal, level: f.level, place: f.place, minutesPerSession: f.minutes,
          conditions: profile ? [] : f.conditions, weightKg: profile ? null : parseNum(f.weight), days, notes: plan?.notes ?? null,
        },
      })
      onSaved?.(saved)
      onClose()
    } catch (err) {
      setError(applyServerErrors(err))
    }
  }

  if (days) {
    return (
      <div className="stack">
        <Field label={t('Tên kế hoạch')}>
          <input maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t('VD: Giảm mỡ 3 buổi/tuần')} />
        </Field>
        <p className="muted small">
          {t('Lịch gợi ý theo câu trả lời của bạn; các bài không phù hợp với tình trạng sức khỏe đã được loại bỏ. Bấm tên bài để xem hướng dẫn từng động tác, chỉnh số hiệp/lần hoặc thêm bài của riêng bạn.')}
        </p>
        {days.map((d, i) => (
          <section key={d.weekday} className="card plan-day">
            <div className="row-between wrap">
              <strong>{dayLabel(d.weekday)}</strong>
              <input className="plan-day-title" maxLength={100} value={d.title} aria-label={t('Tên buổi tập')}
                onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
            </div>
            <ItemList items={d.items} kg={kg} pool={pool} onChange={(items) => setDays(days.map((x, j) => (j === i ? { ...x, items } : x)))} />
          </section>
        ))}
        {error && <p className="form-error" role="alert">{tx(error)}</p>}
        <div className="form-actions">
          <button type="button" className="btn-ghost" onClick={() => setDays(null)}>{t('← Câu hỏi')}</button>
          <button type="button" className="btn-ghost" onClick={() => suggest(seed + 1)}>{t('🔄 Gợi ý khác')}</button>
          <button type="button" className="btn-primary" disabled={save.isPending} onClick={() => void submit()}>
            {save.isPending ? t('Đang lưu…') : t('Lưu kế hoạch')}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="stack wizard">
      <p className="muted">{t('Trả lời vài câu hỏi để DO-IT gợi ý lịch tập phù hợp với bạn.')}</p>

      <Field label={t('1. Liên kết hồ sơ sức khỏe')} hint={t('Buổi tập hoàn thành sẽ được tính vào calo tiêu hao của hồ sơ này.')}>
        <Select value={f.profileId} onChange={(e) => linkProfile(e.target.value)}>
          <option value="">{t('Không liên kết')}</option>
          {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>

      <fieldset>
        <legend>{t('2. Mục tiêu tập luyện của bạn là gì?')}</legend>
        <div className="choice-grid">
          {GOALS.map((g) => (
            <button key={g.value} type="button" className={f.goal === g.value ? 'choice active' : 'choice'} aria-pressed={f.goal === g.value}
              onClick={() => setF({ ...f, goal: g.value })}>
              <span aria-hidden>{g.icon}</span> {t(g.label)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>{t('3. Trình độ hiện tại?')}</legend>
        <div className="choice-grid">
          {LEVELS.map((l) => (
            <button key={l.value} type="button" className={f.level === l.value ? 'choice active' : 'choice'} aria-pressed={f.level === l.value}
              onClick={() => setF({ ...f, level: l.value, weekdays: plan ? f.weekdays : DEFAULT_DAYS[l.value] })}>
              <strong>{t(l.label)}</strong><small className="muted">{t(l.hint)}</small>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>{t('4. Bạn tập ở đâu?')}</legend>
        <div className="choice-grid">
          {PLACES.map((p) => (
            <button key={p.value} type="button" className={f.place === p.value ? 'choice active' : 'choice'} aria-pressed={f.place === p.value}
              onClick={() => setF({ ...f, place: p.value })}>
              <span aria-hidden>{p.icon}</span> {t(p.label)}
            </button>
          ))}
        </div>
        {f.place !== 'Gym' && (
          <label className="check">
            <input type="checkbox" checked={f.hasDumbbells} onChange={(e) => setF({ ...f, hasDumbbells: e.target.checked })} /> {t('Tôi có tạ đơn')}
          </label>
        )}
      </fieldset>

      <fieldset>
        <legend>{t('5. Bạn tập được những ngày nào?')}</legend>
        <div className="pill-row">
          {Array.from({ length: 7 }, (_, d) => (
            <button key={d} type="button" className={f.weekdays.includes(d) ? 'pill-btn active' : 'pill-btn'} aria-pressed={f.weekdays.includes(d)} onClick={() => toggleDay(d)}>
              {dayLabel(d, 'short')}
            </button>
          ))}
        </div>
        <small className="muted">{t('Khuyến nghị: tối thiểu 150 phút vận động vừa mỗi tuần và 2 buổi sức mạnh (WHO).')}</small>
      </fieldset>

      <fieldset>
        <legend>{t('6. Mỗi buổi tập bao lâu?')}</legend>
        <div className="pill-row">
          {MINUTES.map((m) => (
            <button key={m} type="button" className={f.minutes === m ? 'pill-btn active' : 'pill-btn'} aria-pressed={f.minutes === m} onClick={() => setF({ ...f, minutes: m })}>
              {m} {t('phút')}
            </button>
          ))}
        </div>
      </fieldset>

      {profile ? (
        <p className="muted small">
          ✔ {t('Dùng tuổi ({age}), cân nặng ({kg} kg) và tình trạng sức khỏe từ hồ sơ “{name}”.', { age: profile.assessment.age, kg: profile.weightKg, name: profile.name })}
        </p>
      ) : (
        <fieldset>
          <legend>{t('7. Thông tin cơ thể')}</legend>
          <div className="row wrap">
            <Field label={t('Cân nặng (kg)')} hint={t('Để ước tính calo')}><input inputMode="decimal" value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} /></Field>
            <Field label={t('Tuổi')} hint={t('Không bắt buộc')}><input inputMode="numeric" value={f.ageText} onChange={(e) => setF({ ...f, ageText: e.target.value })} /></Field>
          </div>
          <span className="muted small">{t('Bạn có vấn đề sức khỏe nào không?')}</span>
          <div className="pill-row">
            {CONDITIONS.map((c) => (
              <button key={c.value} type="button" className={f.conditions.includes(c.value) ? 'pill-btn active' : 'pill-btn'} aria-pressed={f.conditions.includes(c.value)}
                onClick={() => toggleCondition(c.value)}>
                {t(c.label)}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {error && <p className="form-error" role="alert">{tx(error)}</p>}
      <div className="form-actions">
        <button type="button" className="btn-ghost" onClick={onClose}>{t('Hủy bỏ')}</button>
        <button type="button" className="btn-primary" onClick={() => suggest(seed)}>{t('Gợi ý lịch tập →')}</button>
      </div>
    </div>
  )
}
