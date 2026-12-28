import { t, tx } from '../../i18n'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { Modal } from '../../components/Dialog'
import { Field } from '../../components/Form'
import { Select } from '../../components/Select'
import { DateInput } from '../../components/DateInput'
import { TimeInput } from '../../components/TimeInput'
import { addDays, parseDateKey, startOfWeek, toDateKey } from '../../lib/dates'
import { applyServerErrors } from '../../lib/forms'
import type { GoalDto, GoalPeriod } from './api'
import { PERIODS, TYPES, useCreateGoal, useUpdateGoal } from './queries'

/** "12,5" or "12.5" → 12.5; NaN when not a number. */
const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')))

const schema = z
  .object({
    type: z.enum(['Milestone', 'Target', 'Habit']),
    title: z.string().trim().min(1, 'Vui lòng nhập tiêu đề').max(200, 'Tối đa 200 ký tự'),
    why: z.string().max(1000, 'Tối đa 1000 ký tự'),
    unit: z.string().max(30, 'Tối đa 30 ký tự'),
    startValue: z.string(),
    targetValue: z.string(),
    isCumulative: z.boolean(),
    timesPerWeek: z.string(),
    period: z.enum(['Day', 'Week', 'Month', 'Year']),
    startDate: z.string().min(1, 'Chọn ngày bắt đầu'),
    dueDate: z.string().min(1, 'Chọn hạn hoàn thành'),
    description: z.string().max(4000, 'Tối đa 4000 ký tự'),
    plan: z.string().max(4000, 'Tối đa 4000 ký tự'),
    remind: z.boolean(),
    reminderTime: z.string(),
    steps: z
      .array(
        z.object({
          id: z.string().nullable(),
          title: z.string().trim().min(1, 'Nhập nội dung chặng').max(200, 'Tối đa 200 ký tự'),
          dueDate: z.string(),
          isDone: z.boolean(),
          result: z.string().nullable(),
        }),
      )
      .max(50, 'Tối đa 50 chặng'),
  })
  .superRefine((v, ctx) => {
    if (v.dueDate < v.startDate)
      ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'Hạn hoàn thành phải từ ngày bắt đầu trở đi' })
    if (v.remind && !v.reminderTime) ctx.addIssue({ code: 'custom', path: ['reminderTime'], message: 'Chọn giờ nhắc' })
    if (v.type === 'Target') {
      if (!v.unit.trim()) ctx.addIssue({ code: 'custom', path: ['unit'], message: 'Nhập đơn vị' })
      if (!Number.isFinite(num(v.startValue))) ctx.addIssue({ code: 'custom', path: ['startValue'], message: 'Nhập một con số' })
      if (!Number.isFinite(num(v.targetValue))) ctx.addIssue({ code: 'custom', path: ['targetValue'], message: 'Nhập một con số' })
      else if (num(v.targetValue) === num(v.startValue))
        ctx.addIssue({ code: 'custom', path: ['targetValue'], message: 'Đích phải khác điểm bắt đầu' })
    }
  })

type FormValues = z.infer<typeof schema>

/** Default due date for a period: today / Sunday of this week / end of this month / end of this year. */
function dueFor(period: GoalPeriod, from = new Date()) {
  if (period === 'Day') return toDateKey(from)
  if (period === 'Week') return toDateKey(addDays(startOfWeek(from), 6))
  if (period === 'Month') return toDateKey(new Date(from.getFullYear(), from.getMonth() + 1, 0))
  return toDateKey(new Date(from.getFullYear(), 11, 31))
}

function defaults(goal: GoalDto | null): FormValues {
  if (!goal)
    return {
      type: 'Milestone',
      title: '',
      why: '',
      unit: '',
      startValue: '0',
      targetValue: '',
      isCumulative: true,
      timesPerWeek: '3',
      period: 'Month',
      startDate: toDateKey(new Date()),
      dueDate: dueFor('Month'),
      description: '',
      plan: '',
      remind: true,
      reminderTime: '08:00',
      steps: [],
    }
  return {
    type: goal.type,
    title: goal.title,
    why: goal.why ?? '',
    unit: goal.unit ?? '',
    startValue: goal.startValue?.toString() ?? '0',
    targetValue: goal.targetValue?.toString() ?? '',
    isCumulative: goal.isCumulative,
    timesPerWeek: (goal.timesPerWeek ?? 3).toString(),
    period: goal.period,
    startDate: goal.startDate,
    dueDate: goal.dueDate,
    description: goal.description ?? '',
    plan: goal.plan ?? '',
    remind: !!goal.reminderTime,
    reminderTime: goal.reminderTime?.slice(0, 5) ?? '08:00',
    steps: goal.steps.map((s) => ({ id: s.id, title: s.title, dueDate: s.dueDate ?? '', isDone: s.isDone, result: s.result })),
  }
}

export type GoalFormMode = { kind: 'create' } | { kind: 'edit'; goal: GoalDto }

