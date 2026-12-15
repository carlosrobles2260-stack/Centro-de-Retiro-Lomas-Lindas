// Rutas del control de acceso por QR dinámico.
import { Router } from 'express';
import { avisarLlegadaVisita } from '../avisoVisita.js';
import db, { SQL, hoyRD } from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';
import { generarCodigo } from '../db.js';
import { generarPaseQr, registrarAcceso, registrarSalidaManual, ultimaEntrada, estadoSujeto, probarBarrera, codigoInquilino, verificarPase, normalizarPlaca, datosPaseOffline } from '../acceso.js';
import { leerHoraReal, fechaAccesos } from '../horaReal.js';
import { pendientesDelAnfitrion, entraronConEl, companerosDentro, registrarEntradaCon } from '../entroCon.js';
import { ms as msFecha } from '../acompanantes.js';
import { personasDentro } from '../presencia.js';
import { saldoAcompanantes, horaRD, diaRDde } from '../acompanantes.js';
import { invitadosEsperadosHoy, invitadosProximos } from '../esperados.js';
import { normalizarDocumento, ocultarDocumento, esPasaporte } from '../documento.js';
import { puede } from '../permisos.js';

const router = Router();

// POST /api/acceso/probar-barrera  { punto }  -> señal de apertura de prueba a un brazo.
router.post('/probar-barrera', requiereRol('administracion'), ah(async (req, res) => {
  const punto = String(req.body?.punto || 'entrada').trim();
  res.json({ barrera: await probarBarrera(punto), punto });
}));

// GET /api/acceso/puente  -> estado del puente de la caseta (modo 'local').
router.get('/puente', requiereRol('administracion'), ah(async (req, res) => {
  const filas = await db.all("SELECT clave, valor FROM configuracion WHERE clave IN ('acceso_barrera_modo','acceso_bridge_token','acceso_bridge_visto','acceso_pulso_ms','acceso_puntos')");
  const c = {}; for (const f of filas) c[f.clave] = f.valor;
  const visto = Number(c.acceso_bridge_visto || 0);
  const haceMs = visto ? Date.now() - visto : null;
  res.json({
    modo: c.acceso_barrera_modo || 'directo',
    token: c.acceso_bridge_token || '',
    pulso_ms: c.acceso_pulso_ms || '1200',
    puntos: String(c.acceso_puntos || 'entrada,salida,propietarios').split(',').map((p) => p.trim()).filter(Boolean),
    visto_ms: visto || null,
    hace_segundos: haceMs != null ? Math.round(haceMs / 1000) : null,
    conectado: haceMs != null && haceMs < 15000, // consultó hace menos de 15s
  });
}));

// POST /api/acceso/regenerar-token-puente  -> genera un token nuevo para el puente.
router.post('/regenerar-token-puente', requiereRol('administracion'), ah(async (req, res) => {
  const token = generarCodigo() + generarCodigo().slice(3);
  const existe = await db.get("SELECT clave FROM configuracion WHERE clave = 'acceso_bridge_token'");
  if (existe) await db.run("UPDATE configuracion SET valor = ? WHERE clave = 'acceso_bridge_token'", [token]);
  else await db.run("INSERT INTO configuracion (clave, valor) VALUES ('acceso_bridge_token', ?)", [token]);
  res.json({ token });
}));

// GET /api/acceso/mi-qr  -> pase (QR) rotativo del residente (propietario o inquilino).
router.get('/mi-qr', ah(async (req, res) => {
  if (!['propietario', 'inquilino', 'admin'].includes(req.usuario?.rol)) {
    return res.status(403).json({ error: 'Solo disponible para residentes.' });
  }
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: 'Esta cuenta no está vinculada a una propiedad.' });
  // El inquilino usa su propia credencial, no la del propietario.
  if (req.usuario.rol === 'inquilino') {
    const codigo = await codigoInquilino(req.usuario.id);
    if (!codigo) return res.status(404).json({ error: 'No se encontró tu usuario.' });
    const u = await db.get(
      'SELECT u.nombre, p.propiedad FROM usuarios u LEFT JOIN propietarios p ON p.id = u.propietario_id WHERE u.id = ?',
      [req.usuario.id]
    );
    return res.json({
      titular: u?.nombre, detalle: ['Inquilino', u?.propiedad].filter(Boolean).join(' · '),
      ...(await generarPaseQr('inquilino', codigo)),
      offline: datosPaseOffline('inquilino', codigo), ahora: Date.now(),
    });
  }
  const prop = await db.get('SELECT nombre, codigo FROM propietarios WHERE id = ?', [propId]);
  if (!prop?.codigo) return res.status(404).json({ error: 'Tu casa todavía no tiene código de acceso. Pídele a la administración que lo cree (menú ☰ › «Contactos de interés»).' });
  // `offline`: con esto el celular crea su código cada 30 s aunque no tenga
  // señal en el portón; `ahora` le corrige la hora si la tiene mal.
  res.json({
    titular: prop.nombre, ...(await generarPaseQr('propietario', prop.codigo)),
    offline: datosPaseOffline('propietario', prop.codigo), ahora: Date.now(),
  });
}));

