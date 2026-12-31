import 'dotenv/config';
import express from 'express';
import cors from 'cors';

import { requiereAuth, requiereRol } from './auth.js';
import authRoutes from './routes/auth.js';
import telegramRoutes from './routes/telegram.js';
import empleadosRoutes from './routes/empleados.js';
import turnosRoutes from './routes/turnos.js';
import propietariosRoutes from './routes/propietarios.js';
import envioAccesosRoutes from './routes/envioAccesos.js';
import visitantesRoutes from './routes/visitantes.js';
import visitasRoutes from './routes/visitas.js';
import incidentesRoutes from './routes/incidentes.js';
import rondasRoutes from './routes/rondas.js';
import facturasRoutes from './routes/facturas.js';
import gastosRoutes from './routes/gastos.js';
import dashboardRoutes from './routes/dashboard.js';
import inicioRoutes from './routes/inicio.js';
import comentariosRoutes from './routes/comentarios.js';
import usoRoutes from './routes/uso.js';
import basuraAvisoRoutes from './routes/basuraAviso.js';
import callesRoutes from './routes/calles.js';
import mapaAjusteRoutes from './routes/mapaAjuste.js';
import { sembrarInicioDefecto } from './inicio.js';
import reportesRoutes from './routes/reportes.js';
import bancosRoutes from './routes/bancos.js';
import notificacionesRoutes from './routes/notificaciones.js';
import tiposIncidenciaRoutes from './routes/tiposIncidencia.js';
import configuracionRoutes from './routes/configuracion.js';
import energiaRoutes from './routes/energia.js';
import avisosRoutes from './routes/avisos.js';
import agendaRoutes from './routes/agenda.js';
import temasRoutes from './routes/temas.js';
import serviciosRoutes from './routes/servicios.js';
import proveedoresRoutes from './routes/proveedores.js';
import denunciasRoutes from './routes/denuncias.js';
import avisosSeguridadRoutes from './routes/avisosSeguridad.js';
import viajesVertederoRoutes from './routes/viajesVertedero.js';
import vehiculosRoutes from './routes/vehiculos.js';
import geocercasRoutes from './routes/geocercas.js';
import gpsRoutes from './routes/gps.js';
import miCuentaRoutes from './routes/miCuenta.js';
import empleadosPropietarioRoutes from './routes/empleadosPropietario.js';
import cuentasPorCobrarRoutes from './routes/cuentasPorCobrar.js';
import prestamosEmpleadoRoutes from './routes/prestamosEmpleado.js';
import activosRoutes from './routes/activos.js';
import accionesPersonalRoutes from './routes/accionesPersonal.js';
import nominaRoutes from './routes/nomina.js';
import documentosRoutes from './routes/documentos.js';
import accesoRoutes from './routes/acceso.js';
import brazoRoutes from './routes/brazo.js';
import eleccionesRoutes from './routes/elecciones.js';
import directivaRoutes from './routes/directiva.js';
import permisosRoutes from './routes/permisos.js';
import { inicializarPermisos, permite } from './permisos.js';

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
app.use(express.json({ limit: '20mb' })); // permite fotos en base64 y documentos PDF

// Archivos subidos (fotos de incidentes).
import { UPLOADS_DIR } from './fotos.js';

// Nombre del puesto en la credencial del empleado de un propietario.
const PUESTOS_EMPLEADO = { domestica: 'Empleada doméstica', encargado: 'Encargado', jardinero: 'Jardinero', cuidador: 'Cuidador', motorista: 'Motorista', otro: 'Otro' };
// Las capturas del registro de comentarios (y cualquier otro archivo privado)
// NO se sirven al público: se ven solo por su ruta con sesión (p. ej.
// /api/comentarios/:id/captura). Va antes de servir /uploads.
app.use('/uploads/privado', (_req, res) => res.status(404).end());
app.use('/uploads', express.static(UPLOADS_DIR));

app.get('/api/health', (req, res) => res.json({ ok: true, servicio: 'ERP Lomas Lindas' }));

