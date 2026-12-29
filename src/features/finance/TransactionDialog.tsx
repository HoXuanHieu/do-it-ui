import { t, tx } from '../../i18n'
import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { z } from 'zod'
import { ConfirmDialog, Modal } from '../../components/Dialog'
import { Field } from '../../components/Form'
import { DateInput } from '../../components/DateInput'
import { toDateKey } from '../../lib/dates'
import { JARS, type CategoryDto, type Jar, type TransactionDto, type TransactionType } from './api'
import { applyServerErrors } from '../../lib/forms'
import { formatAmountInput, parseAmount } from '../../lib/money'
import { AmountInput } from './components'
import { useCards, useCategories, useDeleteTransaction, useSaveTransaction } from './queries'
import { Select } from '../../components/Select'

export type TransactionDialogMode =
  | { kind: 'create'; type: TransactionType; date?: string }
  | { kind: 'edit'; tx: TransactionDto }

/** Largest amount safely representable as a JS number with 2 decimals (backend allows more). */
const MAX = 9_999_999_999_999

function makeSchema(currency: string, jarMode: boolean) {
  return z
    .object({
      type: z.enum(['Income', 'Expense']),
      amount: z.string(),
      categoryId: z.string().min(1, 'Chọn danh mục'),
      date: z.string().min(1, 'Chọn ngày'),
      jar: z.string(),
      cardId: z.string(), // '' = main account
      description: z.string().max(500, 'Tối đa 500 ký tự'),
      note: z.string().max(2000, 'Tối đa 2000 ký tự'),
    })
    .superRefine((v, ctx) => {
      const n = parseAmount(v.amount, currency)
      // BR-FI-001
      if (n == null || n <= 0 || n > MAX)
        ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Nhập số tiền lớn hơn 0 (tối đa 2 chữ số thập phân)' })
      if (jarMode && v.type === 'Expense' && !v.jar) ctx.addIssue({ code: 'custom', path: ['jar'], message: 'Chọn hũ' })
    })
}

type FormValues = z.infer<ReturnType<typeof makeSchema>>

export function TransactionDialog({
  mode,
  currency,
  jarMode,
  onClose,
}: {
  mode: TransactionDialogMode | null
  currency: string
  jarMode: boolean
  onClose: () => void
}) {
  if (mode?.kind === 'edit' && mode.tx.type === 'CardPayment') return <DeletePaymentDialog id={mode.tx.id} onClose={onClose} />
  const title =
    mode?.kind === 'edit' ? t('Sửa giao dịch') : mode?.type === 'Income' ? t('Thêm khoản thu') : t('Thêm khoản chi')
  return (
    <Modal open={!!mode} title={title} onClose={onClose}>
      {mode && (
        <TransactionForm
          key={mode.kind === 'edit' ? mode.tx.id : `${mode.type}-${mode.date ?? ''}`}
          mode={mode}
          currency={mode.kind === 'edit' ? mode.tx.currencyCode : currency}
          jarMode={jarMode}
          onClose={onClose}
        />
      )}
    </Modal>
  )
}

/** A card payment has nothing to edit: undo it, then pay again from the cards tab. */
function DeletePaymentDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const remove = useDeleteTransaction()
  return (
    <ConfirmDialog
      open
      title={t('Xóa khoản thanh toán thẻ?')}
      message={t('Số tiền này sẽ được cộng lại vào dư nợ của thẻ.')}
      busy={remove.isPending}
      onCancel={onClose}
      onConfirm={() => remove.mutate(id, { onSuccess: onClose })}
    />
  )
}