// POST /api/acceso/registrar  { token }  -> valida el pase y registra entrada/salida.
// Lo usa el escáner del portón (operador autenticado: guardia/administración).
router.post('/registrar', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion', 'admin'), ah(async (req, res) => {
  const { token, punto, solo_residentes } = req.body || {};
  if (!token) return res.status(400).json({ error: 'Falta el pase (token).' });
  const opciones = solo_residentes ? { tiposPermitidos: ['propietario', 'inquilino'] } : {};
  try {
    const r = await registrarAcceso(token, req.usuario?.id ?? null, punto || null, opciones);
    // Invitado que ENTRA: aviso al propietario (campanita + celular). No espera.
    // Si vuelve a entrar el mismo día, el aviso sale al confirmar la garita
    // (así dice con cuántos acompañantes volvió).
    if (r.direccion === 'entrada' && r.sujeto?.tipo === 'visitante' && !r.reingreso) {
      avisarLlegadaVisita({ visitante_id: r.sujeto.id, placa: r.placa_declarada, clave: `acceso:${r.acceso_id}:entrada` });
    }
    // «Entró con…»: al entrar, otros invitados del mismo propietario que aún no
    // llegan (¿vienen en el carro?); al salir, los que entraron con él.
    if (r.sujeto?.tipo === 'visitante' && r.confirmar_entrada) r.pendientes_anfitrion = await pendientesDelAnfitrion(r.sujeto.id);
    if (r.sujeto?.tipo === 'visitante' && r.direccion === 'salida') {
      r.salen_con = await entraronConEl(r.sujeto.id);
      if (r.salen_con.length) r.confirmar_salida = true;
    }
    res.status(201).json({ ok: true, ...r });
  } catch (e) {
    // Nota: un pase inválido NO devuelve 401 (eso lo reserva la sesión del operador).
    const estado = e.code === 'pase' ? 400 : e.code === 'reuso' ? 409 : (e.code === 'inactivo' || e.code === 'tipo' || e.code === 'documento') ? 403 : 404;
    res.status(estado).json({ error: e.message, code: e.code || 'error' });
  }
}));

// GET /api/acceso/estado?tipo=&codigo=  -> dirección sugerida (dentro/fuera).
router.get('/estado', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  const { tipo, codigo } = req.query;
  const r = await estadoSujeto(tipo, codigo);
  if (!r) return res.status(404).json({ error: 'Credencial no encontrada' });
  res.json(r);
}));

// PATCH /api/acceso/:id/acompanantes  { cantidad }
// La garita confirma cuántos acompañantes entraron con el invitado (0 al
// máximo que autorizó quien invitó).
router.patch('/:id/acompanantes', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  const a = await db.get(
    `SELECT a.id, a.direccion, v.id AS visitante_id, v.acompanantes AS autorizados FROM accesos a
       JOIN visitantes v ON a.tipo_sujeto = 'visitante' AND v.id = a.sujeto_id
      WHERE a.id = ?`,
    [req.params.id],
  );
  if (!a || a.direccion !== 'entrada') return res.status(404).json({ error: 'Entrada no encontrada.' });
  const n = Math.trunc(Number(req.body?.cantidad));
  if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: 'Cantidad no válida.' });
  const tope = await topeEntrada(a);
  if (n > tope.cupo) return res.status(400).json({ error: tope.mensaje });
  await db.run('UPDATE accesos SET acompanantes = ? WHERE id = ?', [n, a.id]);
  res.json({ ok: true, acompanantes: n });
}));