// Pase sin internet (v115): la librería que dibuja el QR en el celular y el
// «service worker» que guarda la credencial para abrirla aunque no haya señal.
// Van antes de /credencial/:codigo para que no se confundan con un código.
app.get('/credencial/qr.js', async (req, res) => {
  try {
    const { default: fs } = await import('node:fs');
    const ruta = new URL('./assets/qr-navegador.js', import.meta.url);
    res.type('application/javascript').set('Cache-Control', 'public, max-age=86400').send(fs.readFileSync(ruta));
  } catch { res.status(404).end(); }
});
app.get('/credencial/sw.js', async (req, res) => {
  const { swCredencialJS } = await import('./credencial.js');
  res.type('application/javascript').set('Cache-Control', 'no-cache').send(swCredencialJS());
});
// Hora del servidor: el celular corrige con ella su reloj (si está adelantado o
// atrasado, su código no cuadraría con el de la garita).
app.get('/pase/hora', (req, res) => res.set('Cache-Control', 'no-store').json({ ahora: Date.now() }));

// Página pública de la credencial del visitante (para compartir por enlace/WhatsApp).
app.get('/credencial/:codigo', async (req, res) => {
  try {
    const { default: db } = await import('./db.js');
    const { paginaCredencialHTML } = await import('./credencial.js');
    let v = await db.get(
      // «Autoriza»: quien registró al invitado (el inquilino, si fue él; si no, el propietario).
      // Invitación de grupo de la oficina: «Te invita» la institución.
      `SELECT v.*, COALESCE(ui.nombre, p.nombre, g.anfitrion_texto) AS propietario_nombre FROM visitantes v
       LEFT JOIN propietarios p ON p.id = v.propietario_id
       LEFT JOIN usuarios ui ON ui.id = v.inquilino_id
       LEFT JOIN invitaciones_grupo g ON g.id = v.grupo_id WHERE v.codigo = ?`,
      [req.params.codigo]
    );
    // Si no es un visitante, puede ser un empleado del propietario.
    if (!v) {
      const e = await db.get(
        `SELECT e.*, p.nombre AS propietario_nombre FROM empleados_propietario e
         LEFT JOIN propietarios p ON p.id = e.propietario_id WHERE e.codigo = ?`,
        [req.params.codigo]
      );
      if (e) {
        const deps = await db.all('SELECT nombre, parentesco FROM dependientes_empleado WHERE empleado_id = ? AND activo = 1 ORDER BY nombre', [e.id]);
        v = { ...e, tipo: PUESTOS_EMPLEADO[e.puesto] || e.puesto || 'empleado', carne: e.carnet, es_empleado: true, dependientes: deps };
      }
    }
    if (!v) return res.status(404).send('<h1>Credencial no encontrada</h1>');
    // Invitado: puede completar su cédula y placa desde aquí (ver datosInvitado.js).
    const { estadoDatosInvitado } = await import('./datosInvitado.js');
    const datos = await estadoDatosInvitado(v);
    // Qué QR lleva: el invitado, uno FIJO de su día (sirve en captura, sin
    // internet); los demás, uno que cambia solo, creado en el celular.
    const { datosPaseOffline, textoPaseDia } = await import('./acceso.js');
    const { generarQrDataUrl } = await import('./credencial.js');
    const { hoyRD } = await import('./db.js');
    let pase;
    if (!v.es_empleado && v.tipo === 'invitado') {
      const hoy = hoyRD();
      const dia = v.fecha_visita ? String(v.fecha_visita).slice(0, 10) : hoy;
      // Varios días (fin de semana): el QR de su primer día vale hasta el último.
      const hasta = v.fecha_hasta && String(v.fecha_hasta).slice(0, 10) > dia ? String(v.fecha_hasta).slice(0, 10) : null;
      const vencida = (hasta || dia) < hoy;
      pase = { modo: 'dia', dia, hasta, vencida, qr: vencida ? null : await generarQrDataUrl(textoPaseDia(v.codigo, dia)) };
    } else {
      pase = { modo: 'offline', ...datosPaseOffline(v.es_empleado ? 'empleado' : 'visitante', v.codigo) };
    }
    res.set('Cache-Control', 'no-store');
    res.type('html').send(paginaCredencialHTML(v, { datos, pase }));
  } catch (e) {
    res.status(500).send('Error al generar la credencial');
  }
});

