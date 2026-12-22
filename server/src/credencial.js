import QRCode from 'qrcode';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ocultarDocumento } from './documento.js';
import { fechaLarga } from './paseOffline.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO_PATH = path.join(__dirname, 'assets', 'logo.png');

// Logo como data URL (para la página pública) y como buffer (para adjuntar en correos).
export function logoBuffer() {
  try { return fs.readFileSync(LOGO_PATH); } catch { return null; }
}
export function logoDataUrl() {
  const buf = logoBuffer();
  return buf ? `data:image/png;base64,${buf.toString('base64')}` : null;
}

// Genera el código QR como data URL (PNG en base64).
export function generarQrDataUrl(codigo) {
  return QRCode.toDataURL(codigo || '', { width: 300, margin: 1 });
}

// Genera el código QR como buffer PNG (para adjuntar en un correo).
export function generarQrBuffer(codigo) {
  return QRCode.toBuffer(codigo || '', { width: 300, margin: 1 });
}

// Página web pública de la credencial (para abrir desde un enlace / WhatsApp).
// `pase` dice qué QR lleva (v115):
//  - { modo: 'dia', dia, qr, vencida }: invitado. QR FIJO de su día: sirve en
//    captura, foto o papel, sin internet.
//  - { modo: 'offline', l, c, k }: empleado o familiar. El QR cambia solo cada
//    30 s y lo crea el propio celular, aunque no tenga señal.
//  - sin `pase`: QR que cambia, pedido al servidor (como antes de v115).
export function paginaCredencialHTML(v, { datos = null, pase = null } = {}) {
  const logo = logoDataUrl();
  const cod = encodeURIComponent(v.codigo || '');
  // Invitación por WhatsApp sin nombre: primero sus datos; el QR llega después.
  const sinNombre = !!datos?.falta_nombre;
  // Invitado sin cédula o sin vehículo (v149): tampoco hay QR hasta que los
  // complete. Antes se veía el código y lo mandaban en captura sin esos
  // datos, y la garita tenía que pedirlos y escribirlos en la puerta.
  const faltanDatos = !sinNombre && pase?.modo === 'dia' && !pase.vencida && !!datos && !datos.listo && !datos.ya_entro;
  const cabeza = `<!doctype html>
<html lang="es"><head>
<!-- Ícono y nombre al «Agregar a inicio» en el iPhone (7-dic-2026). -->
<meta name="apple-mobile-web-app-title" content="Lomas Lindas" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${sinNombre ? 'Invitación · Lomas Lindas' : 'Credencial · ' + escape(v.nombre)}</title>
<style>
  /* Cabe en la pantalla del celular: logo pequeño y QR según el alto disponible. */
  /* Al dejar el dedo apretado no se selecciona el texto (sí en los campos para escribir). */
  body { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
  input, textarea { -webkit-user-select: text; user-select: text; -webkit-touch-callout: default; }
  body { font-family: system-ui, sans-serif; background: #2f6e4f; margin: 0; padding: 12px;
    display: flex; min-height: 100vh; min-height: 100dvh; box-sizing: border-box; align-items: center; justify-content: center; }
  .carnet { background: #fff; border-radius: 18px; padding: 16px 18px; max-width: 380px; width: 100%;
    box-sizing: border-box; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
  .logo { width: 84px; margin: 0 auto 2px; display: block; }
  h1 { color: #2f6e4f; font-size: 18px; margin: 0 0 2px; }
  .sub { color: #5d6b63; font-size: 13px; margin-bottom: 8px; }
  .qrbox { width: min(240px, 68vw, 34vh); width: min(240px, 68vw, 34dvh); margin: 0 auto; }
  .qr { width: 100%; height: auto; aspect-ratio: 1; display: block; }
  /* Lo oculto se oculta siempre (.qr ponía display:block y en el iPhone se veía
     un recuadro vacío «Código QR dinámico» debajo del QR). */
  [hidden] { display: none !important; }
  .qr svg { width: 100%; height: 100%; display: block; }
  /* Pase fijo del invitado: el día en grande y cómo guardarlo. */
  .dia { margin: 2px 0 8px; background: #e8f3ec; color: #1f2a24; border-radius: 12px; padding: 8px; font-size: 15px; font-weight: 800; }
  .dia small { display: block; font-size: 12px; font-weight: 600; color: #2f6e4f; }
  .captura { margin-top: 8px; background: #fff7e6; color: #7a4a00; border-radius: 12px; padding: 8px 10px; font-size: 13px; font-weight: 700; }
  .guardar-qr { display: block; margin: 8px auto 0; background: #2f6e4f; color: #fff; text-decoration: none; border-radius: 10px; padding: 10px; font-size: 15px; font-weight: 800; }
  .vencida { background: #fde8e8; color: #9b1c1c; border-radius: 12px; padding: 12px; font-size: 15px; font-weight: 700; margin: 8px 0; }
  /* «en vivo» va DEBAJO del QR: encima tapaba una esquina de referencia del
     código y el lector de la garita no podía leerlo. */
  .vivo { margin-top: 4px; font-size: 11px; color: #2f6e4f; font-weight: 700; }
  .vivo span { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #2f6e4f; margin-right: 4px; animation: lat 1.4s infinite; }
  @keyframes lat { 50% { opacity: .25; } }
  .sin-senal { display: none; margin-top: 8px; background: #fde8e8; color: #9b1c1c; border-radius: 12px; padding: 10px; font-size: 14px; font-weight: 700; }
  .sin-senal button { display: block; width: 100%; margin-top: 8px; background: #2f6e4f; color: #fff; border: 0; border-radius: 10px; padding: 12px; font-size: 16px; font-weight: 800; }
  .nombre { font-size: 21px; font-weight: 700; color: #1f2a24; margin: 8px 0 2px; line-height: 1.2; }
  .dato { color: #5d6b63; font-size: 14px; }
  /* Datos que completa el invitado (cédula y placa) */
  .datos { margin-top: 12px; text-align: left; background: #f3f8f5; border: 1px solid #cfe3d7; border-radius: 14px; padding: 14px; }
  .datos h2 { font-size: 16px; color: #1f2a24; margin: 0 0 4px; }
  .datos p { font-size: 13px; color: #5d6b63; margin: 0 0 10px; }
  .datos label { display: block; font-size: 13px; font-weight: 700; color: #1f2a24; margin: 10px 0 4px; }
  .datos input[type=text], .datos input[type=tel] { width: 100%; box-sizing: border-box; font-size: 20px; font-weight: 700; letter-spacing: 1px; padding: 10px; border: 1px solid #b9cfc2; border-radius: 10px; text-transform: uppercase; }
  .datos .chk { display: flex; align-items: center; gap: 8px; font-weight: 400; margin-top: 8px; }
  .datos .chk input { width: 20px; height: 20px; }
  .datos .enlace { background: none; border: 0; color: #2f6e4f; text-decoration: underline; font-size: 13px; padding: 4px 0; cursor: pointer; }
  .datos .aviso { font-size: 13px; margin-top: 4px; font-weight: 700; }
  .datos .aviso.mal { color: #b45309; } .datos .aviso.bien { color: #2f6e4f; }
  .datos button.guardar { width: 100%; margin-top: 14px; background: #2f6e4f; color: #fff; border: 0; border-radius: 10px; padding: 14px; font-size: 17px; font-weight: 800; }
  .datos .error { color: #b02020; font-weight: 700; font-size: 14px; margin-top: 10px; }
  .datos input#nombre, .datos input#telefono { text-transform: none; letter-spacing: 0; }
  .invitado { font-size: 20px; font-weight: 800; color: #1f2a24; margin: 6px 0 4px; }
  .paso { background: #fff7e6; color: #7a4a00; border-radius: 12px; padding: 10px; font-size: 14px; font-weight: 700; margin-top: 12px; }
  .listos { margin-top: 10px; background: #e8f3ec; color: #2f6e4f; border-radius: 12px; padding: 8px; font-weight: 700; font-size: 14px; }
  /* Cambiar la placa: plegado en una línea para que la credencial quepa en pantalla. */
  details.otra-placa { margin-top: 8px; }
  details.otra-placa > summary { list-style: none; cursor: pointer; color: #2f6e4f; font-weight: 700; font-size: 14px; padding: 6px; text-decoration: underline; }
  details.otra-placa > summary::-webkit-details-marker { display: none; }
  details.otra-placa .datos { margin-top: 6px; }
</style></head>
<body><div class="carnet">
  ${logo ? `<img class="logo" src="${logo}" alt="Lomas Lindas" />` : '<h1>Centro de Retiro Lomas Lindas</h1>'}
`;
  if (sinNombre) {
    return `${cabeza}  <div class="invitado">📲 ¡Estás invitado!</div>
  ${v.propietario_nombre ? `<div class="dato">Te invita: <strong>${escape(v.propietario_nombre)}</strong></div>` : ''}
  ${Number(v.acompanantes) > 0 ? `<div class="dato" style="margin-top:6px;font-weight:700;color:#1f2a24">👥 Puedes venir con ${Number(v.acompanantes)} acompañante${Number(v.acompanantes) === 1 ? '' : 's'}</div>` : ''}
  <div class="paso">Escribe tus datos aquí abajo y toca «Guardar». Después aparece tu código para entrar.</div>
  ${formularioDatos(datos, v, { obligatorio: true })}
</div></body></html>`;
  }
  if (faltanDatos) {
    return `${cabeza}  <div class="invitado">📲 ¡Estás invitado!</div>
  <div class="nombre">${escape(v.nombre)}</div>
  ${v.propietario_nombre ? `<div class="dato">Te invita: <strong>${escape(v.propietario_nombre)}</strong></div>` : ''}
  ${pase?.dia ? `<div class="dato" style="margin-top:4px">📅 ${pase.hasta ? `Del ${escape(fechaLarga(pase.dia))} al ${escape(fechaLarga(pase.hasta))}` : `Para el ${escape(fechaLarga(pase.dia))}`}</div>` : ''}
  ${Number(v.acompanantes) > 0 ? `<div class="dato" style="margin-top:6px;font-weight:700;color:#1f2a24">👥 Puedes venir con ${Number(v.acompanantes)} acompañante${Number(v.acompanantes) === 1 ? '' : 's'}</div>` : ''}
  <div class="paso">Falta un paso: escribe ${datos.puede_cedula && datos.puede_placa ? 'tu cédula y la placa del vehículo' : datos.puede_cedula ? 'tu cédula' : 'la placa del vehículo'} y toca «Guardar». Después aparece tu código para entrar.</div>
  <div class="vencida" style="font-size:13px">🚫 Esta pantalla todavía <u>no tiene código</u>: una foto o captura de ella no sirve en la garita.</div>
  ${formularioDatos(datos, v, { obligatorio: true })}
</div></body></html>`;
  }
  const datosPersona = `${v.foto ? `<img src="${escape(v.foto)}" alt="Foto" style="width:96px;height:96px;object-fit:cover;border-radius:50%;margin:14px auto 0;display:block;border:3px solid #e8f3ec" />` : ''}
  <div class="nombre">${escape(v.nombre)}</div>
  <!-- La credencial es un enlace público (se comparte por WhatsApp): la cédula sale oculta. -->
  <div class="dato" style="text-transform:capitalize">${escape(v.tipo || '')}${v.documento ? ' · ' + escape(ocultarDocumento(v.documento)) : ''}</div>
  ${v.carne ? `<div class="dato">Carné: ${escape(v.carne)}</div>` : ''}
  ${v.propietario_nombre ? `<div class="dato">Autoriza: ${escape(v.propietario_nombre)}</div>` : ''}
  ${Number(v.acompanantes) > 0 ? `<div class="dato" style="margin-top:8px;font-weight:700;color:#1f2a24">👥 Viene con ${Number(v.acompanantes)} acompañante${Number(v.acompanantes) === 1 ? '' : 's'}</div>` : ''}
  ${v.placa_vehiculo ? `<div class="dato" style="margin-top:4px;font-weight:700;color:#1f2a24">🚗 Vehículo: ${escape(v.placa_vehiculo)}</div>` : ''}
  ${v.dependientes?.length ? `<div class="dato" style="margin-top:8px">Puede entrar con: ${v.dependientes.map((d) => escape(d.nombre) + (d.parentesco ? ' (' + escape(d.parentesco) + ')' : '')).join(', ')}</div>` : ''}
  ${formularioDatos(datos, v)}`;

  // Invitado: QR fijo de su día.
  if (pase?.modo === 'dia') {
    const dia = fechaLarga(pase.dia);
    const cuando = pase.hasta ? `del ${escape(dia)} al ${escape(fechaLarga(pase.hasta))}` : `el ${escape(dia)}`;
    const qr = pase.vencida
      ? `<div class="vencida">📅 Esta invitación era ${pase.hasta ? cuando : `para ${cuando}`} y ya pasó.<br />Pide a quien te invitó que cambie el día en su portal y te reenvíe este enlace.</div>`
      : `<div class="dia">📅 ${pase.hasta ? `Válido ${cuando}` : `Válido solo ${cuando}`}<small>${pase.hasta ? 'Sirve para entrar y salir esos días' : 'Para entrar ese día'}</small></div>
  <div class="qrbox"><img class="qr" src="${pase.qr}" alt="Código QR de tu invitación" /></div>
  <div class="captura">📸 Hazle una <u>captura de pantalla</u> a este código: así entras aunque no tengas internet en la garita.</div>
  <a class="guardar-qr" href="${pase.qr}" download="pase-lomas-lindas-${escape(pase.dia)}.png">⬇️ Guardar el QR en mis fotos</a>`;
    return `${cabeza}  <div class="sub">Credencial de visitante</div>
  ${qr}
  ${datosPersona}
  <p class="dato" style="margin-top:10px;font-size:12px">Presenta este código en la entrada junto con tu cédula. Sirve para entrar una vez ese día; para salir, siempre.</p>
</div></body></html>`;
  }

  // Empleado o familiar: QR que cambia solo, hecho en el celular (sin internet).
  const offline = pase?.modo === 'offline' ? { l: pase.l, c: pase.c, k: pase.k, paso: pase.paso } : null;
  return `${cabeza}  <div class="sub">${v.es_empleado ? 'Credencial de empleado' : 'Credencial de visitante'}</div>
  <div class="qrbox">
    <div class="qr" id="qr-svg" role="img" aria-label="Código QR que cambia solo"${offline ? '' : ' hidden'}></div>
    <img class="qr" id="qr" ${offline ? 'hidden' : `src="/pase/${cod}.png"`} alt="Código QR dinámico" />
    <div class="vivo"><span></span>en vivo${offline ? ' · funciona sin internet' : ''}</div>
  </div>
  <div id="sin-senal" class="sin-senal">⚠ Este código ya venció porque el celular no tiene internet.<br />Conéctate a datos o Wi-Fi y toca:
    <button type="button" id="actualizar">🔄 Actualizar código</button></div>
  ${datosPersona}
  <p class="dato" style="margin-top:10px;font-size:12px">Presenta este código en la entrada. Cambia solo cada 30 segundos y funciona sin internet; una foto o captura no sirve.${offline ? ' Abre este enlace una vez con internet y después ábrelo igual sin señal.' : ''}</p>
</div>
${offline ? '<script src="/credencial/qr.js"></script>' : ''}
<script>
  var P = ${JSON.stringify(offline).replace(/</g, '\\u003c')};
  var img = document.getElementById('qr');
  var svgBox = document.getElementById('qr-svg');
  var vivo = document.querySelector('.vivo');
  var aviso = document.getElementById('sin-senal');

  // Respaldo (celular muy viejo o sin clave): el QR se pide al servidor y
  // necesita internet. Si no llega, se avisa en grande.
  function modoServidor() {
    svgBox.hidden = true; img.hidden = false;
    var ultimoBien = Date.now();
    function marcar() {
      var vencido = Date.now() - ultimoBien > 40000;
      img.style.opacity = vencido ? '0.15' : '1';
      img.style.filter = vencido ? 'blur(6px)' : 'none';
      vivo.style.visibility = vencido ? 'hidden' : 'visible';
      aviso.style.display = vencido ? 'block' : 'none';
    }
    function renovar() {
      var nueva = new Image();
      nueva.onload = function () { img.src = nueva.src; ultimoBien = Date.now(); marcar(); };
      nueva.onerror = marcar;
      nueva.src = '/pase/${cod}.png?t=' + Date.now();
    }
    renovar();
    setInterval(renovar, 15000);
    setInterval(marcar, 2000);
    document.getElementById('actualizar').addEventListener('click', renovar);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { marcar(); renovar(); } });
  }

  // Pase sin internet: con la clave de esta credencial, el celular crea un
  // código nuevo cada 30 s (mismo cálculo que comprueba la garita).
  function modoSinInternet() {
    var dif = 0; // diferencia entre la hora del celular y la del servidor
    try { dif = Number(localStorage.getItem('ll_hora_dif')) || 0; } catch (e) {}
    var clave = null, ultimaN = -1;
    function aBytes(b64u) {
      var b = atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4));
      var u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u;
    }
    function aTexto(buf) {
      var u = new Uint8Array(buf), s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
      return btoa(s).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
    }
    function pintar(forzar) {
      if (!clave) return;
      var n = Math.floor((Date.now() + dif) / 1000 / P.paso);
      if (n === ultimaN && !forzar) return;
      ultimaN = n;
      var base = P.l + '.' + P.c + '.' + n;
      crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(base)).then(function (f) {
        window.QRCodeLL.toString('LL1.' + base + '.' + aTexto(f).slice(0, 16), { type: 'svg', margin: 1 }, function (err, svg) {
          if (!err) svgBox.innerHTML = svg;
        });
      });
    }
    function sincronizar() {
      var t0 = Date.now();
      fetch('/pase/hora', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
        dif = j.ahora - (t0 + Date.now()) / 2;
        try { localStorage.setItem('ll_hora_dif', String(Math.round(dif))); } catch (e) {}
        pintar(true);
      }).catch(function () {});
    }
    crypto.subtle.importKey('raw', aBytes(P.k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
      .then(function (k) { clave = k; pintar(true); setInterval(pintar, 1000); })
      .catch(modoServidor);
    sincronizar();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { sincronizar(); pintar(true); } });
    // Guarda esta credencial en el celular para abrirla aunque no haya señal.
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/credencial/sw.js', { scope: '/credencial/' }).catch(function () {});
    // Y se guarda ya mismo (la primera visita aún no pasa por el service worker).
    if (window.caches && navigator.onLine !== false) {
      caches.open('ll-credencial-v1').then(function (c) { return c.addAll([location.pathname, '/credencial/qr.js']); }).catch(function () {});
    }
  }

  if (P && window.crypto && crypto.subtle && window.TextEncoder && window.QRCodeLL) modoSinInternet();
  else modoServidor();
</script></body></html>`;
}