export function GoalFormDialog({ mode, onClose }: { mode: GoalFormMode | null; onClose: () => void }) {
  return (
    <Modal open={!!mode} title={mode?.kind === 'edit' ? t('Sửa mục tiêu') : t('Mục tiêu mới')} onClose={onClose}>
      {mode && <GoalForm key={mode.kind === 'edit' ? mode.goal.id : 'new'} goal={mode.kind === 'edit' ? mode.goal : null} onClose={onClose} />}
    </Modal>
  )
}

function GoalForm({ goal, onClose }: { goal: GoalDto | null; onClose: () => void }) {
  const create = useCreateGoal()
  const update = useUpdateGoal()
  const [formError, setFormError] = useState('')
  const [newStep, setNewStep] = useState('')
  const { register, handleSubmit, setError, setValue, getValues, control, formState } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults(goal),
  })
  const steps = useFieldArray({ control, name: 'steps' })
  const remind = useWatch({ control, name: 'remind' })
  const startDate = useWatch({ control, name: 'startDate' })
  const type = useWatch({ control, name: 'type' })
  const errors = formState.errors

  const addStep = () => {
    const title = newStep.trim()
    if (!title) return
    steps.append({ id: null, title, dueDate: '', isDone: false, result: null }, { shouldFocus: false })
    setNewStep('')
  }

  const onSubmit = handleSubmit(async (v) => {
    setFormError('')
    const target = v.type === 'Target'
    const body = {
      type: v.type,
      title: v.title.trim(),
      why: v.why.trim() || null,
      unit: target ? v.unit.trim() : null,
      startValue: target ? num(v.startValue) : null,
      targetValue: target ? num(v.targetValue) : null,
      isCumulative: v.isCumulative,
      timesPerWeek: v.type === 'Habit' ? Number(v.timesPerWeek) : null,
      period: v.period,
      startDate: v.startDate,
      dueDate: v.dueDate,
      description: v.description.trim() || null,
      plan: v.plan.trim() || null,
      reminderTime: v.remind ? `${v.reminderTime}:00` : null,
      steps: v.steps.map((s) => ({ id: s.id, title: s.title.trim(), dueDate: s.dueDate || null, isDone: s.isDone, result: s.result })),
    }
    try {
      if (goal) await update.mutateAsync({ id: goal.id, body })
      else await create.mutateAsync(body)
      onClose()
    } catch (e) {
      setFormError(applyServerErrors(e, setError))
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate className="form-grid goal-form">
      <fieldset className="fieldset span-all">
        <legend>{t('Theo dõi bằng cách nào?')}</legend>
        <div className="type-picker" role="radiogroup">
          {TYPES.map((x) => (
            <label key={x.value} className="type-option">
              <input type="radio" value={x.value} {...register('type')} />
              <span>
                <strong>
                  <span aria-hidden>{x.icon}</span> {t(x.label)}
                </strong>
                <small>{t(x.hint)}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="span-all">
        <Field label={t('Bạn muốn đạt được điều gì?')} error={errors.title?.message}>
          <input autoFocus maxLength={200} placeholder={t('VD: Chạy bộ 10km, Đọc 12 cuốn sách…')} {...register('title')} />
        </Field>
      </div>

      {type === 'Target' && (
        <fieldset className="fieldset span-all">
          <legend>{t('Con số cần đạt')}</legend>
          <div className="target-fields">
            <Field label={t('Bắt đầu từ')} error={errors.startValue?.message}>
              <input inputMode="decimal" {...register('startValue')} />
            </Field>
            <Field label={t('Đích')} error={errors.targetValue?.message}>
              <input inputMode="decimal" placeholder="100" {...register('targetValue')} />
            </Field>
            <Field label={t('Đơn vị')} error={errors.unit?.message}>
              <input maxLength={30} placeholder={t('km, kg, cuốn…')} {...register('unit')} />
            </Field>
          </div>
          <Controller
            control={control}
            name="isCumulative"
            render={({ field }) => (
              <div className="row wrap" role="radiogroup">
                <label className="check">
                  <input type="radio" checked={field.value} onChange={() => field.onChange(true)} />
                  {t('Cộng dồn mỗi lần ghi (VD: km đã chạy)')}
                </label>
                <label className="check">
                  <input type="radio" checked={!field.value} onChange={() => field.onChange(false)} />
                  {t('Ghi số đo hiện tại (VD: cân nặng)')}
                </label>
              </div>
            )}
          />
        </fieldset>
      )}

      {type === 'Habit' && (
        <div className="span-all">
          <Field label={t('Số ngày mỗi tuần')}>
            <Select {...register('timesPerWeek')}>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n === 7 ? t('Mỗi ngày') : t('{n} ngày / tuần', { n })}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}

      <fieldset className="fieldset span-all">
        <legend>{t('Thời hạn')}</legend>
        <div className="period-picker" role="radiogroup">
          {PERIODS.map((p) => (
            <label key={p.value} className={`period-option period-${p.value.toLowerCase()}`}>
              <input
                type="radio"
                value={p.value}
                {...register('period', { onChange: (e) => setValue('dueDate', dueFor(e.target.value as GoalPeriod, parseDateKey(getValues('startDate')) ?? new Date())) })}
              />
              <span>
                <span aria-hidden>{p.icon}</span> {t(p.label)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Field label={t('Bắt đầu')} error={errors.startDate?.message}>
        <Controller control={control} name="startDate" render={({ field }) => <DateInput value={field.value} onChange={field.onChange} />} />
      </Field>
      <Field label={t('Hạn hoàn thành')} error={errors.dueDate?.message}>
        <Controller control={control} name="dueDate" render={({ field }) => <DateInput min={startDate} value={field.value} onChange={field.onChange} />} />
      </Field>

      <div className="field span-all">
        <span>{t('Vì sao điều này quan trọng với bạn?')}</span>
        <textarea rows={2} maxLength={1000} placeholder={t('Lý do sẽ được nhắc lại mỗi khi bạn mở mục tiêu. VD: Để khỏe mạnh chơi với con.')} {...register('why')} />
        {errors.why && <small className="field-error">{tx(errors.why.message ?? '')}</small>}
      </div>
      <div className="field span-all">
        <span>{t('Chi tiết mục tiêu: cần làm gì, đạt kết quả ra sao?')}</span>
        <textarea rows={3} maxLength={4000} placeholder={t('Mô tả cụ thể, đo lường được. VD: Chạy liền 10km dưới 60 phút.')} {...register('description')} />
        {errors.description && <small className="field-error">{tx(errors.description.message ?? '')}</small>}
      </div>
      <div className="field span-all">
        <span>{t('Cách để hoàn thành')}</span>
        <textarea rows={3} maxLength={4000} placeholder={t('Kế hoạch, thói quen, nguồn lực cần có… VD: Chạy 3 buổi/tuần, tăng 1km mỗi tuần.')} {...register('plan')} />
        {errors.plan && <small className="field-error">{tx(errors.plan.message ?? '')}</small>}
      </div>

      <fieldset className="fieldset span-all">
        <legend>{type === 'Milestone' ? t('Các chặng nhỏ') : t('Các chặng nhỏ (không bắt buộc)')}</legend>
        {steps.fields.length === 0 && <p className="muted small">{t('Chia mục tiêu thành từng chặng nhỏ để dễ bắt đầu và theo dõi tiến độ.')}</p>}
        <ol className="step-editor">
          {steps.fields.map((f, i) => (
            <li key={f.id}>
              <span className="step-num">{i + 1}</span>
              <div className="grow">
                <input aria-label={t('Chặng {n}', { n: i + 1 })} maxLength={200} {...register(`steps.${i}.title`)} />
                {errors.steps?.[i]?.title && <small className="field-error">{tx(errors.steps[i].title.message ?? '')}</small>}
              </div>
              <Controller control={control} name={`steps.${i}.dueDate`} render={({ field }) => <DateInput optional aria-label={t('Hạn của chặng')} value={field.value ?? ''} onChange={field.onChange} />} />
              <button type="button" className="icon-btn" aria-label={t('Lên')} disabled={i === 0} onClick={() => steps.move(i, i - 1)}>↑</button>
              <button type="button" className="icon-btn" aria-label={t('Xuống')} disabled={i === steps.fields.length - 1} onClick={() => steps.move(i, i + 1)}>↓</button>
              <button type="button" className="icon-btn" aria-label={t('Xóa')} onClick={() => steps.remove(i)}>×</button>
            </li>
          ))}
        </ol>
        <div className="row-tight">
          <input
            className="input grow"
            maxLength={200}
            value={newStep}
            placeholder={t('Thêm chặng mới rồi nhấn Enter')}
            onChange={(e) => setNewStep(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addStep()
              }
            }}
          />
          <button type="button" className="btn-ghost" onClick={addStep} disabled={steps.fields.length >= 50}>
            {t('+ Thêm')}
          </button>
        </div>
        {errors.steps?.message && <small className="field-error">{tx(errors.steps.message)}</small>}
      </fieldset>

      <fieldset className="fieldset span-all">
        <legend>{t('Nhắc nhở')}</legend>
        <div className="row">
          <label className="check">
            <input type="checkbox" {...register('remind')} />
            {t('Nhắc tôi mỗi ngày lúc')}
          </label>
          <Controller control={control} name="reminderTime" render={({ field }) => <TimeInput disabled={!remind} aria-label={t('Giờ nhắc')} value={field.value} onChange={field.onChange} />} />
        </div>
        {errors.reminderTime && <small className="field-error">{tx(errors.reminderTime.message ?? '')}</small>}
      </fieldset>

      {formError && <p className="form-error span-all" role="alert">{formError}</p>}
      <div className="form-actions">
        <button type="button" className="btn-ghost" onClick={onClose}>
          {t('Hủy bỏ')}
        </button>
        <button className="btn-primary" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? t('Đang lưu…') : goal ? t('Lưu thay đổi') : t('Tạo mục tiêu')}
        </button>
      </div>
    </form>
  )
}