// El invitado guarda su cédula / placa desde su credencial pública.
app.post('/credencial/:codigo/datos', async (req, res) => {
  try {
    const { guardarDatosInvitado } = await import('./datosInvitado.js');
    const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const r = await guardarDatosInvitado(String(req.params.codigo), req.body || {}, ip);
    res.status(r.status).json(r.ok ? { ok: true } : { error: r.error });
  } catch (e) {
    console.error('Datos del invitado:', e);
    res.status(500).json({ error: 'No se pudieron guardar los datos. Intenta de nuevo.' });
  }
});

// Lo que el invitado va escribiendo (nombre, WhatsApp) y cuándo abrió el enlace.
app.post('/credencial/:codigo/borrador', async (req, res) => {
  try {
    const { guardarBorrador } = await import('./datosInvitado.js');
    const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const r = await guardarBorrador(String(req.params.codigo), req.body || {}, ip);
    res.status(r.status).json(r.ok ? { ok: true } : { error: r.error });
  } catch (e) {
    console.error('Borrador del invitado:', e);
    res.status(500).json({ error: 'No se pudo guardar.' });
  }
});
app.post('/credencial/:codigo/abierto', async (req, res) => {
  try {
    const { marcarAbierto } = await import('./datosInvitado.js');
    await marcarAbierto(String(req.params.codigo));
    res.json({ ok: true });
  } catch (e) {
    console.error('Enlace abierto:', e);
    res.status(500).json({ error: 'No se pudo anotar.' });
  }
});

// ===== Invitación para varios (v152, ver invitacionGrupo.js) =====
// Un solo enlace para un grupo: cada persona escribe sus datos y recibe su QR.
app.get('/inv/:token', async (req, res) => {
  try {
    const { grupoPorToken, estadoGrupo, paginaGrupoHTML } = await import('./invitacionGrupo.js');
    const g = await grupoPorToken(req.params.token);
    if (!g) return res.status(404).type('html').send('<h1 style="font-family:system-ui">Esta invitación no existe. Pide a quien te invitó que te mande el enlace otra vez.</h1>');
    res.set('Cache-Control', 'no-store');
    res.type('html').send(paginaGrupoHTML(g, await estadoGrupo(g)));
  } catch (e) {
    console.error('Invitación para varios:', e);
    res.status(500).send('No se pudo abrir la invitación. Intenta de nuevo en un momento.');
  }
});
app.post('/inv/:token/registro', async (req, res) => {
  try {
    const { registrarEnGrupo } = await import('./invitacionGrupo.js');
    const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    const r = await registrarEnGrupo(String(req.params.token), req.body || {}, ip);
    res.status(r.status).json(r.ok ? { ok: true, codigo: r.codigo, ya: !!r.ya } : { error: r.error });
  } catch (e) {
    console.error('Registro en invitación para varios:', e);
    res.status(500).json({ error: 'No se pudieron guardar tus datos. Intenta de nuevo.' });
  }
});

// ===== Avisos de los proveedores (enlace privado, sin clave) =====
// El proveedor aprobado publica novedades para los residentes («Llegó el hielo»).
app.get('/suplidor/:token', async (req, res) => {
  try {
    const m = await import('./novedadesProveedor.js');
    const p = await m.proveedorPorToken(req.params.token);
    res.set('Cache-Control', 'no-store').set('Referrer-Policy', 'no-referrer');
    if (!p) return res.status(404).type('html').send(m.paginaEnlaceInvalidoHTML());
    res.type('html').send(await m.paginaPublicarHTML(p, req.params.token));
  } catch (e) {
    console.error('Página del proveedor:', e);
    res.status(500).send('No se pudo abrir la página. Intenta de nuevo en un momento.');
  }
});
app.post('/suplidor/:token/publicar', async (req, res) => {
  try {
    const m = await import('./novedadesProveedor.js');
    const p = await m.proveedorPorToken(req.params.token);
    if (!p) return res.status(404).json({ error: 'Este enlace ya no sirve. Pide a la oficina de la asociación tu enlace actual.' });
    const r = await m.publicarNovedad(p, req.body || {});
    const { status, ...resto } = r;
    res.status(status).json(resto.error ? { error: resto.error } : resto);
  } catch (e) {
    console.error('Publicar novedad:', e);
    res.status(500).json({ error: 'No se pudo publicar. Revisa tu internet e intenta de nuevo.' });
  }
});
app.post('/suplidor/:token/quitar/:id', async (req, res) => {
  try {
    const m = await import('./novedadesProveedor.js');
    const p = await m.proveedorPorToken(req.params.token);
    if (!p) return res.status(404).json({ error: 'Este enlace ya no sirve. Pide a la oficina de la asociación tu enlace actual.' });
    const ok = await m.quitarNovedad(Number(req.params.id), { proveedorId: p.id, quien: 'proveedor' });
    res.status(ok ? 200 : 404).json(ok ? { ok: true } : { error: 'Ese aviso ya no está publicado. Actualiza la página para ver la lista al día.' });
  } catch (e) {
    console.error('Quitar novedad:', e);
    res.status(500).json({ error: 'No se pudo quitar. Revisa tu internet e intenta de nuevo.' });
  }
});