// «Service worker» de las credenciales: guarda cada credencial abierta (y la
// librería del QR) para que se abra aunque el celular no tenga señal en la
// garita. Siempre intenta primero internet (para ver los cambios del día).
export function swCredencialJS() {
  return `// Lomas Lindas: credenciales sin internet (v115)
var CACHE = 'll-credencial-v1';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  var esPagina = /^\\/credencial\\/LL-[A-Za-z0-9]+$/.test(u.pathname);
  if (!esPagina && u.pathname !== '/credencial/qr.js') return;
  e.respondWith(new Promise(function (resolver) {
    var listo = false;
    function desdeCache() {
      return caches.match(req, { ignoreSearch: true }).then(function (r) { return r || null; });
    }
    // Señal débil: si internet no responde en 4 s, se usa lo guardado.
    var espera = setTimeout(function () {
      desdeCache().then(function (r) { if (r && !listo) { listo = true; resolver(r); } });
    }, 4000);
    fetch(req).then(function (r) {
      if (r.ok) { var copia = r.clone(); caches.open(CACHE).then(function (c) { c.put(req, copia); }); }
      if (!listo) { listo = true; clearTimeout(espera); resolver(r); }
    }).catch(function () {
      clearTimeout(espera);
      desdeCache().then(function (r) { if (!listo) { listo = true; resolver(r || Response.error()); } });
    });
  }));
});
`;
}

