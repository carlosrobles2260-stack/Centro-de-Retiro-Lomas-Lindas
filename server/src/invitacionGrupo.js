// Invitación para varios (v152). Pedido de Carlos (11-dic-2026): invitar a un
// grupo grande con UN SOLO enlace, que se manda a varios chats de WhatsApp a
// la vez o a un grupo, en vez de crear y enviar una invitación por persona.
//
// Cómo funciona:
// - Quien invita (propietario o inquilino) crea el enlace con el día, un
//   nombre opcional («Cumpleaños de Ana») y los cupos (máximo 60).
// - Cada persona que abre el enlace escribe su nombre, su cédula (o
//   pasaporte) y la placa del vehículo (o «Vengo a pie»), y si viene alguien
//   más en su vehículo. Se le crea SU PROPIA invitación (con su QR), igual que
//   las demás, y la garita no tiene que pedirle nada.
// - Los cupos se descuentan: cada persona cuenta 1 más los que vienen con ella.
// - Vale solo el día elegido; quien invita puede cerrar el enlace, subir o
//   bajar los cupos y quitar a alguien de su lista.
// - Si alguien vuelve a abrir el enlace y escribe la misma cédula, se le
//   muestra su invitación (no se duplica).
import crypto from 'node:crypto';
import db, { generarCodigo, hoyRD } from './db.js';
import { normalizarDocumento, esPasaporte } from './documento.js';
import { normalizarPlaca } from './acceso.js';
import { normalizarNombre } from './datosInvitado.js';
import { logoDataUrl, escape } from './credencial.js';
import { fechaLarga } from './paseOffline.js';
import { avisar } from './alertas.js';
import { normalizarTelefono } from './telefono.js';

export const MAX_CUPOS = 60;

export const nuevoToken = () => crypto.randomBytes(12).toString('base64url');

// Intentos por dirección (evita abusos del enlace público).
const VENTANA_MS = 15 * 60 * 1000;
const MAX_POR_IP = 30;
const intentos = new Map();
function permitido(ip) {
  const ahora = Date.now();
  const l = (intentos.get(ip) || []).filter((t) => ahora - t < VENTANA_MS);
  l.push(ahora);
  intentos.set(ip, l);
  return l.length <= MAX_POR_IP;
}
setInterval(() => {
  const ahora = Date.now();
  for (const [k, l] of intentos) if (!l.some((t) => ahora - t < VENTANA_MS)) intentos.delete(k);
}, VENTANA_MS).unref();

export async function grupoPorToken(token) {
  if (!token || String(token).length > 40) return null;
  return db.get(
    `SELECT g.*, COALESCE(g.anfitrion_texto, u.nombre, p.nombre) AS anfitrion
       FROM invitaciones_grupo g
       LEFT JOIN propietarios p ON p.id = g.propietario_id
       LEFT JOIN usuarios u ON u.id = g.inquilino_id
      WHERE g.token = ?`,
    [String(token)]
  );
}

// Personas ya registradas (cada invitado cuenta 1 + sus acompañantes).
export async function cuposUsados(grupoId) {
  const r = await db.get('SELECT COUNT(*) AS n, COALESCE(SUM(acompanantes), 0) AS a FROM visitantes WHERE grupo_id = ?', [grupoId]);
  return Number(r?.n || 0) + Number(r?.a || 0);
}

export async function estadoGrupo(g) {
  const usados = await cuposUsados(g.id);
  const dia = String(g.fecha_visita).slice(0, 10);
  return {
    usados,
    restantes: Math.max(0, Number(g.cupos) - usados),
    vencida: dia < hoyRD(),
    cerrada: Number(g.activo) !== 1,
    dia,
  };
}