// Imagen del QR (pase dinámico) de una credencial, para refrescarse desde la
// página pública. Cada llamada devuelve un pase nuevo de corta vida.
app.get('/pase/:codigo.png', async (req, res) => {
  try {
    const { tipoDeCodigo, generarPase } = await import('./acceso.js');
    const { generarQrBuffer } = await import('./credencial.js');
    const tipo = await tipoDeCodigo(req.params.codigo);
    if (!tipo) return res.status(404).end();
    // Sin nombre todavía (invitación por WhatsApp): no hay QR hasta que lo escriba.
    if (tipo === 'visitante') {
      const { default: db } = await import('./db.js');
      const v = await db.get('SELECT * FROM visitantes WHERE codigo = ?', [req.params.codigo]);
      if (Number(v?.nombre_pendiente) === 1) return res.status(403).set('Cache-Control', 'no-store').end();
      // Invitado sin cédula o sin vehículo: tampoco hay QR (v149, ver credencial.js).
      const { estadoDatosInvitado } = await import('./datosInvitado.js');
      const d = v?.tipo === 'invitado' ? await estadoDatosInvitado(v) : null;
      if (d && !d.listo && !d.ya_entro) return res.status(403).set('Cache-Control', 'no-store').end();
    }
    const { token } = await generarPase(tipo, req.params.codigo);
    const buf = await generarQrBuffer(token);
    res.type('png').set('Cache-Control', 'no-store').send(buf);
  } catch (e) {
    res.status(500).end();
  }
});

// Página pública del estado de cuenta del propietario (enlace privado por token).
app.get('/cuenta/:token', async (req, res) => {
  try {
    const { default: db } = await import('./db.js');
    const { datosCuenta, paginaCuentaHTML } = await import('./cuenta.js');
    const p = await db.get('SELECT * FROM propietarios WHERE token_cuenta = ?', [req.params.token]);
    if (!p) return res.status(404).send('<h1>Estado de cuenta no encontrado</h1>');
    const datos = await datosCuenta(p.id);
    res.type('html').send(paginaCuentaHTML(p, datos));
  } catch (e) {
    res.status(500).send('Error al generar el estado de cuenta');
  }
});

// Autenticación (login es público; el resto protegido dentro del router)
app.use('/api/auth', authRoutes);
// Bot de Telegram: el webhook y /info son públicos; el resto pide sesión dentro del router.
app.use('/api/telegram', telegramRoutes);

