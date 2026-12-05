// Notificaciones al celular (Web Push). Lo carga el service worker de la PWA.
self.addEventListener('push', (evento) => {
  let datos = {};
  try { datos = evento.data ? evento.data.json() : {}; } catch { datos = { mensaje: evento.data && evento.data.text() }; }
  const titulo = datos.titulo || 'Lomas Lindas';
  evento.waitUntil(self.registration.showNotification(titulo, {
    body: datos.mensaje || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    lang: 'es',
    data: { enlace: datos.enlace || '/' },
  }));
});

// Al tocar la notificación: abre la app (o la trae al frente) en la sección del aviso.
self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const destino = new URL((evento.notification.data && evento.notification.data.enlace) || '/', self.location.origin).href;
  evento.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const v of ventanas) {
      if (v.url.startsWith(self.location.origin)) {
        await v.focus();
        try { return await v.navigate(destino); } catch { return undefined; }
      }
    }
    return self.clients.openWindow(destino);
  })());
});
