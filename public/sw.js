const CACHE_NAME = 'farmacia-stock-v8';
const APP_SHELL_RELATIVE = [
  './',
  './index.html',
  './manifest.json',
  './manifest.webmanifest',
  './favicon.png',
  './apple-touch-icon.png',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './pwa-maskable-512x512.png',
  './assets/aistudio/Logo_nuevo_b3fa17de.png'
];

function getScopeUrl(relPath) {
  try {
    const base = (self.registration && self.registration.scope) || self.location.href;
    return new URL(relPath, base).href;
  } catch {
    return relPath;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        APP_SHELL_RELATIVE.map((relUrl) =>
          cache.add(new Request(getScopeUrl(relUrl), { cache: 'reload' })).catch(() => null)
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames.map((cacheName) => {
            if (cacheName !== CACHE_NAME) {
              return caches.delete(cacheName);
            }
            return Promise.resolve(false);
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

function formatNotificationHour(ts) {
  try {
    return new Date(ts || Date.now()).toLocaleTimeString('es-DO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    });
  } catch {
    return '';
  }
}

function buildNotificationOptions(payload) {
  const iconUrl = getScopeUrl('./pwa-192x192.png');
  const badgeUrl = getScopeUrl('./favicon.png');
  const tag = payload.tag || payload.id || `notif-${Date.now()}`;
  const ts = payload.timestamp || Date.now();
  const formattedHour = payload.formattedTime || formatNotificationHour(ts);
  const rawBody = payload.body || payload.mensaje || 'Nueva actualización en Control de Stock';
  const bodyWithTime =
    formattedHour && !rawBody.includes(formattedHour)
      ? `${rawBody}\n🕒 ${formattedHour}`
      : rawBody;

  return {
    body: bodyWithTime,
    icon: payload.icon && !payload.icon.includes('/icons/') ? payload.icon : iconUrl,
    badge: payload.badge && !payload.badge.includes('/icons/') ? payload.badge : badgeUrl,
    tag,
    renotify: true,
    requireInteraction: Boolean(payload.requireInteraction),
    vibrate: [200, 100, 200],
    timestamp: ts,
    data: {
      notificationId: payload.id || payload.notificationId || '',
      targetTab: payload.targetTab || 'notificaciones',
      targetRecordId: payload.targetRecordId || '',
      targetRecordCodigo: payload.targetRecordCodigo || '',
      targetProductCode: payload.targetProductCode || '',
      targetFilter: payload.targetFilter || '',
      categoria: payload.categoria || '',
      tipoEvento: payload.tipoEvento || '',
      usuarioAccion: payload.usuarioAccion || '',
      formattedTime: formattedHour,
      url: payload.url || getScopeUrl('./')
    },
    actions: [
      {
        action: 'open',
        title: 'Ver detalle'
      },
      {
        action: 'dismiss',
        title: 'Cerrar'
      }
    ]
  };
}

function showNotificationSafe(title, options) {
  return self.registration.showNotification(title, options).catch(() => {
    return self.registration.showNotification(title, {
      body: options.body,
      icon: options.icon,
      badge: options.badge,
      tag: options.tag,
      data: options.data
    });
  });
}

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Control de Stock',
    body: 'Tienes una nueva notificación en el sistema.',
    targetTab: 'notificaciones'
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          ...payload,
          ...parsed,
          title: parsed.title || parsed.titulo || payload.title,
          body: parsed.body || parsed.mensaje || payload.body
        };
      }
    } catch {
      try {
        payload.body = event.data.text();
      } catch {}
    }
  }

  const options = buildNotificationOptions(payload);
  event.waitUntil(showNotificationSafe(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  const notification = event.notification;
  const action = event.action;
  const data = (notification && notification.data) || {};
  notification.close();

  if (action === 'dismiss') {
    return;
  }

  const targetTab = data.targetTab || 'notificaciones';
  const targetRecordId = data.targetRecordId || '';
  const targetProductCode = data.targetProductCode || '';
  const targetFilter = data.targetFilter || '';
  const notificationId = data.notificationId || '';

  const baseAppUrl = getScopeUrl('./');
  const deepLinkUrl = new URL(baseAppUrl);
  deepLinkUrl.searchParams.set('notifTab', targetTab);
  if (targetRecordId) deepLinkUrl.searchParams.set('notifRecord', targetRecordId);
  if (targetProductCode) deepLinkUrl.searchParams.set('notifProduct', targetProductCode);
  if (targetFilter) deepLinkUrl.searchParams.set('notifFilter', targetFilter);
  if (notificationId) deepLinkUrl.searchParams.set('notifId', notificationId);

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client && 'focus' in client) {
            client.postMessage({
              type: 'NOTIFICATION_CLICK',
              payload: {
                notificationId,
                targetTab,
                targetRecordId,
                targetRecordCodigo: data.targetRecordCodigo || '',
                targetProductCode,
                targetFilter
              }
            });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(deepLinkUrl.href);
        }
        return null;
      })
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data.type === 'CLEAR_ALL_CACHES') {
    event.waitUntil(
      caches.keys().then((names) => Promise.all(names.map((n) => caches.delete(n))))
    );
  }
  if (event.data.type === 'SHOW_LOCAL_PUSH' && event.data.payload) {
    const p = event.data.payload;
    const title = p.title || p.titulo || 'Control de Stock';
    const options = buildNotificationOptions(p);
    event.waitUntil(showNotificationSafe(title, options));
  }
});