// Todas las rutas siguientes requieren sesión iniciada. El candado permite()
// aplica los permisos dinámicos (GET=leer, otros=escribir) por módulo y rol.
app.use('/api/permisos', requiereAuth, permisosRoutes);
app.use('/api/dashboard', requiereAuth, permite('panel'), dashboardRoutes);
app.use('/api/inicio', requiereAuth, inicioRoutes);
app.use('/api/comentarios', requiereAuth, comentariosRoutes);
// Informe de uso de la plataforma: solo el administrador.
app.use('/api/uso', requiereAuth, requiereRol('admin'), usoRoutes);
// Aviso de la basura a mano (garita, patrulla y oficina).
app.use('/api/basura-aviso', requiereAuth, requiereRol('administracion', 'supervisor', 'jefe_garita', 'patrullero', 'seguridad'), basuraAvisoRoutes);
// Calles del residencial: les ponen nombre el supervisor y la oficina.
app.use('/api/calles', requiereAuth, requiereRol('administracion', 'supervisor'), callesRoutes);
// Ajuste de la foto satelital: lo leen todos los mapas; lo guardan supervisor y oficina.
app.use('/api/mapa-ajuste', requiereAuth, mapaAjusteRoutes);
app.use('/api/empleados', requiereAuth, permite('empleados'), empleadosRoutes);
app.use('/api/prestamos-empleado', requiereAuth, permite('prestamos'), prestamosEmpleadoRoutes);
app.use('/api/activos', requiereAuth, permite('activos'), activosRoutes);
app.use('/api/acciones-personal', requiereAuth, permite('acciones_personal'), accionesPersonalRoutes);
app.use('/api/nomina', requiereAuth, permite('nomina'), nominaRoutes);
app.use('/api/documentos', requiereAuth, permite('documentos'), documentosRoutes);
// Acceso (escáner del portón + QR del propietario): auth propia, sin candado de módulo.
app.use('/api/acceso', requiereAuth, accesoRoutes);
// Elecciones: los residentes (propietario/inquilino) no tienen permisos de
// módulo, pero sí usan /abierta y /votar desde su portal; cada ruta ya fija su
// rol (votar: solo propietario; gestión: solo administración).
const permiteElecciones = permite('elecciones');
app.use('/api/elecciones', requiereAuth, (req, res, next) => (
  ['propietario', 'inquilino'].includes(req.usuario?.rol) ? next() : permiteElecciones(req, res, next)
), eleccionesRoutes);
app.use('/api/directiva', requiereAuth, permite('directiva'), directivaRoutes);
app.use('/api/turnos', requiereAuth, permite('turnos'), turnosRoutes);
app.use('/api/propietarios', requiereAuth, permite('propietarios'), propietariosRoutes);
// Enviar el acceso a varios propietarios (solo la oficina).
app.use('/api/envio-accesos', requiereAuth, requiereRol('admin', 'administracion'), envioAccesosRoutes);
// Empleados de propietarios: lo usa también el escáner del guardia (/acceso); sin candado de módulo.
app.use('/api/empleados-propietario', requiereAuth, empleadosPropietarioRoutes);
app.use('/api/mi-cuenta', requiereAuth, miCuentaRoutes);
app.use('/api/energia', requiereAuth, energiaRoutes);
app.use('/api/avisos', requiereAuth, avisosRoutes);
app.use('/api/agenda', requiereAuth, agendaRoutes);
app.use('/api/temas', requiereAuth, temasRoutes);
app.use('/api/servicios', requiereAuth, serviciosRoutes);
app.use('/api/proveedores', requiereAuth, proveedoresRoutes);
app.use('/api/denuncias', requiereAuth, denunciasRoutes);
app.use('/api/avisos-seguridad', requiereAuth, avisosSeguridadRoutes);
// Seguridad registra visitas, rondas y viajes, pero no borra esos registros
// (igual que los incidentes): la bitácora queda completa.
const sinBorrarPara = (roles, quien = 'a la oficina') => (req, res, next) => (
  req.method === 'DELETE' && roles.includes(req.usuario?.rol)
    ? res.status(403).json({ error: `Tu rol no puede eliminar estos registros; pídelo ${quien}.` })
    : next()
);
const sinBorrarSeguridad = sinBorrarPara(['seguridad', 'supervisor', 'patrullero', 'jefe_garita']);
// 2026-12: el vigilante del portón (Jefe de garita) no borra visitas, para que
// quede constancia de todo lo que pasó por el portón; las registradas por error
// las elimina el Supervisor de seguridad o la oficina.
const sinBorrarVisitas = sinBorrarPara(['seguridad', 'jefe_garita', 'patrullero'], 'al supervisor o a la oficina');
// Crean y editan visitantes, pero no los eliminan (la oficina).
const sinBorrarVisitantes = sinBorrarPara(['jefe_garita', 'supervisor']);
app.use('/api/visitantes', requiereAuth, permite('visitantes'), sinBorrarVisitantes, visitantesRoutes);
app.use('/api/visitas', requiereAuth, permite('visitas'), sinBorrarVisitas, visitasRoutes);
app.use('/api/incidentes', requiereAuth, permite('incidentes'), incidentesRoutes);
app.use('/api/tipos-incidencia', requiereAuth, permite('tipos_incidencia'), tiposIncidenciaRoutes);
app.use('/api/configuracion', requiereAuth, configuracionRoutes);
app.use('/api/viajes-vertedero', requiereAuth, permite('viajes_vertedero'), sinBorrarSeguridad, viajesVertederoRoutes);
app.use('/api/vehiculos', requiereAuth, permite('vehiculos'), vehiculosRoutes);
app.use('/api/geocercas', requiereAuth, permite('geocercas'), geocercasRoutes);
// GPS: la ingesta es pública (autenticada por token); el router gestiona su propia auth.
app.use('/api/gps', gpsRoutes);
// Puente de la barrera (caseta): público, con token propio (modo 'local').
app.use('/api/brazo', brazoRoutes);
app.use('/api/rondas', requiereAuth, permite('rondas'), sinBorrarSeguridad, rondasRoutes);
app.use('/api/facturas', requiereAuth, permite('facturas'), facturasRoutes);
app.use('/api/cuentas-por-cobrar', requiereAuth, permite('cuentas_por_cobrar'), cuentasPorCobrarRoutes);
app.use('/api/gastos', requiereAuth, permite('gastos'), gastosRoutes);
app.use('/api/bancos', requiereAuth, permite('bancos'), bancosRoutes);
app.use('/api/reportes', requiereAuth, permite('reportes'), reportesRoutes);
app.use('/api/notificaciones', requiereAuth, permite('notificaciones'), notificacionesRoutes);