// Cuadro para que el invitado complete su cédula y la placa (o «✓ listos»).
// `obligatorio`: el QR no aparece hasta llenar todo (no se guarda a medias).
function formularioDatos(datos, v, { obligatorio = false } = {}) {
  if (!datos) return '';
  if (!datos.falta_nombre && !datos.puede_cedula && !datos.puede_placa) {
    if (!datos.listo) return '';
    return `<div class="listos">✓ ${datos.ya_entro ? 'Tus datos están registrados' : 'Tus datos están listos para entrar'}</div>`;
  }
  const cod = encodeURIComponent(v.codigo || '');
  // Ya completó sus datos y aún no entra: solo puede corregir la placa.
  const soloPlaca = datos.listo && !datos.puede_cedula;
  // Su WhatsApp: con invitación sin nombre va junto al nombre (se guarda al
  // escribirlo, aunque no termine); si no, al final.
  const campoTel = !soloPlaca && !v.telefono ? `
      <label for="telefono">📱 Tu WhatsApp (opcional)</label>
      <input type="tel" id="telefono" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="Ej.: 809-555-0123" />
      <p style="margin:4px 0 0">Para que quien te invitó pueda avisarte si algo cambia.</p>` : '';
  return `${soloPlaca ? '<div class="listos">✓ Tus datos están listos para entrar</div><details class="otra-placa"><summary>🚗 ¿Vienes en otro vehículo? Toca aquí</summary>' : ''}
  <form class="datos" id="datos" autocomplete="off">
    <h2>${soloPlaca ? '🚗 ¿Vienes en otro vehículo?' : datos.falta_nombre ? '📝 Tus datos' : obligatorio ? '📝 Tus datos para recibir el código' : '📝 Completa tus datos para entrar más rápido'}</h2>
    <p>${soloPlaca ? 'Puedes corregir la placa hasta que entres.' : 'Así la garita solo los compara al llegar y entras más rápido.'}</p>
    ${datos.falta_nombre ? `
      <label for="nombre">👤 Tu nombre y apellido</label>
      <input type="text" id="nombre" autocomplete="name" maxlength="80" placeholder="Ej.: Juan Pérez" />${campoTel}` : ''}
    ${datos.puede_cedula ? `
      <label for="cedula" id="lbl-cedula">🪪 Tu cédula</label>
      <input type="text" id="cedula" inputmode="numeric" maxlength="20" placeholder="000-0000000-0" />
      <div class="aviso" id="aviso-cedula"></div>
      <button type="button" class="enlace" id="cambio-doc">¿Eres extranjero? Escribe tu pasaporte</button>
      <p style="margin:4px 0 0">La cédula solo se puede escribir una vez.</p>` : `
      <div class="dato" style="margin-top:6px">🪪 Cédula registrada ✓</div>`}
    ${datos.puede_placa ? `
      <label for="placa">🚗 Placa del vehículo en que vienes</label>
      <input type="text" id="placa" maxlength="12" placeholder="Ej.: A123456" value="${escape(v.placa_vehiculo || '')}" />
      <label class="chk"><input type="checkbox" id="a-pie" /> Vengo a pie (sin vehículo)</label>` : ''}
    ${!datos.falta_nombre ? campoTel : ''}
    <div class="error" id="error-datos"></div>
    <button type="submit" class="guardar" id="guardar">${soloPlaca ? 'Cambiar placa' : 'Guardar mis datos'}</button>
  </form>${soloPlaca ? '</details>' : ''}
  <script>
  (function () {
    var nom = document.getElementById('nombre');
    var f = document.getElementById('datos'), ced = document.getElementById('cedula'), placa = document.getElementById('placa');
    var aPie = document.getElementById('a-pie'), err = document.getElementById('error-datos'), btn = document.getElementById('guardar');
    var pasaporte = false;
    var nombreAvisado = null; // nombre que ya se avisó como incompleto
    // Misma revisión que en la garita: 11 dígitos y dígito verificador (Luhn).
    function revisar(s) {
      s = String(s || '').trim().toUpperCase();
      if (!s) return { vacio: true };
      if (pasaporte || /[A-Z]/.test(s)) {
        var p = s.replace(/[^A-Z0-9]/g, '');
        return (p.length < 5 || p.length > 15) ? { error: 'El pasaporte tiene entre 5 y 15 letras o números.' } : { valor: p };
      }
      var d = s.replace(/\\D/g, '');
      if (d.length !== 11) return { error: 'La cédula tiene 11 dígitos (van ' + d.length + ').' };
      var suma = 0;
      for (var i = 0; i < 10; i++) { var n = Number(d[i]) * (i % 2 === 0 ? 1 : 2); if (n > 9) n -= 9; suma += n; }
      var valor = d.slice(0, 3) + '-' + d.slice(3, 10) + '-' + d.slice(10);
      return (10 - (suma % 10)) % 10 === Number(d[10]) ? { valor: valor } : { valor: valor, aviso: 'El último dígito no cuadra: revisa que esté bien escrita.' };
    }
    function pintar() {
      if (!ced) return;
      var r = revisar(ced.value), a = document.getElementById('aviso-cedula');
      a.className = 'aviso ' + (r.error || r.aviso ? 'mal' : 'bien');
      a.textContent = r.vacio ? '' : (r.error || r.aviso) ? '⚠ ' + (r.error || r.aviso) : '✓ ' + r.valor;
    }
    if (ced) {
      ced.addEventListener('input', pintar);
      document.getElementById('cambio-doc').addEventListener('click', function () {
        pasaporte = !pasaporte; ced.value = ''; pintar();
        ced.setAttribute('inputmode', pasaporte ? 'text' : 'numeric');
        ced.placeholder = pasaporte ? 'Ej.: AB1234567' : '000-0000000-0';
        document.getElementById('lbl-cedula').textContent = pasaporte ? '🪪 Tu pasaporte' : '🪪 Tu cédula';
        this.textContent = pasaporte ? 'Tengo cédula dominicana' : '¿Eres extranjero? Escribe tu pasaporte';
      });
    }
    if (aPie) aPie.addEventListener('change', function () { placa.disabled = aPie.checked; if (aPie.checked) placa.value = ''; });
    // Mientras escribe su nombre o su WhatsApp se guardan como borrador, para
    // que quien lo invitó sepa quién es aunque no termine (no da el código).
    var telB = document.getElementById('telefono'), espera = null;
    function borrador() {
      var c = {};
      if (nom && nom.value.trim()) c.nombre = nom.value;
      if (telB && telB.value.replace(/\\D/g, '').length >= 10) c.telefono = telB.value;
      if (!c.nombre && !c.telefono) return;
      try { fetch('/credencial/${cod}/borrador', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c), keepalive: true }); } catch (e) {}
    }
    [nom, telB].forEach(function (el) {
      if (!el) return;
      el.addEventListener('input', function () { clearTimeout(espera); espera = setTimeout(borrador, 1500); });
      el.addEventListener('change', borrador);
    });
    // Abrió el enlace (no cuenta «Ver» del portal: va dentro de un recuadro).
    if (${datos.falta_nombre ? 'true' : 'false'} && window.top === window.self) {
      try { fetch('/credencial/${cod}/abierto', { method: 'POST', keepalive: true }); } catch (e) {}
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault(); err.textContent = '';
      var cuerpo = {};
      if (nom) {
        var n = nom.value.replace(/\\s+/g, ' ').trim();
        if (n.length < 3) { err.textContent = 'Escribe tu nombre y apellido.'; nom.focus(); return; }
        // ¿Falta el apellido o quedó a medias (p. ej. «Wilsin ra»)? Se avisa una
        // vez; si la persona toca «Guardar» otra vez sin cambiarlo, se acepta.
        var partes = n.split(' ');
        var ultima = partes[partes.length - 1].replace(/[.]/g, '');
        if ((partes.length < 2 || ultima.length <= 2) && nombreAvisado !== n) {
          nombreAvisado = n;
          err.textContent = '¿Está completo? Escribe tu nombre y tu apellido completos (ej.: Juan Pérez). Si está bien así, toca «Guardar» otra vez.';
          nom.focus(); return;
        }
        cuerpo.nombre = n;
      }
      // Sin código hasta tener todo: se pide lo que falte antes de guardar.
      if (${obligatorio ? 'true' : 'false'}) {
        if (ced && !ced.value.trim()) { err.textContent = 'Escribe tu cédula (si eres extranjero, toca «¿Eres extranjero?» y escribe tu pasaporte).'; ced.focus(); return; }
        if (placa && !placa.value.trim() && !(aPie && aPie.checked)) { err.textContent = 'Escribe la placa del vehículo en que vienes, o marca «Vengo a pie».'; placa.focus(); return; }
      }
      if (ced && ced.value.trim()) {
        var r = revisar(ced.value);
        if (r.error) { err.textContent = r.error; return; }
        if (r.aviso && !confirm('El último dígito de la cédula no cuadra. ¿Está bien escrita? Solo se puede guardar una vez.')) return;
        cuerpo.documento = r.valor;
        if (pasaporte) cuerpo.documento_tipo = 'pasaporte';
      }
      if (placa) {
        if (aPie && aPie.checked) cuerpo.a_pie = true;
        else if (placa.value.trim()) cuerpo.placa = placa.value;
      }
      var tel = document.getElementById('telefono');
      if (tel && tel.value.trim()) cuerpo.telefono = tel.value;
      if (!cuerpo.nombre && !cuerpo.documento && cuerpo.placa === undefined && !cuerpo.a_pie && !cuerpo.telefono) { err.textContent = 'Escribe tu cédula o la placa.'; return; }
      btn.disabled = true; btn.textContent = 'Guardando…';
      fetch('/credencial/${cod}/datos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) {
          if (x.ok) { location.reload(); return; }
          err.textContent = x.j.error || 'No se pudo guardar.'; btn.disabled = false; btn.textContent = 'Guardar mis datos';
        })
        .catch(function () { err.textContent = 'Sin conexión. Intenta de nuevo.'; btn.disabled = false; btn.textContent = 'Guardar mis datos'; });
    });
  })();
  </script>`;
}