// PATCH /api/acceso/:id/confirmar-entrada  { acompanantes, placa, a_pie }
// La garita confirma la entrada de un invitado: cuántos acompañantes entraron
// (0 al máximo autorizado) y la placa del auto en que llegó (o que vino a pie).
// Si la ficha del invitado no tenía placa, se le guarda.
router.patch('/:id/confirmar-entrada', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  const a = await db.get(
    `SELECT a.id, a.direccion, a.fecha, a.acompanantes AS anotados, v.id AS visitante_id, v.acompanantes AS autorizados, v.placa_vehiculo, v.documento FROM accesos a
       JOIN visitantes v ON a.tipo_sujeto = 'visitante' AND v.id = a.sujeto_id
      WHERE a.id = ?`,
    [req.params.id],
  );
  if (!a || a.direccion !== 'entrada') return res.status(404).json({ error: 'Entrada no encontrada.' });
  const cambios = {};
  if (req.body?.acompanantes !== undefined) {
    const n = Math.trunc(Number(req.body.acompanantes));
    if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: 'Cantidad no válida.' });
    const tope = await topeEntrada(a);
    if (n > tope.cupo) return res.status(400).json({ error: tope.mensaje });
    cambios.acompanantes = n;
  }
  if (req.body?.a_pie) cambios.placa = null;
  else if (req.body?.placa !== undefined) {
    const placa = normalizarPlaca(req.body.placa);
    if (!placa) return res.status(400).json({ error: 'Escribe la placa o marca «Llegó a pie».' });
    if (placa.length < 4) return res.status(400).json({ error: 'La placa parece incompleta.' });
    cambios.placa = placa;
  }
  // Cédula / pasaporte (recomendada, no obligatoria). Si la ficha no la tenía,
  // la garita la escribe del documento físico y queda verificada.
  let documentoNuevo = null;
  if (req.body?.documento !== undefined && String(req.body.documento).trim()) {
    const d = normalizarDocumento(req.body.documento, { pasaporte: esPasaporte(req.body) });
    if (d.error) return res.status(400).json({ error: d.error });
    if (a.documento && d.valor !== a.documento) {
      return res.status(400).json({ error: 'Este invitado ya tiene una cédula registrada; si no coincide, avisa a la oficina.' });
    }
    documentoNuevo = d.valor;
    cambios.documento = d.valor;
    cambios.documento_verificado = 1;
  } else if (req.body?.documento_verificado !== undefined) {
    if (req.body.documento_verificado && !a.documento) return res.status(400).json({ error: 'No hay cédula registrada que verificar.' });
    cambios.documento_verificado = req.body.documento_verificado ? 1 : 0;
  }
  const campos = Object.keys(cambios);
  if (campos.length) {
    await db.run(`UPDATE accesos SET ${campos.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...campos.map((c) => cambios[c]), a.id]);
  }
  if (cambios.placa && !normalizarPlaca(a.placa_vehiculo)) {
    await db.run('UPDATE visitantes SET placa_vehiculo = ? WHERE id = ?', [cambios.placa, a.visitante_id]);
  }
  if (documentoNuevo && !a.documento) {
    await db.run('UPDATE visitantes SET documento = ? WHERE id = ?', [documentoNuevo, a.visitante_id]);
  }
  // ¿Volvió a entrar hoy? Aviso al anfitrión con cuántos acompañantes volvió.
  const antes = await db.get(
    `SELECT id FROM accesos WHERE tipo_sujeto = 'visitante' AND sujeto_id = ? AND direccion = 'entrada' AND id < ?
       AND ${SQL.diaRD('fecha')} = ?`,
    [a.visitante_id, a.id, diaRDde(a.fecha)]
  );
  if (antes) {
    const salio = await db.get("SELECT fecha FROM accesos WHERE tipo_sujeto = 'visitante' AND sujeto_id = ? AND direccion = 'salida' AND id < ? ORDER BY id DESC LIMIT 1", [a.visitante_id, a.id]);
    avisarLlegadaVisita({
      visitante_id: a.visitante_id, placa: cambios.placa ?? null, clave: `acceso:${a.id}:reingreso`,
      reingreso: { acompanantes: cambios.acompanantes ?? (Number(a.anotados) || 0), salio_a: salio ? horaRD(salio.fecha) : null },
    });
  }
  // Otros invitados del mismo propietario que venían en el carro: cada uno con
  // su propia entrada y «entró con» este invitado (ver entroCon.js).
  const tambien = [];
  for (const t of (Array.isArray(req.body?.tambien) ? req.body.tambien : []).slice(0, 20)) {
    try {
      const r = await registrarEntradaCon({
        visitanteId: Number(t?.id), conId: a.visitante_id, acompanantes: t?.acompanantes || 0,
        fechaMs: msFecha(a.fecha) || null, usuarioId: req.usuario?.id ?? null, placa: cambios.placa ?? null, barrera: 'con_otro',
      });
      tambien.push(r);
      avisarLlegadaVisita({ visitante_id: r.id, placa: cambios.placa ?? null, clave: `acceso:${r.acceso_id}:entrada` });
    } catch (e) {
      tambien.push({ id: Number(t?.id), error: e.message });
    }
  }
  const { documento: _d, ...resto } = cambios; // la respuesta no repite el documento completo
  res.json({ ok: true, ...resto, documento_registrado: !!(documentoNuevo || a.documento), tambien });
}));

// Cupo de acompañantes de una entrada: lo autorizado menos los que siguen
// dentro de una entrada anterior (sin contar esta). El mensaje dice qué hacer.
async function topeEntrada(a) {
  const autorizados = Math.max(0, Number(a.autorizados) || 0);
  const quedan = await saldoAcompanantes(a.visitante_id, { antesDe: a.id });
  const cupo = Math.max(0, autorizados - quedan);
  const yaSalieron = 'Si ya salieron, márcalos en «Personas dentro» › «Ya salieron» y vuelve a escanear.';
  const mensaje = quedan > 0
    ? (cupo > 0
      ? `Solo pueden entrar ${cupo} acompañante${cupo === 1 ? '' : 's'} más: ${quedan} de los ${autorizados} autorizados siguen dentro desde su entrada anterior. ${yaSalieron}`
      : `No pueden entrar más acompañantes: los ${autorizados} autorizados siguen dentro desde su entrada anterior. ${yaSalieron}`)
    : `Solo están autorizados ${autorizados} acompañante${autorizados === 1 ? '' : 's'}. Si vienen más, el propietario debe aumentar el número en su invitación.`;
  return { cupo, quedan, mensaje };
}

// PATCH /api/acceso/:id/confirmar-salida  { acompanantes }
// La garita confirma cuántos acompañantes salen con el invitado (0 a los que
// tiene dentro). Los que se quedan siguen contando como «dentro».
router.patch('/:id/confirmar-salida', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  const a = await db.get(
    "SELECT id, sujeto_id, direccion FROM accesos WHERE id = ? AND tipo_sujeto = 'visitante'",
    [req.params.id],
  );
  if (!a || a.direccion !== 'salida') return res.status(404).json({ error: 'Salida no encontrada. Vuelve a escanear el QR en el carril «Salida».' });
  const dentro = await saldoAcompanantes(a.sujeto_id, { antesDe: a.id });
  const n = Math.trunc(Number(req.body?.acompanantes));
  if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: 'Cantidad no válida.' });
  if (n > dentro) return res.status(400).json({ error: `Solo tiene ${dentro} acompañante${dentro === 1 ? '' : 's'} dentro: no pueden salir más.` });
  await db.run('UPDATE accesos SET acompanantes = ? WHERE id = ?', [n, a.id]);
  // Los que entraron en su carro y salen con él (marcados por el guardia).
  const pedidos = new Set((Array.isArray(req.body?.tambien) ? req.body.tambien : []).map(Number));
  const salieronCon = [];
  if (pedidos.size) {
    for (const c of await entraronConEl(a.sujeto_id)) {
      if (!pedidos.has(c.id)) continue;
      if (await registrarSalidaManual(c.id, req.usuario?.id ?? null)) salieronCon.push(c.nombre);
    }
  }
  res.json({ ok: true, salen: n, quedan: dentro - n, salieron_con: salieronCon });
}));

// POST /api/acceso/visitante/:id/salida-manual
// El visitante se fue sin escanear y sigue «dentro»: se registra su salida (y
// la de sus acompañantes) sin abrir la barrera. Botón «Marcar salida».
// Con { hora } (ISO): la hora REAL en que salió, si se marca después (ver horaReal.js).
router.post('/visitante/:id/salida-manual', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  const h = leerHoraReal(req.body?.hora, { noAntesDe: await ultimaEntrada(req.params.id), que: 'salida' });
  if (h.error) return res.status(400).json({ error: h.error });
  const r = await registrarSalidaManual(req.params.id, req.usuario?.id ?? null, h.ms);
  if (!r) return res.status(409).json({ error: 'Esta persona ya no figura dentro: su salida ya estaba registrada (quizás desde otra pantalla o en la garita). No hace falta registrarla otra vez.' });
  res.status(201).json(r);
}));

// GET /api/acceso/visitante/:id/con-quien  -> para «Ya está dentro»: el
// invitado y los invitados del mismo propietario que están dentro ahora.
router.get('/visitante/:id/con-quien', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  const v = await db.get('SELECT id, nombre, acompanantes FROM visitantes WHERE id = ?', [req.params.id]);
  if (!v) return res.status(404).json({ error: 'No se encontró esa invitación. Toca «Actualizar».' });
  res.json({ invitado: { id: v.id, nombre: v.nombre, acompanantes: Number(v.acompanantes) || 0 }, companeros: await companerosDentro(v.id) });
}));

// POST /api/acceso/visitante/:id/ya-dentro  { con, hora, acompanantes }
// Está dentro pero su entrada no se registró (entró en el carro de otro
// invitado, o la garita estuvo sin sistema). Se registra con la hora real y
// con quién entró, sin abrir la barrera. Botón «Ya está dentro».
router.post('/visitante/:id/ya-dentro', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  const h = leerHoraReal(req.body?.hora, { que: 'entrada' });
  if (h.error) return res.status(400).json({ error: h.error });
  try {
    const r = await registrarEntradaCon({
      visitanteId: Number(req.params.id), conId: req.body?.con ? Number(req.body.con) : null,
      acompanantes: req.body?.acompanantes || 0, fechaMs: h.ms, usuarioId: req.usuario?.id ?? null,
    });
    res.status(201).json({ ok: true, ...r });
  } catch (e) {
    res.status(409).json({ error: e.message });
  }
}));

// POST /api/acceso/visitante/:id/salida-acompanantes  { cantidad }
// Acompañantes que se quedaron dentro y salieron después por su cuenta
// (botón «Ya salieron» de Personas dentro).
router.post('/visitante/:id/salida-acompanantes', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const dentro = await saldoAcompanantes(id);
  if (!dentro) return res.status(409).json({ error: 'Este invitado ya no tiene acompañantes dentro: su salida ya estaba registrada. No hace falta registrarla otra vez.' });
  const n = req.body?.cantidad === undefined ? dentro : Math.trunc(Number(req.body.cantidad));
  if (!Number.isFinite(n) || n < 1) return res.status(400).json({ error: 'Indica cuántos salieron (al menos 1).' });
  if (n > dentro) return res.status(400).json({ error: `Solo tiene ${dentro} acompañante${dentro === 1 ? '' : 's'} dentro.` });
  await db.run(
    "INSERT INTO accesos (tipo_sujeto, sujeto_id, direccion, acompanantes, registrado_por) VALUES ('acompanantes', ?, 'salida', ?, ?)",
    [id, n, req.usuario?.id ?? null]
  );
  res.status(201).json({ ok: true, salieron: n, quedan: dentro - n });
}));

// POST /api/acceso/resolver  { token }
// Para «Registro de visitas»: dice de quién es un pase QR en vivo (firma y
// vigencia comprobadas) SIN gastarlo ni registrar entrada.
router.post('/resolver', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  try {
    const { tipo, codigo } = verificarPase(String(req.body?.token || ''));
    res.json({ tipo, codigo });
  } catch {
    res.status(400).json({ error: 'El QR no es válido o ya venció. Pide al visitante que abra su credencial de nuevo.' });
  }
}));

// GET /api/acceso/dentro -> personas dentro ahora, agrupadas por propietario
// (invitados + acompañantes, familiares, empleados + dependientes). Lo ve quien
// puede consultar las visitas (garita, supervisor, oficina, Presidencia).
router.get('/dentro', ah(async (req, res) => {
  if (!puede(req.usuario?.rol, 'visitas', 'leer')) return res.status(403).json({ error: 'No tienes permiso para esta acción' });
  res.json(await personasDentro());
}));

// GET /api/acceso/esperados -> invitados esperados hoy que aún no han entrado
// (con anfitrión, placa o a pie y acompañantes). Mismo permiso que /dentro.
router.get('/esperados', ah(async (req, res) => {
  if (!puede(req.usuario?.rol, 'visitas', 'leer')) return res.status(403).json({ error: 'No tienes permiso para ver los invitados esperados. Pídele a la oficina que te dé acceso a «Visitas».' });
  // ?fecha=aaaa-mm-dd: los invitados de ese día (futuro: planificados;
  // pasado: los que no vinieron). Sin fecha: hoy.
  const fecha = String(req.query.fecha || '');
  if (fecha && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return res.status(400).json({ error: 'La fecha no es válida. Elígela en el calendario (día, mes y año).' });
  res.json(await invitadosEsperadosHoy(fecha ? { hoy: fecha } : {}));
}));

// POST /api/acceso/visitante/:id/no-viene  { deshacer? }
// «🚫 Ya no viene»: el propietario avisó que su visita se canceló. Deja de
// salir en «sin llegar». Si llega de todos modos, su código sigue sirviendo.
router.post('/visitante/:id/no-viene', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  const v = await db.get("SELECT id, nombre, nombre_pendiente FROM visitantes WHERE id = ? AND tipo = 'invitado'", [Number(req.params.id)]);
  if (!v) return res.status(404).json({ error: 'No se encontró esa invitación. Toca «Actualizar»: puede que el propietario la haya borrado.' });
  if (req.body?.deshacer) {
    await db.run('UPDATE visitantes SET no_viene_en = NULL, no_viene_por = NULL WHERE id = ?', [v.id]);
    return res.json({ ok: true, deshecho: true });
  }
  const yaEntro = await db.get(
    `SELECT 1 AS si FROM accesos WHERE tipo_sujeto = 'visitante' AND sujeto_id = ? AND direccion = 'entrada' AND ${SQL.diaRD('fecha')} = ?`,
    [v.id, hoyRD()]);
  if (yaEntro) return res.status(409).json({ error: 'Este invitado ya entró hoy, así que sí vino. Si ya se fue, toca «Marcar salida».' });
  await db.run('UPDATE visitantes SET no_viene_en = ?, no_viene_por = ? WHERE id = ?', [new Date().toISOString(), req.usuario?.id ?? null, v.id]);
  res.json({ ok: true });
}));

// GET /api/acceso/proximos -> visitas planificadas desde mañana, día por día.
router.get('/proximos', ah(async (req, res) => {
  if (!puede(req.usuario?.rol, 'visitas', 'leer')) return res.status(403).json({ error: 'No tienes permiso para ver las visitas planificadas. Pídele a la oficina que te dé acceso a «Visitas».' });
  res.json(await invitadosProximos());
}));

// GET /api/acceso/bitacora  -> accesos recientes (o por fecha).
router.get('/bitacora', requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion'), ah(async (req, res) => {
  const where = req.query.fecha ? `WHERE ${SQL.diaRD('a.fecha')} = ?` : '';
  const params = req.query.fecha ? [req.query.fecha] : [];
  const filas = await db.all(
    `SELECT a.*, ${SQL.conAlias('u')} AS registrado_por_nombre,
            COALESCE(sp.nombre, sv.nombre, se.nombre, si.nombre, sa.nombre) AS sujeto_nombre,
            vc.nombre AS entro_con_nombre
       FROM accesos a
       LEFT JOIN visitantes vc ON vc.id = a.entro_con
       LEFT JOIN usuarios u ON u.id = a.registrado_por
       LEFT JOIN propietarios sp ON a.tipo_sujeto = 'propietario' AND sp.id = a.sujeto_id
       LEFT JOIN visitantes sv ON a.tipo_sujeto = 'visitante' AND sv.id = a.sujeto_id
       LEFT JOIN empleados_propietario se ON a.tipo_sujeto = 'empleado' AND se.id = a.sujeto_id
       LEFT JOIN usuarios si ON a.tipo_sujeto = 'inquilino' AND si.id = a.sujeto_id
       LEFT JOIN visitantes sa ON a.tipo_sujeto = 'acompanantes' AND sa.id = a.sujeto_id
     ${where} ORDER BY a.fecha DESC LIMIT 200`,
    params
  );
  // La cédula sale oculta (solo los últimos dígitos).
  res.json(filas.map((f) => ({ ...f, documento: ocultarDocumento(f.documento) })));
}));

export default router;
