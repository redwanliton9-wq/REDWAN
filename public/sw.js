// REDTEXT Service Worker for Android & Desktop PWA (Offline Cache + Quick Reply Notifications)
const CACHE_NAME = 'redtext-v7';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/assets/aistudio/image_1b39d095.png',
  '/icon.svg',
];

const QUICK_REPLY_PHRASES = {
  quick_ok: 'OK',
  quick_later: 'Will talk later',
  quick_callback: 'Call you back',
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (
    event.request.method !== 'GET' ||
    event.request.url.includes('/ws') ||
    event.request.url.includes('/api/')
  ) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request).catch(() => caches.match('/'));
    })
  );
});

// Handle background notification triggers from the main app (with Android Quick Reply actions)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SHOW_NOTIFICATION') {
    const { title, body, tag, roomId, senderName, replyTo, enableQuickReply } = event.data;

    const maxActions =
      typeof Notification !== 'undefined' && typeof Notification.maxActions === 'number'
        ? Math.max(1, Notification.maxActions)
        : 3;

    const actions = enableQuickReply
      ? [
          { action: 'quick_ok', title: 'OK' },
          { action: 'quick_later', title: 'Will talk later' },
          { action: 'quick_callback', title: 'Call you back' },
        ].slice(0, maxActions)
      : undefined;

    const notifOptions = {
      body: body || 'New message received',
      icon: '/assets/aistudio/image_1b39d095.png',
      badge: '/assets/aistudio/image_1b39d095.png',
      tag: tag || 'redtext-live-msg',
      renotify: true,
      vibrate: [120, 60, 120],
      data: {
        url: '/',
        roomId: roomId || 'lobby',
        senderName: senderName || title || 'User',
        replyTo: replyTo || null,
      },
      ...(actions ? { actions } : {}),
    };

    event.waitUntil(
      self.registration.showNotification(title || 'REDTEXT', notifOptions).catch(() => {})
    );
  }
});

// Handle notification clicks & Android/Desktop Quick Reply action buttons without opening full chat
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const quickPhrase = event.action ? QUICK_REPLY_PHRASES[event.action] : null;

  if (quickPhrase) {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        if (clientList.length > 0) {
          clientList[0].postMessage({
            type: 'QUICK_REPLY_ACTION',
            roomId: data.roomId || 'lobby',
            phrase: quickPhrase,
            senderName: data.senderName || '',
            replyTo: data.replyTo || undefined,
          });
          return;
        }
        if (self.clients.openWindow) {
          const params = new URLSearchParams({
            room: data.roomId || 'lobby',
            quickReply: quickPhrase,
          });
          return self.clients.openWindow(`/?${params.toString()}`);
        }
      })
    );
    return;
  }

  const targetUrl = data.url || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
