/*
 * Background reminders for the installed app.
 * The app computes a queue of reminders (already translated) and keeps it in IndexedDB
 * (settings → "reminders.queue"). Here we only show the ones whose time has come and
 * remember them in "reminders.shown", so nothing is shown twice — even if the app shows it too.
 * Android Chrome wakes this up through Periodic Background Sync (roughly every 12 h, at the
 * browser's choice); there is no exact timing without a server.
 */
/* eslint-disable */
const DB_NAME = 'finance-app'
const TWO_DAYS = 2 * 24 * 60 * 60 * 1000

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    // never create the database from here
    req.onupgradeneeded = () => req.transaction.abort()
  })
}

function get(store, key) {
  return new Promise((resolve, reject) => {
    const r = store.get(key)
    r.onsuccess = () => resolve(r.result ? r.result.value : undefined)
    r.onerror = () => reject(r.error)
  })
}

async function checkReminders() {
  let db
  try {
    db = await openDb()
  } catch (e) {
    return
  }
  if (!db.objectStoreNames.contains('settings')) return db.close()
  const tx = db.transaction('settings', 'readonly')
  const store = tx.objectStore('settings')
  const [enabled, queue, shown] = await Promise.all([
    get(store, 'reminders.enabled'),
    get(store, 'reminders.queue'),
    get(store, 'reminders.shown'),
  ])
  if (!enabled || !Array.isArray(queue)) return db.close()
  const seen = new Set(shown || [])
  const now = Date.now()
  const due = queue.filter((r) => r.at <= now && r.at > now - TWO_DAYS && !seen.has(r.id))
  for (const r of due) {
    await self.registration.showNotification(r.title, {
      body: r.body,
      tag: r.id,
      icon: 'pwa-192x192.png',
      badge: 'pwa-64x64.png',
      data: { url: r.url },
    })
    seen.add(r.id)
  }
  if (due.length) {
    const w = db.transaction('settings', 'readwrite')
    w.objectStore('settings').put({
      key: 'reminders.shown',
      value: [...seen].slice(-300),
      updatedAt: now,
    })
    await new Promise((res) => (w.oncomplete = res))
  }
  db.close()
}

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'fin-reminders') event.waitUntil(checkReminders())
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'check-reminders') event.waitUntil(checkReminders())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '#/'
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const target = new URL(self.registration.scope + url.replace(/^\//, '')).href
      for (const c of all) {
        if ('focus' in c) {
          await c.focus()
          if ('navigate' in c) await c.navigate(target).catch(() => {})
          return
        }
      }
      await self.clients.openWindow(target)
    })(),
  )
})