// POST /inv/:token/registro  { nombre, documento, placa, a_pie, acompanantes }
export async function registrarEnGrupo(token, body, ip) {
  if (!permitido(ip)) return { status: 429, error: 'Demasiados intentos desde este celular. Espera unos minutos y vuelve a intentarlo.' };
  const g = await grupoPorToken(token);
  if (!g) return { status: 404, error: 'Esta invitación no existe. Pide a quien te invitó que te mande el enlace otra vez.' };
  const est = await estadoGrupo(g);

  // ¿Ya se registró con esta cédula? Se le muestra su invitación.
  const doc = normalizarDocumento(body?.documento, { pasaporte: esPasaporte(body) });
  if (doc.error) return { status: 400, error: doc.error };
  if (!doc.valor) return { status: 400, error: 'Escribe tu cédula (si eres extranjero, toca «¿Eres extranjero?» y escribe tu pasaporte).' };
  const ya = await db.get('SELECT codigo FROM visitantes WHERE grupo_id = ? AND documento = ?', [g.id, doc.valor]);
  if (ya) return { status: 200, ok: true, codigo: ya.codigo, ya: true };

  if (est.cerrada) return { status: 409, error: 'Quien te invitó cerró esta invitación. Si vas a ir, pídele que te invite de nuevo.' };
  if (est.vencida) return { status: 409, error: `Esta invitación era para el ${fechaLarga(est.dia)} y ya pasó. Pide a quien te invitó una invitación nueva.` };

  const n = normalizarNombre(body?.nombre);
  if (n.error) return { status: 400, error: n.error };
  let placa = null;
  if (!body?.a_pie) {
    placa = normalizarPlaca(body?.placa);
    if (!placa || placa.length < 4) return { status: 400, error: 'Escribe la placa del vehículo en que vienes, o marca «Vengo a pie».' };
  }
  const tel = normalizarTelefono(body?.telefono);
  if (tel.error) return { status: 400, error: tel.error };
  const acompanantes = Math.max(0, Math.trunc(Number(body?.acompanantes) || 0));
  if (1 + acompanantes > est.restantes) {
    return {
      status: 409,
      error: est.restantes === 0
        ? 'Ya se llenaron los cupos de esta invitación. Pídele a quien te invitó que agregue más cupos o que te invite aparte.'
        : `Solo ${est.restantes === 1 ? 'queda 1 cupo' : `quedan ${est.restantes} cupos`} (contándote a ti). Pon menos acompañantes, o pídele a quien te invitó que agregue más cupos.`,
    };
  }

  const codigo = generarCodigo();
  const info = await db.run(
    `INSERT INTO visitantes (nombre, documento, tipo, propietario_id, placa_vehiculo, codigo, inquilino_id, acompanantes,
       nombre_pendiente, fecha_visita, invitado_por, grupo_id, datos_invitado_en, telefono)
     VALUES (?, ?, 'invitado', ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
    [n.valor, doc.valor, g.propietario_id, placa, codigo, g.inquilino_id || null, acompanantes,
      est.dia, g.creado_por || null, g.id, new Date().toISOString(), tel.valor]
  );
  // Aviso a quien invitó (campanita y celular), uno por persona registrada.
  if (g.creado_por) {
    const usados = est.usados + 1 + acompanantes;
    avisar(g.creado_por, {
      tipo: 'visita', clave: `grupo-reg:${info.lastID}`, enlace: g.propietario_id ? '/?vista=invitados' : '/visitas',
      titulo: g.propietario_id
        ? `👥 ${n.valor} aceptó tu invitación${acompanantes ? ` (+${acompanantes})` : ''}`
        : `👥 ${n.valor} se registró${acompanantes ? ` (+${acompanantes})` : ''} · ${g.anfitrion_texto || 'grupo de la oficina'}`,
      mensaje: `${g.titulo ? `«${g.titulo}» · ` : ''}${usados} de ${g.cupos} cupos · ${fechaLarga(est.dia)}`,
    }).catch(() => {});
  }
  return { status: 201, ok: true, codigo };
}

// Página pública del enlace para varios.
export function paginaGrupoHTML(g, est) {
  const logo = logoDataUrl();
  const tk = encodeURIComponent(g.token);
  const titulo = g.titulo ? escape(g.titulo) : '';
  const maxAcomp = Math.max(0, Math.min(MAX_CUPOS, est.restantes - 1));
  const abierta = !est.cerrada && !est.vencida && est.restantes > 0;
  const motivo = est.cerrada ? 'Quien te invitó cerró esta invitación.'
    : est.vencida ? `Esta invitación era para el ${escape(fechaLarga(est.dia))} y ya pasó.`
    : 'Ya se llenaron los cupos de esta invitación.';
  return `<!doctype html>
<html lang="es"><head>
<meta name="apple-mobile-web-app-title" content="Lomas Lindas" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Invitación · Lomas Lindas</title>
<style>
  body { font-family: system-ui, sans-serif; background: #2f6e4f; margin: 0; padding: 12px; display: flex; min-height: 100vh; min-height: 100dvh;
    box-sizing: border-box; align-items: center; justify-content: center; -webkit-tap-highlight-color: transparent; }
  .carnet { background: #fff; border-radius: 18px; padding: 16px 18px; max-width: 380px; width: 100%; box-sizing: border-box; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
  .logo { width: 84px; margin: 0 auto 2px; display: block; }
  .invitado { font-size: 20px; font-weight: 800; color: #1f2a24; margin: 6px 0 4px; }
  .evento { font-size: 17px; font-weight: 800; color: #2f6e4f; margin: 2px 0 4px; }
  .dato { color: #5d6b63; font-size: 14px; }
  .cupos { display: inline-block; margin-top: 8px; background: #e8f3ec; color: #2f6e4f; border-radius: 999px; padding: 4px 12px; font-weight: 800; font-size: 13px; }
  .paso { background: #fff7e6; color: #7a4a00; border-radius: 12px; padding: 10px; font-size: 14px; font-weight: 700; margin-top: 12px; }
  .cerrada { background: #fde8e8; color: #9b1c1c; border-radius: 12px; padding: 12px; font-size: 15px; font-weight: 700; margin-top: 12px; }
  .datos { margin-top: 12px; text-align: left; background: #f3f8f5; border: 1px solid #cfe3d7; border-radius: 14px; padding: 14px; }
  .datos h2 { font-size: 16px; color: #1f2a24; margin: 0 0 4px; }
  .datos p { font-size: 13px; color: #5d6b63; margin: 0 0 6px; }
  .datos label { display: block; font-size: 13px; font-weight: 700; color: #1f2a24; margin: 12px 0 4px; }
  .datos input[type=text], .datos input[type=tel] { width: 100%; box-sizing: border-box; font-size: 19px; font-weight: 700; padding: 10px; border: 1px solid #b9cfc2; border-radius: 10px; }
  .datos #cedula, .datos #placa { text-transform: uppercase; letter-spacing: 1px; }
  .chk { display: flex !important; align-items: center; gap: 8px; font-weight: 400 !important; margin-top: 8px !important; }
  .chk input { width: 20px; height: 20px; }
  .enlace { background: none; border: 0; color: #2f6e4f; text-decoration: underline; font-size: 13px; padding: 4px 0; cursor: pointer; }
  .aviso { font-size: 13px; margin-top: 4px; font-weight: 700; }
  .aviso.mal { color: #b45309; } .aviso.bien { color: #2f6e4f; }
  .contador { display: flex; align-items: center; gap: 10px; }
  .contador button { width: 44px; height: 44px; border-radius: 10px; border: 1px solid #b9cfc2; background: #fff; font-size: 22px; font-weight: 800; color: #2f6e4f; }
  .contador output { min-width: 36px; text-align: center; font-size: 22px; font-weight: 800; }
  .guardar { width: 100%; margin-top: 16px; background: #2f6e4f; color: #fff; border: 0; border-radius: 10px; padding: 14px; font-size: 17px; font-weight: 800; }
  .error { color: #b02020; font-weight: 700; font-size: 14px; margin-top: 10px; }
  .ya { font-size: 12px; color: #5d6b63; margin-top: 10px; text-align: center; }
</style></head>
<body><div class="carnet">
  ${logo ? `<img class="logo" src="${logo}" alt="Lomas Lindas" />` : '<h1>Centro de Retiro Lomas Lindas</h1>'}
  <div class="invitado">📲 ¡Estás invitado!</div>
  ${titulo ? `<div class="evento">🎉 ${titulo}</div>` : ''}
  ${g.anfitrion ? `<div class="dato">Te invita: <strong>${escape(g.anfitrion)}</strong></div>` : ''}
  <div class="dato" style="margin-top:4px">📅 ${escape(fechaLarga(est.dia))}</div>
  ${abierta ? `<div class="cupos">Quedan ${est.restantes} cupo${est.restantes === 1 ? '' : 's'}</div>
  <div class="paso">Cada persona abre este enlace y escribe <u>sus propios</u> datos. Al tocar «Guardar» aparece tu código para entrar.</div>` : `<div class="cerrada">${motivo}<br />Si vas a ir, pídele a quien te invitó que te invite de nuevo.</div>`}
  <form class="datos" id="datos" autocomplete="off">
    <h2>📝 ${abierta ? 'Tus datos' : '¿Ya te registraste? Busca tu código'}</h2>
    ${abierta ? `<p>Así la garita solo los compara al llegar y entras más rápido.</p>
    <label for="nombre">👤 Tu nombre y apellido</label>
    <input type="text" id="nombre" autocomplete="name" maxlength="80" placeholder="Ej.: Juan Pérez" />` : '<p>Escribe tu cédula y toca «Buscar».</p>'}
    <label for="cedula" id="lbl-cedula">🪪 Tu cédula</label>
    <input type="text" id="cedula" inputmode="numeric" maxlength="20" placeholder="000-0000000-0" />
    <div class="aviso" id="aviso-cedula"></div>
    <button type="button" class="enlace" id="cambio-doc">¿Eres extranjero? Escribe tu pasaporte</button>
    ${abierta ? `<label for="placa">🚗 Placa del vehículo en que vienes</label>
    <input type="text" id="placa" maxlength="12" placeholder="Ej.: A123456" />
    <label class="chk"><input type="checkbox" id="a-pie" /> Vengo a pie (sin vehículo)</label>
    <label for="telefono">📱 Tu WhatsApp (opcional)</label>
    <input type="tel" id="telefono" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="Ej.: 809-555-0123" />
    <p style="margin:4px 0 0">Para que quien te invitó pueda avisarte si algo cambia.</p>
    ${maxAcomp > 0 ? `<label>👥 ¿Viene alguien más contigo en tu vehículo?</label>
    <div class="contador"><button type="button" id="menos" aria-label="Uno menos">−</button><output id="acomp">0</output><button type="button" id="mas" aria-label="Uno más">+</button></div>
    <p id="nota-acomp" style="margin-top:6px">Vienes solo.</p>` : ''}` : ''}
    <div class="error" id="error"></div>
    <button type="submit" class="guardar" id="guardar">${abierta ? 'Guardar mis datos' : 'Buscar mi código'}</button>
    ${abierta ? '<p class="ya">¿Ya te registraste antes? Escribe solo tu cédula y toca «Guardar»: te mostramos tu código.</p>' : ''}
  </form>
</div>
<script>
(function () {
  var MAX = ${maxAcomp};
  var f = document.getElementById('datos'), nom = document.getElementById('nombre'), ced = document.getElementById('cedula');
  var placa = document.getElementById('placa'), aPie = document.getElementById('a-pie'), err = document.getElementById('error'), btn = document.getElementById('guardar');
  var acompEl = document.getElementById('acomp'), acomp = 0, pasaporte = false;
  var textoBoton = btn.textContent;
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
    var r = revisar(ced.value), a = document.getElementById('aviso-cedula');
    a.className = 'aviso ' + (r.error || r.aviso ? 'mal' : 'bien');
    a.textContent = r.vacio ? '' : (r.error || r.aviso) ? '⚠ ' + (r.error || r.aviso) : '✓ ' + r.valor;
  }
  ced.addEventListener('input', pintar);
  document.getElementById('cambio-doc').addEventListener('click', function () {
    pasaporte = !pasaporte; ced.value = ''; pintar();
    ced.setAttribute('inputmode', pasaporte ? 'text' : 'numeric');
    ced.placeholder = pasaporte ? 'Ej.: AB1234567' : '000-0000000-0';
    document.getElementById('lbl-cedula').textContent = pasaporte ? '🪪 Tu pasaporte' : '🪪 Tu cédula';
    this.textContent = pasaporte ? 'Tengo cédula dominicana' : '¿Eres extranjero? Escribe tu pasaporte';
  });
  if (aPie) aPie.addEventListener('change', function () { placa.disabled = aPie.checked; if (aPie.checked) placa.value = ''; });
  function ponerAcomp(n) {
    acomp = Math.max(0, Math.min(MAX, n)); acompEl.textContent = acomp;
    document.getElementById('nota-acomp').textContent = acomp === 0 ? 'Vienes solo.' : 'Vienen ' + (acomp + 1) + ' en total (tú y ' + acomp + ' más).';
  }
  if (acompEl) {
    document.getElementById('menos').addEventListener('click', function () { ponerAcomp(acomp - 1); });
    document.getElementById('mas').addEventListener('click', function () { ponerAcomp(acomp + 1); });
  }
  f.addEventListener('submit', function (e) {
    e.preventDefault(); err.textContent = '';
    var r = revisar(ced.value);
    if (r.vacio) { err.textContent = 'Escribe tu cédula (si eres extranjero, toca «¿Eres extranjero?» y escribe tu pasaporte).'; ced.focus(); return; }
    if (r.error) { err.textContent = r.error; ced.focus(); return; }
    var cuerpo = { documento: r.valor };
    if (pasaporte) cuerpo.documento_tipo = 'pasaporte';
    var soloBuscar = !nom || (!nom.value.trim() && !(placa && placa.value.trim()) && !(aPie && aPie.checked));
    if (!soloBuscar) {
      var n = nom.value.replace(/\\s+/g, ' ').trim();
      if (n.length < 3 || n.indexOf(' ') < 0) { err.textContent = 'Escribe tu nombre y tu apellido (ej.: Juan Pérez).'; nom.focus(); return; }
      if (!(aPie && aPie.checked) && !placa.value.trim()) { err.textContent = 'Escribe la placa del vehículo en que vienes, o marca «Vengo a pie».'; placa.focus(); return; }
      if (r.aviso && !confirm('El último dígito de la cédula no cuadra. ¿Está bien escrita?')) return;
      cuerpo.nombre = n;
      if (aPie && aPie.checked) cuerpo.a_pie = true; else cuerpo.placa = placa.value;
      cuerpo.acompanantes = acomp;
      var tel = document.getElementById('telefono');
      if (tel && tel.value.trim()) cuerpo.telefono = tel.value;
    }
    btn.disabled = true; btn.textContent = 'Guardando…';
    fetch('/inv/${tk}/registro', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
      .then(function (x) { return x.json().then(function (j) { return { ok: x.ok, j: j }; }); })
      .then(function (x) {
        if (x.ok && x.j.codigo) { location.href = '/credencial/' + encodeURIComponent(x.j.codigo); return; }
        err.textContent = (x.j && x.j.error) || 'No se pudo guardar. Intenta de nuevo.'; btn.disabled = false; btn.textContent = textoBoton;
      })
      .catch(function () { err.textContent = 'Sin conexión. Revisa tu internet e intenta de nuevo.'; btn.disabled = false; btn.textContent = textoBoton; });
  });
})();
</script>
</body></html>`;
}
