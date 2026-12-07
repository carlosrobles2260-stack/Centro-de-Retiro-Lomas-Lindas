// Novedades de los proveedores para los residentes («Llegó el hielo», «Hay
// gas», «Cerrado hoy»…). Pedido de Carlos (6-dic-2026): fue al colmado por
// hielo, no había, llegó tres horas después y nadie se enteró.
//
// - Cada proveedor APROBADO puede tener un enlace privado (sin clave) que crea
//   la oficina en Proveedores › «🔗 Enlace para publicar».
// - Desde ese enlace publica en dos toques; el aviso sale en el inicio del
//   portal de los residentes y caduca solo (esta noche, 24 h o 3 días).
// - Al celular solo les llega a quienes tocaron «🔔 Avisarme» en ese proveedor.
// - La oficina, la Directiva y la Presidencia pueden quitar un aviso.
import crypto from 'node:crypto';
import db from './db.js';
import { avisar } from './alertas.js';

export const MAX_TEXTO = 200;
export const MAX_POR_DIA = 8;
const DURACIONES = [['hoy', 'Hasta esta noche'], ['24', '24 horas'], ['72', '3 días']];

export const nuevoToken = () => crypto.randomBytes(16).toString('base64url');

// Fin del día en República Dominicana (UTC-4, sin horario de verano).
function finDeHoyRD(ahora = Date.now()) {
  const local = new Date(ahora - 4 * 3600 * 1000);
  const fin = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 23, 59, 59) + 4 * 3600 * 1000;
  return Math.max(fin, ahora + 3600 * 1000); // al menos una hora
}
export function venceDe(duracion, ahora = Date.now()) {
  if (String(duracion) === '72') return new Date(ahora + 72 * 3600 * 1000).toISOString();
  if (String(duracion) === '24') return new Date(ahora + 24 * 3600 * 1000).toISOString();
  return new Date(finDeHoyRD(ahora)).toISOString();
}

export async function proveedorPorToken(token) {
  const t = String(token || '').trim();
  if (t.length < 16 || t.length > 64) return null;
  return db.get('SELECT * FROM proveedores_servicio WHERE token_publicar = ?', [t]);
}

// Novedades vigentes (de proveedores aprobados), las más nuevas primero.
export async function novedadesVigentes({ proveedorId = null } = {}) {
  const ahora = new Date().toISOString();
  return db.all(
    `SELECT n.id, n.proveedor_id, n.texto, n.vence_en, n.creado_en, p.nombre AS proveedor, p.categorias, p.telefono, p.whatsapp
       FROM novedades_proveedor n JOIN proveedores_servicio p ON p.id = n.proveedor_id
      WHERE n.quitada = 0 AND n.vence_en > ? AND p.estado = 'aprobado' ${proveedorId ? 'AND n.proveedor_id = ?' : ''}
      ORDER BY n.id DESC LIMIT 30`,
    proveedorId ? [ahora, proveedorId] : [ahora],
  );
}

