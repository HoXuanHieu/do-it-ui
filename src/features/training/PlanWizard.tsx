import { locale, t, tx, type Key } from '../../i18n'
import { useState } from 'react'
import { Modal } from '../../components/Dialog'
import { Field } from '../../components/Form'
import { Select } from '../../components/Select'
import { applyServerErrors } from '../../lib/forms'
import type { BodySex, HealthCondition, HealthGoal, HealthProfileDto } from '../health/api'
import { CONDITIONS, parseNum, useHealthProfiles } from '../health/queries'
import type { BodyShape, MuscleFocus, PlanDay, TrainingGoal, TrainingPlanDto } from './api'
import { byKey, generatePlan, maleShapeArt, SHAPES_BY_SEX, suitable, type PlanAnswers } from './library'
import { FEMALE_SHAPE_IMG, MALE_SHAPE_IMG } from './shapeImages'
import { ItemList } from './parts'
import { dayLabel, DEFAULT_KG } from './ui'
import { GOALS, LEVELS, MINUTES, MUSCLES, PLACES, SHAPES, useSavePlan } from './queries'

const FROM_HEALTH_GOAL: Record<HealthGoal, TrainingGoal> = { LoseWeight: 'LoseFat', GainWeight: 'BuildMuscle', Fitness: 'Endurance', Maintain: 'General' }
const DEFAULT_SHAPE: Record<BodySex, BodyShape> = { Female: 'Hourglass', Male: 'Rectangle' }
/** Keeps the shape when it exists for that sex, else that sex's default. */
const fitShape = (sex: BodySex, shape: BodyShape) => (SHAPES_BY_SEX[sex].includes(shape) ? shape : DEFAULT_SHAPE[sex])
const DEFAULT_DAYS = { Beginner: [0, 2, 4], Intermediate: [0, 1, 3, 5], Advanced: [0, 1, 2, 4, 5] }

