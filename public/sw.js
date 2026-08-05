/**
 * Service worker: torna o app instalável e recebe as notificações.
 *
 * Não guarda página em cache de propósito. Num painel financeiro, abrir o app
 * e ver o lucro de ontem achando que é o de agora é pior do que esperar meio
 * segundo a mais.
 */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (evento) => {
  evento.respondWith(fetch(evento.request));
});

/* ---------------- notificações ---------------- */

self.addEventListener('push', (evento) => {
  let d = {};
  try { d = evento.data ? evento.data.json() : {}; } catch (_) { /* ignora */ }

  const titulo = d.titulo || 'Track Ultimate';
  const opcoes = {
    body: d.corpo || '',
    icon: '/icone-192.png',
    badge: '/icone-192.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    vibrate: [80, 40, 80],
    data: { url: d.url || '/m' },
    // som personalizado NÃO é suportado aqui por iPhone nem Android:
    // o aparelho toca o som padrão de notificação dele.
  };

  evento.waitUntil(self.registration.showNotification(titulo, opcoes));
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const destino = (evento.notification.data && evento.notification.data.url) || '/m';

  evento.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((abas) => {
      // se o app já está aberto, traz para frente em vez de abrir outra aba
      for (const aba of abas) {
        if ('focus' in aba) {
          aba.navigate?.(destino);
          return aba.focus();
        }
      }
      return clients.openWindow(destino);
    })
  );
});
