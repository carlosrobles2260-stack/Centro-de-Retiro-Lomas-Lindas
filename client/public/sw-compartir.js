// Recibe un contacto compartido desde la app Contactos del celular
// («Compartir» → «Lomas Lindas»). Lo carga el service worker de la PWA.
// El contacto NO se envía al servidor: se guarda un momento en el propio
// celular y la app lo usa para llenar el nombre y el teléfono del invitado.
self.addEventListener('fetch', (evento) => {
  const url = new URL(evento.request.url);
  // El manifiesto siempre del servidor (la copia guardada solo si no hay red):
  // al instalar la app, Chrome debe recibir el actual, con «Compartir».
  if (evento.request.method === 'GET' && url.origin === self.location.origin && url.pathname === '/manifest.webmanifest') {
    evento.respondWith(fetch(evento.request, { cache: 'no-store' })
      .catch(() => caches.match(evento.request, { ignoreSearch: true })));
    return;
  }
  if (evento.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== '/compartir-contacto') return;
  evento.respondWith((async () => {
    const datos = { en: Date.now() };
    try {
      const form = await evento.request.formData();
      datos.title = String(form.get('title') || '');
      datos.text = String(form.get('text') || '');
      const archivo = form.getAll('contacto').find((x) => x && typeof x.text === 'function');
      datos.vcard = archivo ? (await archivo.text()).slice(0, 20000) : '';
    } catch (e) {
      datos.error = String(e && e.message || e);
    }
    try {
      const cache = await caches.open('contacto-compartido');
      await cache.put('/__contacto-compartido', new Response(JSON.stringify(datos), { headers: { 'Content-Type': 'application/json' } }));
    } catch { /* si falla, la app avisa que no llegó */ }
    return Response.redirect('/?vista=invitados', 303);
  })());
});