function TransactionForm({ mode, currency, jarMode, onClose }: { mode: TransactionDialogMode; currency: string; jarMode: boolean; onClose: () => void }) {
  const { data: categories = [] } = useCategories(true)
  const { data: cards = [] } = useCards()
  const save = useSaveTransaction()
  const remove = useDeleteTransaction()
  const [formError, setFormError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [todayKey] = useState(() => toDateKey(new Date()))

  const initial: FormValues =
    mode.kind === 'edit'
      ? {
          type: mode.tx.type as TransactionType, // card payments never reach this form
          amount: formatAmountInput(mode.tx.amount, currency),
          categoryId: mode.tx.categoryId ?? '',
          date: mode.tx.date,
          jar: mode.tx.jar ?? '',
          cardId: mode.tx.cardId ?? '',
          description: mode.tx.description ?? '',
          note: mode.tx.note ?? '',
        }
      : { type: mode.type, amount: '', categoryId: '', date: mode.date ?? todayKey, jar: '', cardId: cards.find((c) => c.isLastUsed && !c.isArchived)?.id ?? '', description: '', note: '' }

  const { register, handleSubmit, setError, setValue, control, formState } = useForm<FormValues>({
    resolver: zodResolver(makeSchema(currency, jarMode)),
    defaultValues: initial,
  })
  const type = useWatch({ control, name: 'type' })
  const currentCategory = mode.kind === 'edit' ? mode.tx.categoryId : null
  // Archived categories are hidden, except the one an edited transaction already uses.
  const options = categories.filter((c: CategoryDto) => c.type === type && (!c.isArchived || c.id === currentCategory))
  const currentCard = mode.kind === 'edit' ? mode.tx.cardId : null
  const cardOptions = cards.filter((c) => !c.isArchived || c.id === currentCard)

  const onSubmit = handleSubmit(async (v) => {
    setFormError('')
    try {
      await save.mutateAsync({
        id: mode.kind === 'edit' ? mode.tx.id : undefined,
        body: {
          type: v.type,
          amount: parseAmount(v.amount, currency)!,
          categoryId: v.categoryId,
          date: v.date,
          // Sent even outside jar mode so editing there keeps the jar already assigned.
          jar: v.type === 'Expense' ? (v.jar as Jar) || null : null,
          cardId: v.type === 'Expense' ? v.cardId || null : null,
          description: v.description.trim() || null,
          note: v.note.trim() || null,
        },
      })
      onClose()
    } catch (e) {
      setFormError(applyServerErrors(e, setError))
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate className="form-grid tx-form">
      <div className="segmented span-all type-toggle" role="radiogroup" aria-label={t('Loại giao dịch')}>
        {(['Expense', 'Income'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={type === k}
            // Income/expense is fixed once created; only other fields are editable.
            disabled={mode.kind === 'edit'}
            className={type === k ? `active ${k === 'Income' ? 'income' : 'expense'}` : undefined}
            onClick={() => {
              setValue('type', k)
              setValue('categoryId', '')
            }}
          >
            {k === 'Expense' ? t('Khoản chi') : t('Khoản thu')}
          </button>
        ))}
      </div>

      <Field label={t('Số tiền')} error={formState.errors.amount?.message}>
        <AmountInput currency={currency} autoFocus placeholder="0" {...register('amount')} />
      </Field>
      <Field label={t('Ngày')} error={formState.errors.date?.message}>
        <Controller control={control} name="date" render={({ field }) => <DateInput value={field.value} onChange={field.onChange} />} />
      </Field>

      <Field label={t('Danh mục')} error={formState.errors.categoryId?.message}>
        <Select {...register('categoryId')}>
          <option value="">{t('— Chọn danh mục —')}</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {tx(c.name)}
              {c.isArchived ? ` (${t('đã lưu trữ')})` : ''}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('Mô tả')} error={formState.errors.description?.message}>
        <input maxLength={500} placeholder={t('VD: Ăn trưa, Grab…')} {...register('description')} />
      </Field>

      {type === 'Expense' && (
        <Field label={t('Nguồn tiền')} error={formState.errors.cardId?.message}>
          <Select {...register('cardId')}>
            <option value="">{t('Tài khoản chính')}</option>
            {cardOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.isArchived ? ` (${t('đã lưu trữ')})` : ''}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {jarMode && type === 'Expense' && (
        <Field label={t('Hũ')} error={formState.errors.jar?.message}>
          <Select {...register('jar')}>
            <option value="">{t('— Chọn hũ —')}</option>
            {Object.entries(JARS).map(([value, j]) => (
              <option key={value} value={value}>{t(j.label)}</option>
            ))}
          </Select>
        </Field>
      )}

      <div className="field span-all">
        <span>{t('Ghi chú')}</span>
        <textarea rows={2} maxLength={2000} {...register('note')} />
        {formState.errors.note && <small className="field-error">{tx(formState.errors.note.message ?? '')}</small>}
      </div>

      {formError && <p className="form-error span-all" role="alert">{formError}</p>}
      <div className="form-actions">
        {mode.kind === 'edit' && (
          <button type="button" className="btn-ghost danger" onClick={() => setConfirming(true)}>
            {t('Xóa')}
          </button>
        )}
        <span className="spacer" />
        <button type="button" className="btn-ghost" onClick={onClose}>
          {t('Hủy bỏ')}
        </button>
        <button className="btn-primary" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? t('Đang lưu…') : t('Lưu')}
        </button>
      </div>

      {mode.kind === 'edit' && (
        <ConfirmDialog
          open={confirming}
          title={t('Xóa giao dịch?')}
          message={t('Giao dịch sẽ bị xóa khỏi lịch sử và các báo cáo.')}
          busy={remove.isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={() =>
            remove.mutate(mode.tx.id, {
              onSuccess: () => {
                setConfirming(false)
                onClose()
              },
            })
          }
        />
      )}
    </form>
  )
}
