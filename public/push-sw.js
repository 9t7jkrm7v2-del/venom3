// VENOM 3.0 — shows push notices sent by the server (no personal content in them) and opens the app on tap.
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: 'VENOM 3.0' } }
  e.waitUntil(self.registration.showNotification(d.title || 'VENOM 3.0', { body: d.body || '', icon: 'pwa-192.png', badge: 'pwa-192.png', tag: d.tag, data: { url: d.url || './' }, lang: 'he', dir: 'rtl' }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope))
    if (c) { c.navigate(url).catch(() => {}); return c.focus() }
    return self.clients.openWindow(url)
  }))
})
