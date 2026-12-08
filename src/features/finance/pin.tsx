import { t } from '../../i18n'
import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Modal } from '../../components/Dialog'
import { Field, PasswordInput } from '../../components/Form'
import { ApiError } from '../../lib/api'
import { applyServerErrors } from '../../lib/forms'
import { authApi } from '../auth/api'
import { useAuth } from '../auth/AuthContext'

/*
 * Finance PIN lock (in memory only: a reload or a new browser tab asks again).
 * - Leaving every finance view for more than IDLE_MS locks it.
 * - Hiding the page (other browser tab) or the window losing focus (other app/browser) for more than IDLE_MS locks it on return.
 */
const IDLE_MS = 5 * 60_000
let unlockedFor: string | null = null // user id, so another account on this tab never inherits the unlock
let mounted = 0
let leftAt = 0
let awayAt = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((f) => f())
const subscribe = (f: () => void) => (listeners.add(f), () => listeners.delete(f))

function lockFinance() {
  if (unlockedFor === null) return
  unlockedFor = null
  emit()
}
const goAway = () => {
  awayAt ||= Date.now()
}
const comeBack = () => {
  if (awayAt && Date.now() - awayAt > IDLE_MS) lockFinance()
  awayAt = 0
}
document.addEventListener('visibilitychange', () => (document.hidden ? goAway() : comeBack()))
window.addEventListener('blur', goAway)
window.addEventListener('focus', comeBack)

/** True while the current user has unlocked finance. Each caller counts as a "finance view" for the idle timer. */
function useFinanceUnlocked() {
  const userId = useAuth().user?.id ?? null
  useEffect(() => {
    if (mounted === 0 && leftAt && Date.now() - leftAt > IDLE_MS) lockFinance()
    mounted++
    return () => {
      if (--mounted === 0) leftAt = Date.now()
    }
  }, [])
  return useSyncExternalStore(subscribe, () => userId !== null && unlockedFor === userId)
}

const pinKey = ['finance-pin'] as const
const usePinStatus = () => useQuery({ queryKey: pinKey, queryFn: authApi.financePinStatus, staleTime: 0 })

/** Full-page gate: the page stays visible but blurred and inert under the PIN pad. */
export function FinanceGate({ children }: { children: ReactNode }) {
  if (useFinanceUnlocked()) return children
  return (
    <div className="pin-locked">
      <div className="pin-blur" inert aria-hidden>
        {children}
      </div>
      <div className="pin-overlay">
        <section className="card pin-card">
          <PinPanel />
        </section>
      </div>
    </div>
  )
}

/** Dashboard widget wrapper: blurred until unlocked; unlocking here unlocks every finance view. */
export function FinanceBlur({ children }: { children: ReactNode }) {
  const unlocked = useFinanceUnlocked()
  const [open, setOpen] = useState(false)
  if (unlocked) return children
  return (
    <div className="pin-locked compact">
      <div className="pin-blur" inert aria-hidden>
        {children}
      </div>
      <div className="pin-overlay">
        <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
          🔒 {t('Mở khóa')}
        </button>
      </div>
      <Modal open={open} title={t('Mã PIN tài chính')} size="sm" onClose={() => setOpen(false)}>
        {open && <PinPanel />}
      </Modal>
    </div>
  )
}

function PinPanel() {
  const { data, isPending, isError } = usePinStatus()
  if (isPending) return <p className="muted">{t('Đang tải…')}</p>
  if (isError) return <p className="form-error">{t('Đã có lỗi xảy ra, vui lòng thử lại.')}</p>
  if (!data.hasPin) return <SettingsTip title={t('Bạn chưa tạo mã PIN.')} text={t('Vào Cài đặt › Tài khoản để tạo mã PIN tài chính.')} />
  if (data.locked)
    return <SettingsTip title={t('Mã PIN đã bị khóa')} text={t('Bạn đã nhập sai mã PIN quá nhiều lần. Vào Cài đặt › Tài khoản để đặt mã PIN mới.')} />
  return <PinPad />
}

/** Creating / changing the PIN only happens in Settings (it needs the account password). */
function SettingsTip({ title, text }: { title: string; text: string }) {
  return (
    <div className="stack pin-form">
      <span className="pin-icon" aria-hidden>🔒</span>
      <h2>{title}</h2>
      <p className="muted">{text}</p>
      <Link to="/settings?tab=account" className="btn-primary">
        {t('Đi đến Cài đặt')}
      </Link>
    </div>
  )
}

function useUnlock() {
  const userId = useAuth().user?.id ?? null
  return () => {
    unlockedFor = userId
    emit()
  }
}

