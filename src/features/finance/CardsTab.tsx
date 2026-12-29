import { t } from '../../i18n'
import { useState } from 'react'
import { DateInput } from '../../components/DateInput'
import { ConfirmDialog, Modal } from '../../components/Dialog'
import { Field } from '../../components/Form'
import { Select } from '../../components/Select'
import { ApiError } from '../../lib/api'
import { toDateKey } from '../../lib/dates'
import { applyServerErrors } from '../../lib/forms'
import { formatAmountInput, formatMoney, parseAmount } from '../../lib/money'
import { usePreferences } from '../account/queries'
import type { CardDto, TransactionDto } from './api'
import { AmountInput } from './components'
import { useCards, useDeleteCard, usePayCard, useSaveCard, useTransactions } from './queries'
import { TransactionDialog } from './TransactionDialog'
import { PAGE_SIZE, Pager, TransactionGroups } from './TransactionsTab'

/** Credit cards (name only): expenses paid by card add up here until they are paid off. */
export function CardsTab({ jarMode }: { jarMode: boolean }) {
  const currency = usePreferences().data?.currency ?? 'VND'
  const { data = [], isPending, isError } = useCards()
  const [editing, setEditing] = useState<CardDto | 'new' | null>(null)
  const [paying, setPaying] = useState<CardDto | null>(null)
  const [deleting, setDeleting] = useState<CardDto | null>(null)
  const [historyId, setHistoryId] = useState<string | null>(null)
  const remove = useDeleteCard()
  // A deleted card comes back into view if undoing a payment leaves it with a balance again.
  const cards = data.filter((c) => !c.isArchived || c.outstanding > 0)
  const history = cards.find((c) => c.id === historyId)

  return (
    <div className="stack-lg">
      <section className="card">
        <div className="row-between">
          <h2>{t('Thẻ tín dụng')}</h2>
          <button className="btn-ghost" onClick={() => setEditing('new')}>{t('+ Thêm thẻ')}</button>
        </div>
        <p className="muted">{t('Khoản chi bằng thẻ đã được tính vào tổng chi lúc mua, nên thanh toán thẻ không bị trừ thêm lần nữa.')}</p>
        {isPending && <p className="muted">{t('Đang tải…')}</p>}
        {isError && <p className="form-error">{t('Không tải được thẻ.')}</p>}
        {!isPending && !isError && cards.length === 0 && (
          <p className="muted">{t('Chưa có thẻ nào. Thêm thẻ để chọn làm nguồn tiền khi ghi khoản chi.')}</p>
        )}
        <ul className="cat-list">
          {cards.map((c) => (
            <li key={c.id}>
              <span className="grow">
                <strong>{c.name}</strong>
                {c.isArchived && <small className="muted"> · {t('đã lưu trữ')}</small>}
                <br />
                <small className="muted">{[t('Dư nợ: {amount}', { amount: formatMoney(c.outstanding, currency) }), c.statementDay && t('Sao kê ngày {day}', { day: c.statementDay })].filter(Boolean).join(' · ')}</small>
              </span>
              {c.outstanding > 0 && <button className="btn-primary" onClick={() => setPaying(c)}>{t('Thanh toán')}</button>}
              <button className="btn-link" aria-expanded={c.id === historyId} onClick={() => setHistoryId(c.id === historyId ? null : c.id)}>{t('Lịch sử')}</button>
              {!c.isArchived && <button className="btn-link" onClick={() => setEditing(c)}>{t('Sửa')}</button>}
              {!c.isArchived && c.outstanding <= 0 && <button className="btn-link danger" onClick={() => setDeleting(c)}>{t('Xóa')}</button>}
            </li>
          ))}
        </ul>
      </section>

      {history && <CardHistory key={history.id} card={history} jarMode={jarMode} />}

      <Modal open={!!editing} title={editing === 'new' ? t('Thêm thẻ') : t('Sửa thẻ')} onClose={() => setEditing(null)} size="sm">
        {editing && <CardForm card={editing === 'new' ? null : editing} currency={editing === 'new' ? currency : editing.currencyCode} onDone={() => setEditing(null)} />}
      </Modal>
      <Modal open={!!paying} title={t('Thanh toán thẻ {name}', { name: paying?.name ?? '' })} onClose={() => setPaying(null)} size="sm">
        {paying && <PayForm card={paying} currency={currency} onDone={() => setPaying(null)} />}
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        title={t('Xóa thẻ?')}
        message={remove.error
          ? <span className="form-error" role="alert">{remove.error instanceof ApiError && remove.error.status === 409 ? t('Thẻ vẫn còn dư nợ (có thể ở loại tiền tệ khác). Hãy thanh toán hết trước khi xóa.') : applyServerErrors(remove.error)}</span>
          : t('“{name}” sẽ không còn chọn được cho khoản chi mới. Lịch sử giao dịch vẫn được giữ.', { name: deleting?.name ?? '' })}
        busy={remove.isPending}
        onCancel={() => { remove.reset(); setDeleting(null) }}
        onConfirm={() => remove.mutate(deleting!.id, { onSuccess: () => setDeleting(null) })}
      />
    </div>
  )
}