// Limpia el texto y dice qué corregir si no sirve (cada límite dice la solución).
export function revisarTexto(t) {
  const texto = String(t ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (texto.length < 3) return { error: 'Escribe el aviso o toca uno de los botones de arriba.' };
  if (texto.length > MAX_TEXTO) return { error: `El aviso es muy largo (máximo ${MAX_TEXTO} letras). Déjalo corto, por ejemplo: «Llegó el hielo». Si hace falta más, publica dos avisos.` };
  if (/https?:\/\/|www\.|\.(com|net|org|do)\b/i.test(texto)) return { error: 'Sin enlaces de internet: escribe el aviso con palabras. Tu teléfono y WhatsApp ya salen junto al aviso.' };
  return { texto };
}

// Publica una novedad. Si el mismo aviso sigue vigente, solo se renueva (sin
// volver a mandar notificaciones).
export async function publicarNovedad(p, cuerpo = {}) {
  if (p.estado !== 'aprobado') return { status: 403, error: 'Tu enlace está en pausa. Llama a la oficina de la asociación para reactivarlo.' };
  const { texto, error } = revisarTexto(cuerpo.texto);
  if (error) return { status: 400, error };
  const vence = venceDe(cuerpo.duracion);
  const ahora = new Date().toISOString();

  const igual = await db.get(
    'SELECT id FROM novedades_proveedor WHERE proveedor_id = ? AND quitada = 0 AND vence_en > ? AND LOWER(texto) = LOWER(?)',
    [p.id, ahora, texto]);
  if (igual) {
    await db.run('UPDATE novedades_proveedor SET vence_en = ? WHERE id = ?', [vence, igual.id]);
    return { status: 200, ok: true, renovada: true };
  }

  const desde = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const hoy = await db.get('SELECT COUNT(*) AS n FROM novedades_proveedor WHERE proveedor_id = ? AND creado_en >= ?', [p.id, desde.replace('T', ' ').slice(0, 19)]);
  if (Number(hoy?.n) >= MAX_POR_DIA) {
    return { status: 429, error: `Ya publicaste ${MAX_POR_DIA} avisos en las últimas 24 horas: es el máximo, para no llenar de mensajes a los vecinos. Mañana puedes publicar de nuevo. Si es urgente, llama a la oficina de la asociación.` };
  }

  const r = await db.run('INSERT INTO novedades_proveedor (proveedor_id, texto, vence_en) VALUES (?, ?, ?)', [p.id, texto, vence]);
  // Al celular, solo a quienes pidieron «Avisarme» (y siguen activos).
  const subs = await db.all(
    `SELECT s.usuario_id FROM suscripciones_proveedor s JOIN usuarios u ON u.id = s.usuario_id
      WHERE s.proveedor_id = ? AND u.activo = 1`, [p.id]);
  for (const s of subs) {
    avisar(s.usuario_id, {
      tipo: 'proveedor', clave: `nov:${r.lastID}`, enlace: '/?vista=proveedores',
      titulo: `🛒 ${p.nombre}`, mensaje: texto,
    }).catch(() => {});
  }
  return { status: 201, ok: true, avisados: subs.length };
}

export async function quitarNovedad(id, { proveedorId = null, quien = 'proveedor' } = {}) {
  const r = await db.run(
    `UPDATE novedades_proveedor SET quitada = 1, quitada_por = ? WHERE id = ? AND quitada = 0 ${proveedorId ? 'AND proveedor_id = ?' : ''}`,
    proveedorId ? [quien, id, proveedorId] : [quien, id]);
  return r.changes > 0;
}

// Botones rápidos según lo que ofrece el proveedor.
function rapidos(categorias) {
  const c = String(categorias || '').split(',');
  const lista = [];
  const colmado = c.includes('colmado');
  if (colmado) lista.push('🧊 Llegó el hielo', '💧 Llegaron los botellones de agua', '🛵 Delivery disponible ahora', '🕒 Abrimos más tarde hoy', '🔒 Cerrado hoy');
  if (c.includes('gas')) lista.push('🔥 Hay gas: llenamos tanques hoy');
  if (c.includes('comida')) lista.push('🍽️ Plato del día disponible', '🛵 Hacemos delivery al proyecto hoy');
  if (c.includes('agua')) lista.push('💧 Pasamos hoy con botellones de agua');
  if (c.includes('hospedaje')) lista.push('🏨 Hay habitaciones disponibles este fin de semana');
  if (c.includes('taxi') || c.includes('motoconcho')) lista.push('🚕 Disponible ahora en Lomas Lindas', '🌙 Servicio esta noche: escríbenos');
  if (c.includes('medico')) lista.push('🩺 Consultas hoy: escríbenos para cita');
  if (c.includes('farmacia')) lista.push('💊 Delivery de medicinas al proyecto hoy');
  if (c.includes('masajes')) lista.push('💆 Hay turnos de masaje hoy: escríbenos para cita');
  // Técnicos y servicios que vienen al proyecto.
  if (!colmado) lista.push('✅ Disponibles hoy en Lomas Lindas', '📅 Pasamos mañana por el proyecto', '🚫 No disponibles hoy');
  return [...new Set(lista)];
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// Página pública (sin clave) para publicar desde el celular del proveedor.
export async function paginaPublicarHTML(p, token) {
  const pausa = p.estado !== 'aprobado';
  const vigentes = pausa ? [] : await novedadesVigentes({ proveedorId: p.id });
  const subs = await db.get('SELECT COUNT(*) AS n FROM suscripciones_proveedor WHERE proveedor_id = ?', [p.id]);
  const tk = encodeURIComponent(token);
  return `<!doctype html>
<html lang="es"><head>
<!-- Ícono y nombre al «Agregar a inicio» en el iPhone (7-dic-2026). -->
<meta name="apple-mobile-web-app-title" content="Lomas Lindas" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Avisos · ${esc(p.nombre)} · Lomas Lindas</title>
<style>
  body { font-family: system-ui, sans-serif; background: #2f6e4f; margin: 0; padding: 12px; }
  .caja { background: #fff; border-radius: 18px; padding: 16px; max-width: 460px; margin: 0 auto; box-sizing: border-box; }
  h1 { font-size: 20px; color: #1f2a24; margin: 0 0 2px; } .sub { color: #5d6b63; font-size: 14px; margin: 0 0 12px; }
  h2 { font-size: 16px; color: #1f2a24; margin: 16px 0 8px; }
  .rapidos { display: flex; flex-wrap: wrap; gap: 8px; }
  .rapidos button { background: #e8f3ec; color: #1f2a24; border: 1px solid #cfe3d7; border-radius: 999px; padding: 10px 12px; font-size: 15px; }
  .rapidos button.sel { background: #2f6e4f; color: #fff; border-color: #2f6e4f; }
  textarea { width: 100%; box-sizing: border-box; font-family: inherit; font-size: 17px; padding: 10px; border: 1px solid #b9cfc2; border-radius: 10px; margin-top: 10px; }
  .cuenta { font-size: 12px; color: #5d6b63; text-align: right; }
  .durs { display: flex; gap: 6px; } .durs label { flex: 1; text-align: center; border: 1px solid #b9cfc2; border-radius: 10px; padding: 10px 4px; font-size: 14px; }
  .durs input { display: none; } .durs label.sel, .durs label:has(input:checked) { background: #2f6e4f; color: #fff; border-color: #2f6e4f; font-weight: 700; }
  .publicar { width: 100%; margin-top: 14px; background: #2f6e4f; color: #fff; border: 0; border-radius: 12px; padding: 15px; font-size: 18px; font-weight: 800; }
  .publicar:disabled { opacity: .6; }
  .msg { margin-top: 10px; font-weight: 700; font-size: 15px; } .msg.mal { color: #b02020; } .msg.bien { color: #2f6e4f; }
  .nov { border: 1px solid #dfe4e0; border-radius: 12px; padding: 10px; margin-bottom: 8px; display: flex; gap: 8px; align-items: center; }
  .nov div { flex: 1; } .nov small { color: #5d6b63; display: block; margin-top: 2px; }
  .nov button { background: #fff; color: #b02020; border: 1px solid #b02020; border-radius: 8px; padding: 8px 10px; font-size: 14px; }
  .nota { color: #5d6b63; font-size: 13px; margin-top: 14px; }
  .pausa { background: #fde8e8; color: #9b1c1c; border-radius: 12px; padding: 12px; font-weight: 700; }
</style></head>
<body><div class="caja">
  <h1>📢 ${esc(p.nombre)}</h1>
  <p class="sub">Avisos para los propietarios de Lomas Lindas</p>
  ${pausa ? '<div class="pausa">Tu enlace está en pausa. Llama a la oficina de la asociación para reactivarlo.</div>' : `
  <h2>1. Toca un aviso o escribe el tuyo</h2>
  <div class="rapidos">${rapidos(p.categorias).map((t) => `<button type="button">${esc(t)}</button>`).join('')}</div>
  <textarea id="texto" rows="2" maxlength="${MAX_TEXTO}" placeholder="Ej.: Llegó el hielo. Bolsa a RD$100."></textarea>
  <div class="cuenta"><span id="n">0</span>/${MAX_TEXTO}</div>
  <h2>2. ¿Hasta cuándo se ve?</h2>
  <div class="durs">${DURACIONES.map(([k, t]) => `<label><input type="radio" name="dur" value="${k}"${k === 'hoy' ? ' checked' : ''} />${t}</label>`).join('')}</div>
  <button type="button" class="publicar" id="publicar">📢 Publicar aviso</button>
  <div class="msg" id="msg"></div>
  <h2>Tus avisos que se ven ahora</h2>
  <div id="lista">${vigentes.length ? vigentes.map((n) => `<div class="nov"><div>${esc(n.texto)}<small>Se ve hasta: ${esc(horaRD(n.vence_en))}</small></div><button type="button" data-id="${n.id}">Quitar</button></div>`).join('') : '<p class="sub">Ninguno por ahora.</p>'}</div>
  <p class="nota">🔔 ${Number(subs?.n || 0)} vecino(s) reciben tus avisos en el celular. Los demás los ven al abrir la app.<br />Este enlace es solo tuyo: no lo compartas. Si se pierde o lo vio otra persona, pide a la oficina uno nuevo.</p>`}
</div>
<script>
(function () {
  var t = document.getElementById('texto'); if (!t) return;
  var n = document.getElementById('n'), msg = document.getElementById('msg'), btn = document.getElementById('publicar');
  function cuenta() { n.textContent = t.value.length; }
  t.addEventListener('input', cuenta);
  // Marca la duración elegida (también en celulares sin «:has»).
  function marcaDur() { document.querySelectorAll('.durs label').forEach(function (l) { l.classList.toggle('sel', l.querySelector('input').checked); }); }
  document.querySelectorAll('.durs input').forEach(function (i) { i.addEventListener('change', marcaDur); }); marcaDur();
  document.querySelectorAll('.rapidos button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.rapidos button').forEach(function (x) { x.classList.remove('sel'); });
      b.classList.add('sel'); t.value = b.textContent; cuenta();
    });
  });
  function enviar(url, cuerpo) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'No se pudo. Revisa tu internet e intenta de nuevo.'); return j; }); });
  }
  btn.addEventListener('click', function () {
    var dur = (document.querySelector('input[name=dur]:checked') || {}).value || 'hoy';
    btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Publicando…';
    enviar('/suplidor/${tk}/publicar', { texto: t.value, duracion: dur })
      .then(function (j) { msg.className = 'msg bien'; msg.textContent = j.renovada ? '✓ Ese aviso ya estaba: se renovó.' : '✓ ¡Publicado! Ya lo ven los propietarios.'; setTimeout(function () { location.reload(); }, 1500); })
      .catch(function (e) { msg.className = 'msg mal'; msg.textContent = e.message; btn.disabled = false; });
  });
  document.querySelectorAll('#lista button[data-id]').forEach(function (b) {
    b.addEventListener('click', function () {
      b.disabled = true;
      enviar('/suplidor/${tk}/quitar/' + b.getAttribute('data-id'))
        .then(function () { location.reload(); })
        .catch(function (e) { msg.className = 'msg mal'; msg.textContent = e.message; b.disabled = false; });
    });
  });
})();
</script></body></html>`;
}

export function paginaEnlaceInvalidoHTML() {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta name="robots" content="noindex" /><title>Enlace no válido · Lomas Lindas</title></head>
<body style="font-family:system-ui,sans-serif;background:#2f6e4f;margin:0;padding:12px"><div style="background:#fff;border-radius:18px;padding:18px;max-width:420px;margin:0 auto">
<h1 style="font-size:20px;margin:0 0 8px">Este enlace ya no sirve</h1>
<p style="font-size:16px;color:#1f2a24">Puede que la oficina lo haya cambiado por uno nuevo. Pídele a la oficina de la asociación tu enlace actual para publicar avisos.</p>
</div></body></html>`;
}

// «sáb. 6 dic., 11:59 p. m.» en hora de República Dominicana.
function horaRD(iso) {
  try {
    return new Date(iso).toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  } catch { return String(iso); }
}