function PinInput(props: { value: string; onChange: (v: string) => void; autoFocus?: boolean; autoComplete?: string }) {
  return (
    <input
      className="pin-input"
      type="password"
      inputMode="numeric"
      pattern="\d{6}"
      maxLength={6}
      autoComplete={props.autoComplete ?? 'off'}
      autoFocus={props.autoFocus}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
    />
  )
}

/** Phone-style lock screen: 6 boxes over an invisible numeric input (phones show their number pad). Submits on the 6th digit. */
function PinPad() {
  const unlock = useUnlock()
  const queryClient = useQueryClient()
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [fails, setFails] = useState(0)
  const busy = pin.length === 6 // verifying; reset to '' on failure

  const type = (value: string) => {
    const next = value.replace(/\D/g, '').slice(0, 6)
    setPin(next)
    if (next.length !== 6) return
    setError('')
    authApi.verifyFinancePin(next).then(unlock, async (e) => {
      setPin('')
      setFails((n) => n + 1)
      if (e instanceof ApiError && e.problem.code === 'pin_locked') await queryClient.invalidateQueries({ queryKey: pinKey })
      else setError(applyServerErrors(e))
    })
  }

  return (
    // A <form> so the Modal's initial-focus query finds the input.
    <form className="stack pin-form" noValidate onSubmit={(e) => e.preventDefault()}>
      <span className="pin-icon" aria-hidden>🔒</span>
      <h2>{t('Nhập mã PIN tài chính')}</h2>
      <label className="pin-entry">
        <span key={fails} className={`pin-boxes${fails ? ' shake' : ''}`} aria-hidden>
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className={i < pin.length ? 'filled' : i === pin.length ? 'active' : undefined} />
          ))}
        </span>
        <input
          className="pin-hidden"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          autoFocus
          readOnly={busy} // not disabled: keeps focus so the next try can be typed straight away
          aria-label={t('Mã PIN tài chính')}
          value={pin}
          onChange={(e) => type(e.target.value)}
        />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <p className="muted pin-tip">
        {t('Quên mã PIN? Đổi mã PIN trong Cài đặt › Tài khoản.')} <Link to="/settings?tab=account">{t('Đi đến Cài đặt')}</Link>
      </p>
    </form>
  )
}

/** Create / change the PIN; always requires the account password. Also used by Settings. */
export function SetPinForm({ onDone, onCancel }: { onDone?: () => void; onCancel?: () => void }) {
  const queryClient = useQueryClient()
  const [password, setPassword] = useState('')
  const [pin, setPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (pin.length !== 6) return setError(t('Mã PIN gồm đúng 6 chữ số.'))
    if (pin !== confirmPin) return setError(t('Mã PIN xác nhận không khớp.'))
    setBusy(true)
    setError('')
    try {
      await authApi.setFinancePin({ password, pin, confirmPin })
      await queryClient.invalidateQueries({ queryKey: pinKey })
      onDone?.()
    } catch (err) {
      setError(applyServerErrors(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack" noValidate onSubmit={onSubmit}>
      <Field label={t('Mật khẩu tài khoản')}>
        <PasswordInput autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label={t('Mã PIN mới (6 chữ số)')}>
        <PinInput value={pin} onChange={setPin} autoComplete="new-password" />
      </Field>
      <Field label={t('Xác nhận mã PIN')}>
        <PinInput value={confirmPin} onChange={setConfirmPin} autoComplete="new-password" />
      </Field>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        {onCancel && (
          <button type="button" className="btn-ghost" onClick={onCancel}>
            {t('Hủy bỏ')}
          </button>
        )}
        <button className="btn-primary" disabled={busy || !password}>
          {busy ? t('Đang lưu…') : t('Lưu mã PIN')}
        </button>
      </div>
    </form>
  )
}

/** Settings › Tài khoản card. */
export function FinancePinCard() {
  const { data } = usePinStatus()
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(false)
  const label = data?.hasPin ? t('Đổi mã PIN') : t('Tạo mã PIN')
  return (
    <section className="card">
      <div className="row-between wrap" style={{ alignItems: 'center' }}>
        <div>
          <h2>{t('Mã PIN tài chính')}</h2>
          {done ? (
            <p className="notice" role="status">{t('Đã lưu mã PIN mới.')}</p>
          ) : (
            <p className="muted">{t('Cần nhập mã PIN để mở phần Tài chính. Đổi mã PIN cần mật khẩu tài khoản.')}</p>
          )}
        </div>
        <button type="button" className="btn-ghost" onClick={() => setOpen(true)}>
          {label}
        </button>
      </div>
      <Modal open={open} title={label} size="sm" onClose={() => setOpen(false)}>
        {open && <SetPinForm onCancel={() => setOpen(false)} onDone={() => (setOpen(false), setDone(true))} />}
      </Modal>
    </section>
  )
}