function isExternalOrDynamicRequest(url) {
  return (
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('firebaseapp.com') ||
    url.hostname.includes('gstatic.com') ||
    url.pathname.includes('/@vite') ||
    url.pathname.includes('/@react-refresh') ||
    url.pathname.includes('/@fs') ||
    url.pathname.includes('/node_modules') ||
    url.pathname.includes('/src/') ||
    url.pathname.includes('/api/')
  );
}

function isAssetExpectingNonHtml(request, url) {
  const dest = request.destination || '';
  if (dest === 'script' || dest === 'style' || dest === 'image' || dest === 'font' || dest === 'manifest') {
    return true;
  }
  return /\.(js|mjs|ts|tsx|css|png|jpg|jpeg|svg|webp|ico|woff|woff2|json|webmanifest)$/i.test(url.pathname);
}

function isValidResponseForCaching(request, url, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') {
    return false;
  }
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  // Never cache an HTML fallback page as if it were a JS/CSS/image asset
  if (isAssetExpectingNonHtml(request, url) && contentType.includes('text/html')) {
    return false;
  }
  return true;
}

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('SW_FETCH_TIMEOUT')), timeoutMs);
    fetch(request)
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  if (request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin || isExternalOrDynamicRequest(url)) {
    return;
  }

  const acceptHeader = request.headers.get('accept') || '';
  const indexScopeUrl = getScopeUrl('./index.html');
  const rootScopeUrl = getScopeUrl('./');

  // 1. Navigation / HTML requests: Network-First with 4.5s timeout, fallback to scope-relative index.html
  if (request.mode === 'navigate' || acceptHeader.includes('text/html')) {
    event.respondWith(
      fetchWithTimeout(new Request(request, { cache: 'no-cache' }), 4500)
        .then((response) => {
          if (response && response.status === 200) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(indexScopeUrl, responseClone);
            });
            return response;
          }
          // If GitHub Pages returns 404 on a SPA sub-route navigation, fall back to the app index.html
          if (response && response.status === 404) {
            return fetch(indexScopeUrl).catch(() =>
              caches.match(indexScopeUrl).then((c) => c || caches.match(rootScopeUrl))
            );
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match(indexScopeUrl) || caches.match(rootScopeUrl))
        )
    );
    return;
  }

  // 2. JS & CSS bundles: Network-First so updates never mismatch with index.html, with MIME-type verification
  if (
    request.destination === 'script' ||
    request.destination === 'style' ||
    /\.(js|mjs|css)$/i.test(url.pathname)
  ) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (isValidResponseForCaching(request, url, networkResponse)) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) {
            const ct = (cached.headers.get('content-type') || '').toLowerCase();
            if (!ct.includes('text/html')) {
              return cached;
            }
            const cache = await caches.open(CACHE_NAME);
            await cache.delete(request);
          }
          throw new Error('Asset unavailable offline');
        })
    );
    return;
  }

  // 3. Static images, icons, fonts, manifest: Stale-While-Revalidate with MIME check
  event.respondWith(
    caches.match(request).then(async (cachedResponse) => {
      let validCached = cachedResponse;
      if (validCached) {
        const ct = (validCached.headers.get('content-type') || '').toLowerCase();
        if (isAssetExpectingNonHtml(request, url) && ct.includes('text/html')) {
          validCached = null;
        }
      }

      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (isValidResponseForCaching(request, url, networkResponse)) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => validCached);

      return validCached || fetchPromise;
    })
  );
});