// Manejo de errores no capturados.
app.use((err, req, res, next) => {
  // Falta un dato obligatorio (NOT NULL en SQLite o PostgreSQL): es un error
  // del formulario, no del servidor; se responde con un mensaje claro.
  if (err?.code === 'SQLITE_CONSTRAINT_NOTNULL' || err?.code === '23502') {
    return res.status(400).json({ error: 'Falta un dato obligatorio. Revisa el formulario.' });
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

// Carga/siembra los permisos dinámicos antes de aceptar peticiones.
await inicializarPermisos();
// Inicio por defecto de cada rol (configuracion inicio_defecto_<rol>), sin pisar cambios.
await sembrarInicioDefecto();

app.listen(PORT, () => {
  console.log(`✅ API del ERP Lomas Lindas escuchando en http://localhost:${PORT}`);
  // Turnos automáticos de 12 h (próximas 4 semanas), cada 6 horas.
  import('./turnosAuto.js').then((m) => m.iniciarTurnosAutomaticos()).catch((e) => console.warn('No se pudieron iniciar los turnos automáticos:', e.message));
  // Recordatorios automáticos (cuota, actividades, servicios) cada 30 minutos.
  import('./cuotasAuto.js').then((m) => m.iniciarCuotasAutomaticas()).catch((e) => console.warn('No se pudo iniciar la cuota automática:', e.message));
  import('./denunciasEscala.js').then((m) => m.iniciarEscalaDenuncias()).catch((e) => console.warn('No se pudo iniciar el aviso de denuncias sin atender:', e.message));
  import('./alertas.js').then((m) => m.iniciarAlertasAutomaticas()).catch((e) => console.warn('No se pudieron iniciar las alertas:', e.message));
  // Invitados que llevan 24 h «dentro» sin salida registrada: salida automática (cada 10 min).
  import('./salidaAutomatica.js').then((m) => m.iniciarSalidaAutomatica()).catch((e) => console.warn('No se pudo iniciar la salida automática de invitados:', e.message));
  // Inicia la sincronización periódica con el proveedor de GPS (si está activada).
  import('./gpsSync.js')
    .then((m) => m.iniciarSincronizacionAutomatica())
    .catch((e) => console.warn('No se pudo iniciar la sincronización de GPS:', e.message));
});
