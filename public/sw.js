// Web Push service worker: shows DO-IT notifications while the site is closed or in the background.
self.addEventListener('push', (event) => {
  const n = event.data?.json()
  if (!n) return
  event.waitUntil(
    self.registration.showNotification(n.title, { body: n.message, tag: n.id, icon: 'icon-192.png', data: { link: n.link } }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const link = event.notification.data?.link || '/notifications'
  // Links are app routes ("/calendar?..."); the app may live under a base path, which is this worker's scope.
  const url = new URL(link.replace(/^\//, ''), self.registration.scope).href
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const win = wins[0]
      if (!win) return self.clients.openWindow(url)
      // The open app navigates client-side (see lib/push.ts).
      win.postMessage({ type: 'open', link })
      return win.focus()
    }),
  )
})
