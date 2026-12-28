import { api } from './api'

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined'

/** True once this browser is subscribed to Web Push: the service worker then shows notifications, not the page. */
export let webPushActive = false

/** Client-side navigation that react-router picks up (it listens to popstate). */
export function openInApp(link: string) {
  history.pushState(null, '', import.meta.env.BASE_URL + link.replace(/^\//, ''))
  dispatchEvent(new PopStateEvent('popstate'))
}

if (supported())
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ type?: string; link?: string }>) => {
    if (e.data?.type === 'open' && e.data.link) openInApp(e.data.link)
  })

/** Registers the service worker and this browser's push subscription. Needs permission already granted; safe to call repeatedly. */
export async function subscribeWebPush() {
  if (!supported() || Notification.permission !== 'granted') return
  try {
    const { publicKey } = await api<{ publicKey: string | null }>('/push/vapid-public-key')
    if (!publicKey) return // server has no VAPID keys: fall back to notifications from the open page only
    const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
    await navigator.serviceWorker.ready
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }))
    const { endpoint, keys } = sub.toJSON()
    await api('/push/subscriptions', { method: 'POST', json: { endpoint, p256dh: keys?.p256dh, auth: keys?.auth } })
    webPushActive = true
  } catch {
    /* push is best-effort; the open page still shows notifications */
  }
}

/** On sign-out: stop pushing this user's notifications to this browser. */
export async function unsubscribeWebPush() {
  if (!supported()) return
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()
  webPushActive = false
  if (sub) await api('/push/subscriptions/remove', { method: 'POST', json: { endpoint: sub.endpoint } }).catch(() => {})
}