// Cuerpo HTML del correo con la credencial. No lleva el QR: se abre con el
// botón (el del invitado vale solo su día; el de los demás cambia solo).
export function emailCredencialHTML(v, urlPublica) {
  const invitado = v.tipo === 'invitado';
  return `<div style="font-family:system-ui,sans-serif;max-width:360px;margin:auto;text-align:center;border:1px solid #dfe4e0;border-radius:14px;padding:24px">
    <img src="cid:logo" alt="Lomas Lindas" width="150" style="display:block;margin:0 auto 6px" />
    <p style="color:#5d6b63;font-size:13px;margin:0 0 16px">Tu credencial de visitante</p>
    <p style="font-size:20px;font-weight:700;color:#1f2a24;margin:0 0 2px">${escape(v.nombre)}</p>
    <p style="color:#5d6b63;margin:0;text-transform:capitalize">${escape(v.tipo || '')}</p>
    ${urlPublica ? `<p style="margin:18px 0 6px"><a href="${urlPublica}" style="display:inline-block;background:#2f6e4f;color:#fff;text-decoration:none;font-weight:800;font-size:17px;padding:14px 22px;border-radius:10px">Abrir mi pase de entrada</a></p>` : ''}
    ${invitado
      ? `<p style="color:#1f2a24;font-size:14px;margin-top:14px">Abre tu pase antes de venir, escribe tu cédula y la placa si te lo pide (el código aparece después) y <b>hazle una captura de pantalla</b> al código: así entras aunque no tengas internet. Vale solo el día de tu visita.</p>
    <p style="color:#5d6b63;font-size:13px;margin-top:10px">En la garita muestra el código y tu cédula.</p>`
      : `<p style="color:#1f2a24;font-size:14px;margin-top:14px">Abre tu pase una vez con internet. Después funciona <b>sin internet</b>: el código cambia solo cada 30 segundos, así que una foto o captura no sirve.</p>
    <p style="color:#5d6b63;font-size:13px;margin-top:10px">Si tienes algún problema en la garita, dile tu nombre al guardia.</p>`}
  </div>`;
}

export function escape(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}