interface Form extends PlanAnswers {
  sex: BodySex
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
    name: plan.name, profileId: plan.profileId ?? '', goals: plan.goals, sex: plan.sex ?? 'Female', shape: plan.shape ?? DEFAULT_SHAPE[plan.sex ?? 'Female'], muscleFocus: plan.muscleFocus ?? [], level: plan.level, place: plan.place, minutes: plan.minutesPerSession,
    weekdays: plan.days.map((d) => d.weekday), conditions: plan.conditions, weight: plan.weightKg == null ? '' : String(plan.weightKg), ageText: '', age: null,
    hasDumbbells: plan.days.some((d) => d.items.some((i) => byKey(i.key)?.equipment === 'dumbbell')),
  } : {
    name: '', profileId: '', goals: ['General'], sex: 'Female', shape: DEFAULT_SHAPE.Female, muscleFocus: [], level: 'Beginner', place: 'Home', hasDumbbells: false, minutes: 30,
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
    setF({ ...f, profileId: id, ...(p ? { sex: p.sex, shape: fitShape(p.sex, f.shape) } : {}), ...(p && !plan ? { goals: [FROM_HEALTH_GOAL[p.goal]], name: f.name || t('Kế hoạch của {name}', { name: p.name }) } : {}) })
  }

  const sex = profile?.sex ?? f.sex
  const shapeImg = sex === 'Female' ? FEMALE_SHAPE_IMG : MALE_SHAPE_IMG
  const setSex = (x: BodySex) => setF({ ...f, sex: x, shape: fitShape(x, f.shape) })
  const toggleDay = (d: number) => setF({ ...f, weekdays: f.weekdays.includes(d) ? f.weekdays.filter((x) => x !== d) : [...f.weekdays, d] })
  // at least one goal stays selected
  const toggleGoal = (g: TrainingGoal) =>
    setF({ ...f, goals: f.goals.includes(g) ? (f.goals.length > 1 ? f.goals.filter((x) => x !== g) : f.goals) : [...f.goals, g] })
  const focus = f.muscleFocus ?? []
  const toggleMuscle = (m: MuscleFocus) => setF({ ...f, muscleFocus: focus.includes(m) ? focus.filter((x) => x !== m) : [...focus, m] })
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
          name: f.name.trim(), profileId: f.profileId || null, goals: f.goals, sex, shape: f.shape, muscleFocus: focus, level: f.level, place: f.place, minutesPerSession: f.minutes,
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

  // numbered as shown: the sex question only appears without a linked profile
  const questions: Key[] = ['Liên kết hồ sơ sức khỏe', ...(profile ? [] : ['Giới tính của bạn?'] as Key[]), 'Dáng người hiện tại của bạn?',
    'Mục tiêu tập luyện của bạn là gì? (chọn một hoặc nhiều)', 'Trình độ hiện tại?', 'Bạn tập ở đâu?', 'Bạn muốn ưu tiên nhóm cơ nào? (chọn một hoặc nhiều)', 'Bạn tập được những ngày nào?', 'Mỗi buổi tập bao lâu?', 'Thông tin cơ thể']
  const num = (k: Key) => `${questions.indexOf(k) + 1}. ${t(k)}`
  return (
    <div className="stack wizard">
      <p className="muted">{t('Trả lời vài câu hỏi để DO-IT gợi ý lịch tập phù hợp với bạn.')}</p>

      <Field label={num('Liên kết hồ sơ sức khỏe')} hint={t('Buổi tập hoàn thành sẽ được tính vào calo tiêu hao của hồ sơ này.')}>
        <Select value={f.profileId} onChange={(e) => linkProfile(e.target.value)}>
          <option value="">{t('Không liên kết')}</option>
          {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>

      {!profile && (
        <fieldset>
          <legend>{num('Giới tính của bạn?')}</legend>
          <div className="pill-row">
            {(['Female', 'Male'] as const).map((x) => (
              <button key={x} type="button" className={f.sex === x ? 'pill-btn active' : 'pill-btn'} aria-pressed={f.sex === x} onClick={() => setSex(x)}>
                {x === 'Female' ? t('Nữ') : t('Nam')}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend>{num('Dáng người hiện tại của bạn?')}</legend>
        <div className="choice-grid shape-grid">
          {SHAPES_BY_SEX[sex].map((sh, i) => (
            <button key={sh} type="button" className={f.shape === sh ? 'choice shape-card active' : 'choice shape-card'} aria-pressed={f.shape === sh}
              onClick={() => setF({ ...f, shape: sh })}>
              {shapeImg[sh] ? (
                <span className="shape-art shape-photo" aria-hidden>
                  <img src={shapeImg[sh]!.body} alt="" className="shape-body" />
                  <img src={shapeImg[sh]!.icon} alt="" className="shape-icon" />
                </span>
              ) : (
                <svg viewBox="0 0 100 240" className="shape-art" aria-hidden>
                  {maleShapeArt(sh, i).map((p, j) => <path key={j} d={p.d} fill={p.fill} stroke={p.stroke} strokeWidth={p.sw} strokeLinecap="round" />)}
                </svg>
              )}
              <strong>{t(SHAPES[sh].label)}</strong><small className="muted">{t(SHAPES[sh].hint)}</small>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>{num('Mục tiêu tập luyện của bạn là gì? (chọn một hoặc nhiều)')}</legend>
        <div className="choice-grid">
          {GOALS.map((g) => (
            <button key={g.value} type="button" className={f.goals.includes(g.value) ? 'choice active' : 'choice'} aria-pressed={f.goals.includes(g.value)}
              onClick={() => toggleGoal(g.value)}>
              <span aria-hidden>{g.icon}</span> {t(g.label)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>{num('Trình độ hiện tại?')}</legend>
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
        <legend>{num('Bạn tập ở đâu?')}</legend>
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
        <legend>{num('Bạn muốn ưu tiên nhóm cơ nào? (chọn một hoặc nhiều)')}</legend>
        <div className="pill-row">
          <button type="button" className={!focus.length ? 'pill-btn active' : 'pill-btn'} aria-pressed={!focus.length} onClick={() => setF({ ...f, muscleFocus: [] })}>
            {t('Tất cả như nhau')}
          </button>
          {MUSCLES.map((m) => (
            <button key={m.value} type="button" className={focus.includes(m.value) ? 'pill-btn active' : 'pill-btn'} aria-pressed={focus.includes(m.value)}
              onClick={() => toggleMuscle(m.value)}>
              {t(m.label)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend>{num('Bạn tập được những ngày nào?')}</legend>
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
        <legend>{num('Mỗi buổi tập bao lâu?')}</legend>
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
          <legend>{num('Thông tin cơ thể')}</legend>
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