/** Everything behind the outstanding balance: card expenses, payments and the opening balance. */
function CardHistory({ card, jarMode }: { card: CardDto; jarMode: boolean }) {
  const [page, setPage] = useState(1)
  const [opened, setOpened] = useState<TransactionDto | null>(null)
  const list = useTransactions({ cardId: card.id, page, pageSize: PAGE_SIZE })
  const opening = t('Dư nợ khi thêm thẻ: {amount}', { amount: formatMoney(card.openingBalance, card.currencyCode) })

  return (
    <>
      <section className="card list-card">
        <h2 className="pad">{t('Lịch sử thẻ {name}', { name: card.name })}</h2>
        {list.isPending && <p className="muted pad">{t('Đang tải…')}</p>}
        {list.isError && <p className="form-error pad">{t('Không tải được giao dịch.')}</p>}
        {list.data?.totalCount === 0 && <p className="muted pad">{t('Chưa có khoản chi hay lần thanh toán nào bằng thẻ này.')}</p>}
        <TransactionGroups items={list.data?.items ?? []} jarMode={jarMode} onOpen={setOpened} />
        {card.openingBalance > 0 && <p className="muted pad">{opening}</p>}
      </section>
      <Pager page={page} total={list.data?.totalCount ?? 0} onChange={setPage} />
      <TransactionDialog mode={opened && { kind: 'edit', tx: opened }} currency={card.currencyCode} jarMode={jarMode} onClose={() => setOpened(null)} />
    </>
  )
}

function CardForm({ card, currency, onDone }: { card: CardDto | null; currency: string; onDone: () => void }) {
  const save = useSaveCard()
  const [name, setName] = useState(card?.name ?? '')
  const [opening, setOpening] = useState(() => (card?.openingBalance ? formatAmountInput(card.openingBalance, currency) : ''))
  const [day, setDay] = useState(String(card?.statementDay ?? ''))
  const [error, setError] = useState('')

  async function submit() {
    if (!name.trim()) return setError(t('Vui lòng nhập tên thẻ'))
    setError('')
    try {
      await save.mutateAsync({
        id: card?.id,
        body: { name: name.trim(), openingBalance: parseAmount(opening, currency) ?? 0, statementDay: day ? Number(day) : null },
      })
      onDone()
    } catch (err) {
      setError(applyServerErrors(err))
    }
  }

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Field label={t('Tên thẻ')} hint={t('Chỉ đặt tên để phân biệt, không nhập số thẻ.')}>
        <input autoFocus maxLength={50} placeholder={t('VD: Thẻ Visa chính')} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t('Dư nợ khi thêm thẻ')} hint={t('Số tiền thẻ đang nợ sẵn, không tính vào tổng chi.')}>
        <AmountInput currency={currency} placeholder="0" value={opening} onChange={(e) => setOpening(e.target.value)} />
      </Field>
      <Field label={t('Ngày sao kê hằng tháng')} hint={t('Nhắc thanh toán trước 3 ngày nếu thẻ còn dư nợ.')}>
        <Select value={day} onChange={(e) => setDay(e.target.value)}>
          <option value="">{t('Không nhắc')}</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i} value={i + 1}>{t('Ngày {day}', { day: i + 1 })}</option>
          ))}
        </Select>
      </Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="btn-ghost" onClick={onDone}>{t('Hủy bỏ')}</button>
        <button className="btn-primary" disabled={save.isPending}>{save.isPending ? t('Đang lưu…') : t('Lưu')}</button>
      </div>
    </form>
  )
}

function PayForm({ card, currency, onDone }: { card: CardDto; currency: string; onDone: () => void }) {
  const pay = usePayCard()
  const [amount, setAmount] = useState(() => formatAmountInput(card.outstanding, currency))
  const [date, setDate] = useState(() => toDateKey(new Date()))
  const [error, setError] = useState('')

  async function submit() {
    const n = parseAmount(amount, currency)
    if (n == null || n <= 0) return setError(t('Số tiền phải lớn hơn 0.'))
    setError('')
    try {
      await pay.mutateAsync({ id: card.id, amount: n, date })
      onDone()
    } catch (err) {
      setError(applyServerErrors(err))
    }
  }

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <p className="muted">{t('Dư nợ: {amount}', { amount: formatMoney(card.outstanding, currency) })}</p>
      <Field label={t('Số tiền')} error={error}>
        <AmountInput currency={currency} autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label={t('Ngày')}>
        <DateInput value={date} onChange={setDate} />
      </Field>
      <div className="modal-actions">
        <button type="button" className="btn-ghost" onClick={onDone}>{t('Hủy bỏ')}</button>
        <button className="btn-primary" disabled={pay.isPending || !date}>{pay.isPending ? t('Đang lưu…') : t('Thanh toán')}</button>
      </div>
    </form>
  )
}
