// Inicializa el esquema de la base de datos para el motor activo
// (SQLite o PostgreSQL) y expone el acceso a datos.
import db, { client, SQL, hoyRD } from './database.js';

export { client, SQL, hoyRD };

// ----- Tipos según el dialecto -----
// Nota: los DEFAULT con funciones van entre paréntesis (obligatorio en SQLite).
const T = client === 'postgres'
  ? { id: 'SERIAL PRIMARY KEY', ts: 'TIMESTAMPTZ', date: 'DATE', num: 'NUMERIC', ahora: '(now())', hoy: '(CURRENT_DATE)' }
  : { id: 'INTEGER PRIMARY KEY AUTOINCREMENT', ts: 'TEXT', date: 'TEXT', num: 'REAL', ahora: "(datetime('now'))", hoy: "(date('now'))" };

const ESQUEMA = `
CREATE TABLE IF NOT EXISTS usuarios (
  id          ${T.id},
  nombre      TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  password    TEXT NOT NULL,
  rol         TEXT NOT NULL DEFAULT 'administracion',
  activo      INTEGER NOT NULL DEFAULT 1,
  creado_en   ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS empleados (
  id            ${T.id},
  nombre        TEXT NOT NULL,
  documento     TEXT,
  puesto        TEXT,
  departamento  TEXT,
  telefono      TEXT,
  email         TEXT,
  fecha_ingreso ${T.date},
  salario       ${T.num} DEFAULT 0,
  activo        INTEGER NOT NULL DEFAULT 1,
  usuario_id    INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en     ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS turnos (
  id          ${T.id},
  empleado_id INTEGER NOT NULL REFERENCES empleados(id) ON DELETE CASCADE,
  fecha       ${T.date} NOT NULL,
  hora_inicio TEXT NOT NULL,
  hora_fin    TEXT NOT NULL,
  tipo        TEXT DEFAULT 'diurno',
  notas       TEXT,
  creado_en   ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS propietarios (
  id         ${T.id},
  nombre     TEXT NOT NULL,
  propiedad  TEXT,
  documento  TEXT,
  telefono   TEXT,
  email      TEXT,
  direccion  TEXT,
  activo     INTEGER NOT NULL DEFAULT 1,
  creado_en  ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS visitantes (
  id             ${T.id},
  nombre         TEXT NOT NULL,
  documento      TEXT,
  telefono       TEXT,
  tipo           TEXT DEFAULT 'invitado',
  propietario_id INTEGER REFERENCES propietarios(id) ON DELETE SET NULL,
  placa_vehiculo TEXT,
  email          TEXT,
  notas          TEXT,
  codigo         TEXT,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS visitas (
  id              ${T.id},
  visitante_id    INTEGER NOT NULL REFERENCES visitantes(id) ON DELETE CASCADE,
  propietario_id  INTEGER REFERENCES propietarios(id) ON DELETE SET NULL,
  motivo          TEXT,
  estado          TEXT NOT NULL DEFAULT 'pendiente',
  autorizado_por  TEXT,
  fecha_entrada   ${T.ts},
  fecha_salida    ${T.ts},
  registrado_por  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  notas           TEXT,
  creado_en       ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS tipos_incidencia (
  id        ${T.id},
  nombre    TEXT NOT NULL UNIQUE,
  activo    INTEGER NOT NULL DEFAULT 1,
  creado_en ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS incidentes (
  id             ${T.id},
  fecha          ${T.ts} NOT NULL DEFAULT ${T.ahora},
  tipo           TEXT,
  descripcion    TEXT NOT NULL,
  ubicacion      TEXT,
  gravedad       TEXT DEFAULT 'baja',
  estado         TEXT DEFAULT 'abierto',
  reportado_por  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  responsable_id INTEGER REFERENCES empleados(id) ON DELETE SET NULL,
  propietario_id INTEGER REFERENCES propietarios(id) ON DELETE SET NULL,
  involucrado    TEXT,   -- visitante | propietario | empleado | seguridad | otro
  foto           TEXT,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS rondas (
  id            ${T.id},
  empleado_id   INTEGER REFERENCES empleados(id) ON DELETE SET NULL,
  fecha_hora    ${T.ts} NOT NULL DEFAULT ${T.ahora},
  punto_control TEXT NOT NULL,
  estado        TEXT DEFAULT 'normal',
  observaciones TEXT,
  registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en     ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS notificaciones (
  id             ${T.id},
  propietario_id INTEGER REFERENCES propietarios(id) ON DELETE SET NULL,
  visita_id      INTEGER REFERENCES visitas(id) ON DELETE SET NULL,
  canal          TEXT DEFAULT 'email',
  destino        TEXT,
  asunto         TEXT,
  mensaje        TEXT NOT NULL,
  estado         TEXT NOT NULL DEFAULT 'pendiente',
  detalle        TEXT,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora},
  enviado_en     ${T.ts}
);

CREATE TABLE IF NOT EXISTS facturas (
  id             ${T.id},
  propietario_id INTEGER NOT NULL REFERENCES propietarios(id) ON DELETE CASCADE,
  concepto       TEXT NOT NULL,
  monto          ${T.num} NOT NULL DEFAULT 0,
  fecha_emision  ${T.date} NOT NULL DEFAULT ${T.hoy},
  fecha_vencimiento ${T.date},
  estado         TEXT NOT NULL DEFAULT 'pendiente',
  notas          TEXT,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS pagos (
  id         ${T.id},
  factura_id INTEGER NOT NULL REFERENCES facturas(id) ON DELETE CASCADE,
  monto      ${T.num} NOT NULL DEFAULT 0,
  fecha      ${T.date} NOT NULL DEFAULT ${T.hoy},
  metodo     TEXT DEFAULT 'efectivo',
  referencia TEXT,
  creado_en  ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS gastos (
  id            ${T.id},
  concepto      TEXT NOT NULL,
  categoria     TEXT DEFAULT 'operativo',
  monto         ${T.num} NOT NULL DEFAULT 0,
  fecha         ${T.date} NOT NULL DEFAULT ${T.hoy},
  proveedor     TEXT,
  registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en     ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- ===== Configuración (clave/valor) =====
CREATE TABLE IF NOT EXISTS configuracion (
  clave TEXT PRIMARY KEY,
  valor TEXT
);

-- ===== Viajes del camión de basura al vertedero =====
CREATE TABLE IF NOT EXISTS viajes_vertedero (
  id             ${T.id},
  fecha          ${T.date} NOT NULL DEFAULT ${T.hoy},
  hora_salida    TEXT,
  hora_regreso   TEXT,
  responsable_id INTEGER REFERENCES empleados(id) ON DELETE SET NULL,
  vehiculo       TEXT,
  notas          TEXT,
  registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- ===== Empleados particulares de cada propietario (servicio doméstico, etc.) =====
CREATE TABLE IF NOT EXISTS empleados_propietario (
  id             ${T.id},
  propietario_id INTEGER NOT NULL REFERENCES propietarios(id) ON DELETE CASCADE,
  nombre         TEXT NOT NULL,
  puesto         TEXT,       -- empleada doméstica | encargado | jardinero | cuidador | motorista | otro
  carnet         TEXT,       -- número de carné del empleado
  documento      TEXT,
  telefono       TEXT,
  codigo         TEXT,       -- código de la credencial de acceso
  activo         INTEGER NOT NULL DEFAULT 1,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- ===== Registro de accesos (entrada/salida) de los empleados del propietario =====
CREATE TABLE IF NOT EXISTS avisos (
  id          ${T.id},
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo        TEXT NOT NULL DEFAULT 'general',  -- cuota | actividad | servicio | general
  titulo      TEXT NOT NULL,
  mensaje     TEXT,
  enlace      TEXT,
  clave       TEXT,                              -- evita repetir el mismo aviso
  leido       INTEGER NOT NULL DEFAULT 0,
  creado_en   ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS push_suscripciones (
  id          ${T.id},
  usuario_id  INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  endpoint    TEXT NOT NULL UNIQUE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  creado_en   ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS actividades_programadas (
  id          ${T.id},
  titulo      TEXT NOT NULL,
  tipo        TEXT NOT NULL DEFAULT 'otra',      -- misa | asamblea | caminata | reunion | social | otra
  fecha       TEXT NOT NULL,                     -- yyyy-mm-dd
  hora        TEXT,                              -- hh:mm
  hora_fin    TEXT,
  lugar       TEXT,
  descripcion TEXT,
  cancelada   INTEGER NOT NULL DEFAULT 0,
  creado_por  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en   ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS servicios_recordatorio (
  id             ${T.id},
  ambito         TEXT NOT NULL DEFAULT 'propietario', -- propietario | asociacion
  usuario_id     INTEGER REFERENCES usuarios(id) ON DELETE CASCADE,
  servicio       TEXT NOT NULL,                       -- luz | agua | internet | telefono | cable | otro
  empresa        TEXT,
  contrato       TEXT,
  dia_pago       INTEGER NOT NULL,
  monto          REAL,
  ultimo_pagado  TEXT,                                -- yyyy-mm del último mes pagado
  activo         INTEGER NOT NULL DEFAULT 1,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS proveedores_servicio (
  id             ${T.id},
  nombre         TEXT NOT NULL,                     -- nombre de la empresa o del técnico
  contacto       TEXT,                              -- persona de contacto
  telefono       TEXT,
  whatsapp       TEXT,
  categorias     TEXT,                              -- lista separada por comas (plomeria,electricidad…)
  descripcion    TEXT,
  horario        TEXT,
  estado         TEXT NOT NULL DEFAULT 'aprobado',  -- aprobado | en_evaluacion | suspendido
  recomendado_por TEXT,
  notas_internas TEXT,                              -- solo oficina / Directiva
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS calificaciones_servicio (
  id             ${T.id},
  proveedor_id   INTEGER NOT NULL REFERENCES proveedores_servicio(id) ON DELETE CASCADE,
  usuario_id     INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  propietario_id INTEGER REFERENCES propietarios(id) ON DELETE SET NULL,
  fecha_servicio TEXT,                              -- yyyy-mm-dd
  servicio       TEXT,                              -- categoría del trabajo calificado
  puntualidad    INTEGER,                           -- 1 a 5
  calidad        INTEGER,
  precio         INTEGER,
  limpieza       INTEGER,
  general        INTEGER NOT NULL,                  -- 1 a 5
  recomendaria   INTEGER,                           -- 1 sí, 0 no
  comentario     TEXT,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Novedades que publica un proveedor aprobado desde su enlace privado
-- («Llegó el hielo», «Hay gas»…). Caducan solas y la oficina puede quitarlas.
CREATE TABLE IF NOT EXISTS novedades_proveedor (
  id             ${T.id},
  proveedor_id   INTEGER NOT NULL REFERENCES proveedores_servicio(id) ON DELETE CASCADE,
  texto          TEXT NOT NULL,
  vence_en       TEXT NOT NULL,                     -- ISO UTC (aaaa-mm-ddThh:mm:ss.sssZ)
  quitada        INTEGER NOT NULL DEFAULT 0,
  quitada_por    TEXT,                              -- 'proveedor' | nombre de quien la quitó
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Residentes que pidieron «Avisarme» cuando un proveedor publica una novedad.
CREATE TABLE IF NOT EXISTS suscripciones_proveedor (
  id             ${T.id},
  proveedor_id   INTEGER NOT NULL REFERENCES proveedores_servicio(id) ON DELETE CASCADE,
  usuario_id     INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora},
  UNIQUE (proveedor_id, usuario_id)
);

CREATE TABLE IF NOT EXISTS rotaciones_turno (
  id           ${T.id},
  empleado_id  INTEGER NOT NULL REFERENCES empleados(id) ON DELETE CASCADE,
  puesto       TEXT NOT NULL DEFAULT 'patrulla',  -- jefe_garita | patrulla | otro
  patron       TEXT NOT NULL,                     -- ciclo de días: D (día), N (noche), L (libre). Ej.: D,D,N,N,L,L
  inicio       TEXT NOT NULL,                     -- yyyy-mm-dd: día en que arranca el ciclo
  activo       INTEGER NOT NULL DEFAULT 1,
  notas        TEXT,
  actualizado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en    ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS turnos_cambios (
  id           ${T.id},
  turno_id     INTEGER,
  rotacion_id  INTEGER,
  accion       TEXT NOT NULL,                     -- cambio | cancelado | rotacion_nueva | rotacion_cambiada | rotacion_pausada
  detalle      TEXT,                              -- antes → después, legible
  motivo       TEXT,
  usuario_id   INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en    ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS avisos_seguridad (
  id            ${T.id},
  titulo        TEXT NOT NULL,
  mensaje       TEXT NOT NULL,
  nivel         TEXT NOT NULL DEFAULT 'precaucion',  -- informativo | precaucion | urgente
  vigente_hasta TEXT,                                 -- yyyy-mm-dd (se deja de mostrar en el Inicio)
  publicado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  activo        INTEGER NOT NULL DEFAULT 1,
  creado_en     ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS energia_historial (
  id             ${T.id},
  estado         TEXT NOT NULL,          -- normal | averia | mantenimiento | gestion
  nota           TEXT,
  horario        TEXT,
  registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  fecha          ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS dependientes_empleado (
  id               ${T.id},
  empleado_id      INTEGER NOT NULL REFERENCES empleados_propietario(id) ON DELETE CASCADE,
  nombre           TEXT NOT NULL,
  parentesco       TEXT,
  fecha_nacimiento TEXT,
  documento        TEXT,
  foto             TEXT,
  activo           INTEGER NOT NULL DEFAULT 1,
  creado_en        ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS accesos_empleado (
  id             ${T.id},
  empleado_id    INTEGER NOT NULL REFERENCES empleados_propietario(id) ON DELETE CASCADE,
  propietario_id INTEGER REFERENCES propietarios(id) ON DELETE SET NULL,
  tipo           TEXT NOT NULL DEFAULT 'entrada', -- entrada | salida
  fecha_hora     ${T.ts} NOT NULL DEFAULT ${T.ahora},
  registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL
);

-- ===== Activos de la asociación (inventario y valoración) =====
CREATE TABLE IF NOT EXISTS activos (
  id                 ${T.id},
  nombre             TEXT NOT NULL,
  codigo             TEXT,       -- código de inventario
  categoria          TEXT DEFAULT 'equipo', -- equipo | mobiliario | vehiculo | herramienta | tecnologia | inmueble | otro
  descripcion        TEXT,
  fecha_adquisicion  ${T.date},
  valor_adquisicion  ${T.num} DEFAULT 0,
  valor_actual       ${T.num} DEFAULT 0,   -- valoración actual
  estado             TEXT DEFAULT 'activo', -- activo | mantenimiento | baja
  ubicacion          TEXT,
  responsable_id     INTEGER REFERENCES empleados(id) ON DELETE SET NULL,
  notas              TEXT,
  creado_en          ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- ===== Acciones de personal (vacaciones, permisos, licencias, etc.) =====
CREATE TABLE IF NOT EXISTS acciones_personal (
  id             ${T.id},
  empleado_id    INTEGER NOT NULL REFERENCES empleados(id) ON DELETE CASCADE,
  tipo           TEXT NOT NULL DEFAULT 'vacaciones', -- vacaciones | permiso | licencia | amonestacion | reconocimiento
  fecha_inicio   ${T.date},
  fecha_fin      ${T.date},
  dias           ${T.num},
  descripcion    TEXT,
  registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- ===== Préstamos a empleados (con descuento por nómina) =====
CREATE TABLE IF NOT EXISTS prestamos_empleado (
  id             ${T.id},
  empleado_id    INTEGER NOT NULL REFERENCES empleados(id) ON DELETE CASCADE,
  monto          ${T.num} NOT NULL DEFAULT 0,   -- monto total del préstamo
  cuota          ${T.num} NOT NULL DEFAULT 0,   -- monto a descontar por período
  periodicidad   TEXT NOT NULL DEFAULT 'quincenal', -- semanal | quincenal | mensual
  fecha          ${T.date} NOT NULL DEFAULT ${T.hoy},
  motivo         TEXT,
  estado         TEXT NOT NULL DEFAULT 'activo', -- activo | pagado | cancelado
  registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Descuentos de nómina aplicados a un préstamo.
CREATE TABLE IF NOT EXISTS descuentos_nomina (
  id             ${T.id},
  prestamo_id    INTEGER NOT NULL REFERENCES prestamos_empleado(id) ON DELETE CASCADE,
  empleado_id    INTEGER REFERENCES empleados(id) ON DELETE SET NULL,
  monto          ${T.num} NOT NULL DEFAULT 0,
  fecha          ${T.date} NOT NULL DEFAULT ${T.hoy},
  periodo        TEXT,   -- etiqueta del período de nómina (ej. "Octubre 2a quincena")
  nota           TEXT,
  registrado_por INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- ===== Vehículos de la asociación (con dispositivo GPS) =====
CREATE TABLE IF NOT EXISTS vehiculos (
  id             ${T.id},
  nombre         TEXT NOT NULL,
  placa          TEXT,
  tipo           TEXT DEFAULT 'camion',   -- camion | patrulla | moto | pickup | otro
  gps_id         TEXT,                    -- IMEI o identificador del dispositivo GPS
  proveedor_gps  TEXT,                    -- nombre del proveedor/plataforma de rastreo
  responsable_id INTEGER REFERENCES empleados(id) ON DELETE SET NULL,
  activo         INTEGER NOT NULL DEFAULT 1,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- ===== Geocercas (zonas: vertedero, puntos de control, etc.) =====
CREATE TABLE IF NOT EXISTS geocercas (
  id         ${T.id},
  nombre     TEXT NOT NULL,
  tipo       TEXT NOT NULL DEFAULT 'punto_control', -- vertedero | punto_control | otro
  lat        ${T.num} NOT NULL,
  lng        ${T.num} NOT NULL,
  radio_m    ${T.num} NOT NULL DEFAULT 80,  -- radio en metros
  activo     INTEGER NOT NULL DEFAULT 1,
  creado_en  ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- ===== Posiciones reportadas por el GPS de cada vehículo =====
CREATE TABLE IF NOT EXISTS posiciones_gps (
  id          ${T.id},
  vehiculo_id INTEGER NOT NULL REFERENCES vehiculos(id) ON DELETE CASCADE,
  lat         ${T.num} NOT NULL,
  lng         ${T.num} NOT NULL,
  velocidad   ${T.num},   -- km/h
  rumbo       ${T.num},   -- grados 0-359
  fecha_hora  ${T.ts} NOT NULL DEFAULT ${T.ahora},
  creado_en   ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- ===== Normas y reglamentos de la asociación (visibles para el propietario) =====
CREATE TABLE IF NOT EXISTS documentos (
  id             ${T.id},
  titulo         TEXT NOT NULL,
  categoria      TEXT NOT NULL DEFAULT 'reglamento_interno', -- reglamento_interno | convivencia | medio_ambiente | otra
  descripcion    TEXT,            -- resumen corto para el propietario
  contenido      TEXT,            -- texto de la norma (opcional, si no es un archivo)
  archivo        TEXT,            -- ruta del documento subido (PDF/imagen)
  enlace         TEXT,            -- enlace externo (opcional)
  fecha          ${T.date},       -- fecha del acta/documento (para filtrar e indexar)
  publicado      INTEGER NOT NULL DEFAULT 1, -- 1 = visible para el propietario
  orden          INTEGER NOT NULL DEFAULT 0, -- orden de presentación
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora},
  actualizado_en ${T.ts}
);

-- ===== Bitácora unificada de accesos por QR (propietarios, visitantes, empleados) =====
-- La "presencia" (dentro/fuera) de un sujeto es la dirección de su último acceso.
CREATE TABLE IF NOT EXISTS accesos (
  id             ${T.id},
  tipo_sujeto    TEXT NOT NULL,   -- propietario | visitante | empleado
  sujeto_id      INTEGER NOT NULL,
  codigo         TEXT,
  direccion      TEXT NOT NULL,   -- entrada | salida
  jti            TEXT,            -- id del pase (QR) usado, para evitar reuso
  barrera        TEXT,            -- resultado de la señal a la barrera
  registrado_por INTEGER REFERENCES usuarios(id),
  fecha          ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- ===== Cola de órdenes de apertura de la barrera (modo "local" con puente) =====
-- Cuando el relé vive en la red local del portón, el VPS no puede alcanzarlo.
-- En su lugar encola aquí una orden de apertura y un pequeño "puente" en la
-- caseta la consulta cada segundo y le da el pulso al relé (Tasmota) por la LAN.
-- expira_ms (epoch en milisegundos) evita que una orden vieja abra la barrera
-- mucho después: si el puente no la toma a tiempo, caduca.
CREATE TABLE IF NOT EXISTS comandos_barrera (
  id           ${T.id},
  punto        TEXT NOT NULL DEFAULT 'entrada', -- cuál brazo: entrada | salida | propietarios
  motivo       TEXT,
  estado       TEXT NOT NULL DEFAULT 'pendiente', -- pendiente | ejecutado | expirado
  resultado    TEXT,
  expira_ms    ${client === 'postgres' ? 'BIGINT' : 'INTEGER'},
  creado_en    ${T.ts} NOT NULL DEFAULT ${T.ahora},
  ejecutado_en ${T.ts}
);

-- ===== Elecciones de la Directiva (voto secreto de los propietarios) =====
CREATE TABLE IF NOT EXISTS elecciones (
  id             ${T.id},
  titulo         TEXT NOT NULL,
  periodo        TEXT,            -- ej. "2026-2028"
  descripcion    TEXT,
  fecha_apertura ${T.date},
  fecha_cierre   ${T.date},
  estado         TEXT NOT NULL DEFAULT 'borrador', -- borrador | abierta | cerrada
  solo_solventes INTEGER NOT NULL DEFAULT 1, -- 1 = solo propietarios al día pueden votar
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora},
  cerrada_en     ${T.ts}
);

-- Planchas (candidaturas) de una elección.
CREATE TABLE IF NOT EXISTS planchas (
  id           ${T.id},
  eleccion_id  INTEGER NOT NULL REFERENCES elecciones(id) ON DELETE CASCADE,
  numero       INTEGER,
  nombre       TEXT NOT NULL,
  lema         TEXT,            -- lema o propuesta breve
  integrantes  TEXT,            -- integrantes y cargos (texto, una línea por cargo)
  activo       INTEGER NOT NULL DEFAULT 1,
  creado_en    ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Padrón de participación: quién ya votó (evita el doble voto). No guarda la
-- opción elegida, de modo que el voto sigue siendo secreto.
CREATE TABLE IF NOT EXISTS votantes (
  id             ${T.id},
  eleccion_id    INTEGER NOT NULL REFERENCES elecciones(id) ON DELETE CASCADE,
  propietario_id INTEGER NOT NULL REFERENCES propietarios(id),
  fecha          ${T.ts} NOT NULL DEFAULT ${T.ahora},
  UNIQUE (eleccion_id, propietario_id)
);

-- Boletas anónimas: solo la elección y la plancha elegida (sin propietario).
CREATE TABLE IF NOT EXISTS votos (
  id           ${T.id},
  eleccion_id  INTEGER NOT NULL REFERENCES elecciones(id) ON DELETE CASCADE,
  plancha_id   INTEGER NOT NULL REFERENCES planchas(id),
  fecha        ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

CREATE TABLE IF NOT EXISTS cuentas_bancarias (
  id         ${T.id},
  nombre     TEXT NOT NULL,
  numero     TEXT,
  orden      INTEGER NOT NULL DEFAULT 0,
  activo     INTEGER NOT NULL DEFAULT 1,
  creado_en  ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Saldo al CIERRE de cada mes por cuenta (se captura del estado de cuenta del banco).
CREATE TABLE IF NOT EXISTS saldos_banco (
  id         ${T.id},
  cuenta_id  INTEGER NOT NULL REFERENCES cuentas_bancarias(id) ON DELETE CASCADE,
  periodo    TEXT NOT NULL,          -- 'YYYY-MM'
  saldo      ${T.num} NOT NULL DEFAULT 0,
  UNIQUE (cuenta_id, periodo)
);

CREATE TABLE IF NOT EXISTS permisos (
  rol       TEXT NOT NULL,
  modulo    TEXT NOT NULL,
  leer      INTEGER NOT NULL DEFAULT 0,
  escribir  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (rol, modulo)
);

CREATE TABLE IF NOT EXISTS directiva (
  id         ${T.id},
  tipo       TEXT NOT NULL DEFAULT 'directiva',   -- 'directiva' | 'presidente'
  cargo      TEXT,
  nombre     TEXT NOT NULL,
  periodo    TEXT,
  anio_desde INTEGER,
  anio_hasta INTEGER,
  fecha_desde TEXT,
  fecha_hasta TEXT,
  foto       TEXT,
  orden      INTEGER NOT NULL DEFAULT 0,
  creado_en  ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Registro de cuotas eliminadas por error (sin pagos): qué se borró, quién y por qué.
-- Sin claves foráneas a propósito: el registro se conserva aunque cambie la ficha.
CREATE TABLE IF NOT EXISTS cuotas_eliminadas (
  id                   ${T.id},
  factura_id           INTEGER,
  propietario_id       INTEGER,
  propietario_nombre   TEXT,
  carnet               TEXT,
  concepto             TEXT,
  monto                ${T.num},
  fecha_emision        TEXT,
  fecha_vencimiento    TEXT,
  motivo               TEXT NOT NULL,
  eliminado_por        INTEGER,
  eliminado_por_nombre TEXT,
  eliminado_en         ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Historial de traspasos de las cuentas institucionales de la Directiva.
CREATE TABLE IF NOT EXISTS traspasos_cargo (
  id                ${T.id},
  usuario_id        INTEGER,
  cargo             TEXT NOT NULL,
  titular_anterior  TEXT,
  titular_nuevo     TEXT NOT NULL,
  hecho_por         INTEGER,
  hecho_por_nombre  TEXT,
  hecho_en          ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Importaciones del balance desde el Excel de la oficina (31-dic-2026).
-- Ver balanceExcel.js.
CREATE TABLE IF NOT EXISTS importaciones_balance (
  id                ${T.id},
  fecha_balance     TEXT NOT NULL,
  filas             INTEGER,
  cambios           INTEGER,
  tipos             INTEGER,
  sin_ficha         TEXT,
  hecho_por         INTEGER,
  hecho_por_nombre  TEXT,
  hecho_en          ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Historial de la marca «Miembro de la Directiva» (15-dic-2026): quién la
-- puso o la quitó y cuándo. Ver marcaDirectiva.js.
CREATE TABLE IF NOT EXISTS marcas_directiva (
  id                ${T.id},
  usuario_id        INTEGER,
  nombre            TEXT NOT NULL,
  accion            TEXT NOT NULL,
  hecho_por         INTEGER,
  hecho_por_nombre  TEXT,
  hecho_en          ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Registro de comentarios de los propietarios (pedido de Henry García, solo
-- la Directiva). Lo anotado NO se cambia: los errores se corrigen con notas.
-- Solo el administrador puede borrar, dejando el motivo (queda guardado).
CREATE TABLE IF NOT EXISTS comentarios_registro (
  id                   ${T.id},
  propietario_id       INTEGER,
  autor_texto          TEXT,
  medio                TEXT NOT NULL,
  medio_detalle        TEXT,
  fecha_comentario     TEXT NOT NULL,
  texto                TEXT NOT NULL,
  captura              TEXT,
  anotado_por          INTEGER,
  anotado_por_nombre   TEXT,
  creado_en            ${T.ts} NOT NULL DEFAULT ${T.ahora},
  eliminado_en         TEXT,
  eliminado_por_nombre TEXT,
  motivo_eliminacion   TEXT
);

CREATE TABLE IF NOT EXISTS comentarios_notas (
  id                 ${T.id},
  comentario_id      INTEGER NOT NULL,
  texto              TEXT NOT NULL,
  anotado_por        INTEGER,
  anotado_por_nombre TEXT,
  creado_en          ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Entradas a la plataforma (pedido de Carlos, 13-dic-2026: solo las ve el
-- administrador). Una fila por cada vez que la persona usa la app: empieza al
-- abrirla y termina en su último «latido» (la app avisa cada minuto mientras
-- está en pantalla). Fechas en ISO (UTC).
CREATE TABLE IF NOT EXISTS ingresos_usuario (
  id         ${T.id},
  usuario_id INTEGER NOT NULL,
  inicio     TEXT NOT NULL,
  fin        TEXT NOT NULL,
  segundos   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS ingresos_usuario_inicio ON ingresos_usuario (inicio);
CREATE INDEX IF NOT EXISTS ingresos_usuario_usuario ON ingresos_usuario (usuario_id, id);

-- Avisos de la basura mandados a mano por la garita o la patrulla (sin GPS,
-- pedido de Carlos el 13-dic-2026). todos = 1: «salió la basura» a todas las
-- casas con el aviso activado. Si no, a las casas cerca del punto tocado.
CREATE TABLE IF NOT EXISTS basura_avisos_manual (
  id             ${T.id},
  usuario_id     INTEGER,
  usuario_nombre TEXT,
  lat            ${T.num},
  lng            ${T.num},
  todos          INTEGER NOT NULL DEFAULT 0,
  avisados       INTEGER NOT NULL DEFAULT 0,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
);

-- Calles del residencial (pedido de Carlos, 13-dic-2026). Los nombres los
-- puso la comunidad y no salen en ningún mapa. Cada fila es un tramo de
-- calle (una línea): el borrador sale del recorrido GPS de la moto patrulla
-- y el supervisor o la oficina le ponen el nombre. Varios tramos con el
-- mismo nombre forman una calle. puntos = JSON con la lista de [lat, lng].
-- origen: gps (del borrador) o dibujado (a mano en la pantalla).
CREATE TABLE IF NOT EXISTS calles_tramos (
  id              ${T.id},
  nombre          TEXT,
  puntos          TEXT NOT NULL,
  largo_m         INTEGER NOT NULL DEFAULT 0,
  origen          TEXT NOT NULL DEFAULT 'gps',
  actualizado_por TEXT,
  actualizado_en  TEXT
)
`;

// Crea el esquema (idempotente).
for (const sentencia of ESQUEMA.split(';')) {
  const s = sentencia.trim();
  if (s) await db.exec(s);
}

// ----- Migración ligera: columna 'codigo' en visitantes (bases antiguas) -----
async function tieneColumna(tabla, columna) {
  if (client === 'postgres') {
    const r = await db.get(
      'SELECT 1 FROM information_schema.columns WHERE table_name = ? AND column_name = ?',
      [tabla, columna]
    );
    return !!r;
  }
  const cols = await db.all(`PRAGMA table_info(${tabla})`);
  return cols.some((c) => c.name === columna);
}

// Años de período de la Directiva/presidentes (bases creadas antes de este cambio).
for (const col of ['anio_desde', 'anio_hasta']) {
  if (!(await tieneColumna('directiva', col))) {
    await db.exec(`ALTER TABLE directiva ADD COLUMN ${col} INTEGER`);
  }
}
// Temas sensibles (religión, política): cada residente elige en «Mi perfil» si
// quiere ver esas actividades y avisos. Al crear la columna se clasifica lo que
// ya existe (misas, elecciones…) con la misma regla que usa la agenda.
await db.exec(`CREATE TABLE IF NOT EXISTS preferencias_temas (
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tema       TEXT NOT NULL,
  ver        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (usuario_id, tema)
)`);
for (const [tabla, campos] of [['actividades_programadas', 'id, tipo, titulo, descripcion'], ['avisos_seguridad', 'id, titulo, mensaje']]) {
  if (!(await tieneColumna(tabla, 'tema'))) {
    await db.exec(`ALTER TABLE ${tabla} ADD COLUMN tema TEXT`);
    const { temaSugerido } = await import('./temas.js');
    for (const f of await db.all(`SELECT ${campos} FROM ${tabla}`)) {
      const tema = temaSugerido(f);
      if (tema) await db.run(`UPDATE ${tabla} SET tema = ? WHERE id = ?`, [tema, f.id]);
    }
  }
}
// Alias (apodo con que se conoce a la persona, p. ej. «Wilson»).
for (const t of ['empleados', 'usuarios']) {
  if (!(await tieneColumna(t, 'alias'))) await db.exec(`ALTER TABLE ${t} ADD COLUMN alias TEXT`);
}
// Denuncias de residentes: origen del incidente, norma incumplida y respuesta al residente.
for (const [col, tipo] of [['lat', 'REAL'], ['lng', 'REAL'], ['precision_m', 'REAL'], ['origen', "TEXT DEFAULT 'seguridad'"], ['norma', 'TEXT'], ['respuesta', 'TEXT'], ['respondido_en', 'TEXT'], ['respondido_por', 'INTEGER'], ['nota_interna', 'TEXT']]) {
  if (!(await tieneColumna('incidentes', col))) await db.exec(`ALTER TABLE incidentes ADD COLUMN ${col} ${tipo}`);
}
// Videos de evidencia de los incidentes (arreglo JSON de rutas /uploads/...).
// «La basura va por tu calle»: ubicación de la casa que marca el residente.
for (const [col, tipo] of [['casa_lat', T.num], ['casa_lng', T.num], ['aviso_basura', 'INTEGER DEFAULT 0']]) {
  if (!(await tieneColumna('usuarios', col))) await db.exec(`ALTER TABLE usuarios ADD COLUMN ${col} ${tipo}`);
}
// Inicio personalizable del personal: recuadros anclados en orden, en JSON
// ([{clave, tamano}]). NULL = nunca lo personalizó (usa el de su rol).
if (!(await tieneColumna('usuarios', 'inicio_recuadros'))) await db.exec('ALTER TABLE usuarios ADD COLUMN inicio_recuadros TEXT');
// Enlace privado con el que un proveedor publica novedades (sin clave).
if (!(await tieneColumna('proveedores_servicio', 'token_publicar'))) await db.exec('ALTER TABLE proveedores_servicio ADD COLUMN token_publicar TEXT');
if (!(await tieneColumna('incidentes', 'videos'))) await db.exec('ALTER TABLE incidentes ADD COLUMN videos TEXT');
// Turnos automáticos: de qué rotación salió, si está cancelado y quién lo cambió.
for (const [col, tipo] of [['origen', "TEXT DEFAULT 'manual'"], ['rotacion_id', 'INTEGER'], ['estado', "TEXT DEFAULT 'programado'"],
  ['modificado_por', 'INTEGER'], ['motivo', 'TEXT']]) {
  if (!(await tieneColumna('turnos', col))) await db.exec(`ALTER TABLE turnos ADD COLUMN ${col} ${tipo}`);
}
// Puesto del turno de seguridad: jefe_garita (portón) | patrulla | otro.
if (!(await tieneColumna('turnos', 'puesto'))) {
  await db.exec('ALTER TABLE turnos ADD COLUMN puesto TEXT');
}
// Profesión de cada miembro de la Directiva (p. ej. Abogado, Odontóloga).
if (!(await tieneColumna('directiva', 'profesion'))) {
  await db.exec('ALTER TABLE directiva ADD COLUMN profesion TEXT');
}
// Nombre del destinatario guardado en la notificación (sobrevive si luego se
// borra el propietario, para que la columna PROPIETARIO no quede vacía).
if (!(await tieneColumna('notificaciones', 'nombre_destino'))) {
  await db.exec('ALTER TABLE notificaciones ADD COLUMN nombre_destino TEXT');
}
// Fechas del período (dd/mm/aa en pantalla; se guardan en ISO yyyy-mm-dd).
for (const col of ['fecha_desde', 'fecha_hasta']) {
  if (!(await tieneColumna('directiva', col))) {
    await db.exec(`ALTER TABLE directiva ADD COLUMN ${col} TEXT`);
  }
}

if (!(await tieneColumna('visitantes', 'codigo'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN codigo TEXT');
}
if (!(await tieneColumna('visitantes', 'email'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN email TEXT');
}
// Parentesco del núcleo familiar (cuando el visitante es de tipo 'familiar').
if (!(await tieneColumna('visitantes', 'parentesco'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN parentesco TEXT');
}
// «🚫 Ya no viene» (pedido de Carlos, 14-dic-2026): la garita o la oficina
// sacan de «sin llegar» a un invitado cuya visita se canceló.
if (!(await tieneColumna('visitantes', 'no_viene_en'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN no_viene_en TEXT');
}
if (!(await tieneColumna('visitantes', 'no_viene_por'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN no_viene_por INTEGER');
}
if (!(await tieneColumna('incidentes', 'responsable_id'))) {
  await db.exec('ALTER TABLE incidentes ADD COLUMN responsable_id INTEGER REFERENCES empleados(id)');
}
if (!(await tieneColumna('incidentes', 'foto'))) {
  await db.exec('ALTER TABLE incidentes ADD COLUMN foto TEXT');
}
if (!(await tieneColumna('incidentes', 'propietario_id'))) {
  await db.exec('ALTER TABLE incidentes ADD COLUMN propietario_id INTEGER REFERENCES propietarios(id)');
}
if (!(await tieneColumna('incidentes', 'involucrado'))) {
  await db.exec('ALTER TABLE incidentes ADD COLUMN involucrado TEXT');
}
// Fotos adicionales de evidencia de un incidente (arreglo JSON de rutas).
if (!(await tieneColumna('incidentes', 'fotos_extra'))) {
  await db.exec('ALTER TABLE incidentes ADD COLUMN fotos_extra TEXT');
}
// Columnas para enlazar los registros automáticos del GPS.
if (!(await tieneColumna('viajes_vertedero', 'vehiculo_id'))) {
  await db.exec('ALTER TABLE viajes_vertedero ADD COLUMN vehiculo_id INTEGER REFERENCES vehiculos(id)');
}
if (!(await tieneColumna('viajes_vertedero', 'origen'))) {
  await db.exec("ALTER TABLE viajes_vertedero ADD COLUMN origen TEXT DEFAULT 'manual'");
}
if (!(await tieneColumna('rondas', 'vehiculo_id'))) {
  await db.exec('ALTER TABLE rondas ADD COLUMN vehiculo_id INTEGER REFERENCES vehiculos(id)');
}
if (!(await tieneColumna('rondas', 'geocerca_id'))) {
  await db.exec('ALTER TABLE rondas ADD COLUMN geocerca_id INTEGER REFERENCES geocercas(id)');
}
if (!(await tieneColumna('rondas', 'origen'))) {
  await db.exec("ALTER TABLE rondas ADD COLUMN origen TEXT DEFAULT 'manual'");
}
// Ubicación del celular al registrar la ronda (debe estar dentro del residencial).
for (const [col, tipo] of [['lat', 'REAL'], ['lng', 'REAL'], ['precision_m', 'REAL']]) {
  if (!(await tieneColumna('rondas', col))) await db.exec(`ALTER TABLE rondas ADD COLUMN ${col} ${tipo}`);
}
// Datos adicionales del propietario: número de carnet, tipo de propiedad
// (solar / residencia) y fotos del frente de la propiedad (JSON de rutas).
if (!(await tieneColumna('propietarios', 'carnet'))) {
  await db.exec('ALTER TABLE propietarios ADD COLUMN carnet TEXT');
}
if (!(await tieneColumna('propietarios', 'tipo_propiedad'))) {
  await db.exec('ALTER TABLE propietarios ADD COLUMN tipo_propiedad TEXT');
}
if (!(await tieneColumna('propietarios', 'fotos_propiedad'))) {
  await db.exec('ALTER TABLE propietarios ADD COLUMN fotos_propiedad TEXT');
}
// Token para el enlace privado del estado de cuenta del propietario.
if (!(await tieneColumna('propietarios', 'token_cuenta'))) {
  await db.exec('ALTER TABLE propietarios ADD COLUMN token_cuenta TEXT');
}
// Código de la credencial de acceso del propietario (para su QR de entrada).
if (!(await tieneColumna('propietarios', 'codigo'))) {
  await db.exec('ALTER TABLE propietarios ADD COLUMN codigo TEXT');
}
// Datos personales ampliados de la ficha del propietario.
for (const [col, tipo] of [
  ['tipo_documento', "TEXT DEFAULT 'cedula'"],
  ['fecha_nacimiento', 'TEXT'],
  ['nacionalidad', 'TEXT'],
  ['movil', 'TEXT'],
  ['vive_fuera', 'INTEGER DEFAULT 0'],
  ['pais_residencia', 'TEXT'],
  ['representante', 'TEXT'],
  ['representante_telefono', 'TEXT'],
  ['representante_documento', 'TEXT'],
  // 1 = se puede localizar/contactar para el cobro; 0 = no localizable.
  ['localizable', 'INTEGER DEFAULT 1'],
]) {
  if (!(await tieneColumna('propietarios', col))) {
    await db.exec(`ALTER TABLE propietarios ADD COLUMN ${col} ${tipo}`);
  }
}
// Cuentas bancarias: datos para que el propietario sepa dónde pagar la cuota.
for (const [col, tipo] of [
  ['titular', 'TEXT'],
  ['tipo_cuenta', 'TEXT'],
  ['para_pago', 'INTEGER DEFAULT 1'],
]) {
  if (!(await tieneColumna('cuentas_bancarias', col))) {
    await db.exec(`ALTER TABLE cuentas_bancarias ADD COLUMN ${col} ${tipo}`);
  }
}

// Enlace de un usuario con su propietario (acceso del propietario con contraseña).
if (!(await tieneColumna('usuarios', 'propietario_id'))) {
  await db.exec('ALTER TABLE usuarios ADD COLUMN propietario_id INTEGER REFERENCES propietarios(id)');
}
// Obliga a cambiar la contraseña temporal en el primer ingreso.
if (!(await tieneColumna('usuarios', 'debe_cambiar'))) {
  await db.exec('ALTER TABLE usuarios ADD COLUMN debe_cambiar INTEGER NOT NULL DEFAULT 0');
}
// Un mismo aviso (misma clave) no se repite para el mismo usuario.
await db.exec('CREATE UNIQUE INDEX IF NOT EXISTS avisos_usuario_clave ON avisos (usuario_id, clave)');
// Número de contrato (NIC) de Edesur de cada propiedad.
// Envío del acceso a varios propietarios (routes/envioAccesos.js): la oficina
// confirma que el correo y el WhatsApp son suyos antes de enviarle su enlace.
for (const col of ['contacto_verificado_en', 'contacto_verificado_por', 'acceso_enviado_en', 'acceso_enviado_canales']) {
  if (!(await tieneColumna('propietarios', col))) {
    await db.exec(`ALTER TABLE propietarios ADD COLUMN ${col} TEXT`);
  }
}
if (!(await tieneColumna('propietarios', 'nic_edesur'))) {
  await db.exec('ALTER TABLE propietarios ADD COLUMN nic_edesur TEXT');
}
// Con quién entró o salió el empleado (sus dependientes), como texto.
if (!(await tieneColumna('accesos_empleado', 'acompanantes'))) {
  await db.exec('ALTER TABLE accesos_empleado ADD COLUMN acompanantes TEXT');
}
// Foto del empleado del propietario (para identificarlo en el portón).
if (!(await tieneColumna('empleados_propietario', 'foto'))) {
  await db.exec('ALTER TABLE empleados_propietario ADD COLUMN foto TEXT');
}
// Familiares e invitados registrados por un inquilino: cada quien ve su lista.
if (!(await tieneColumna('visitantes', 'inquilino_id'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN inquilino_id INTEGER REFERENCES usuarios(id)');
}
// Código de acceso propio del inquilino (su pase QR no es el del propietario).
// Chat de Telegram vinculado (para recuperar la contraseña por el bot).
if (!(await tieneColumna('usuarios', 'telegram_chat_id'))) {
  await db.exec('ALTER TABLE usuarios ADD COLUMN telegram_chat_id TEXT');
}
// Código de un solo uso para vincular Telegram desde la app (y su vencimiento).
if (!(await tieneColumna('usuarios', 'telegram_codigo'))) {
  await db.exec('ALTER TABLE usuarios ADD COLUMN telegram_codigo TEXT');
  await db.exec('ALTER TABLE usuarios ADD COLUMN telegram_codigo_vence TEXT');
}
if (!(await tieneColumna('usuarios', 'codigo'))) {
  await db.exec('ALTER TABLE usuarios ADD COLUMN codigo TEXT');
}
// Cuenta institucional de un cargo de la Directiva («presidencia», «tesoreria»…).
// Ver cargosDirectiva.js.
if (!(await tieneColumna('usuarios', 'cargo_directiva'))) {
  await db.exec('ALTER TABLE usuarios ADD COLUMN cargo_directiva TEXT');
}
// Cuenta PERSONAL (de propietario) de un miembro de la Directiva (6-dic-2026).
// Con ella ve en su portal lo que la Directiva revisa (p. ej. los proveedores
// «en evaluación»). La marca la oficina en «Usuarios».
if (!(await tieneColumna('usuarios', 'miembro_directiva'))) {
  await db.exec('ALTER TABLE usuarios ADD COLUMN miembro_directiva INTEGER NOT NULL DEFAULT 0');
}
// Relación de una cuenta de propietario con el titular de la propiedad
// (titular, cónyuge, hijo, apoderado…). Ver relacionTitular.js.
if (!(await tieneColumna('usuarios', 'relacion_titular'))) {
  await db.exec('ALTER TABLE usuarios ADD COLUMN relacion_titular TEXT');
}
// Cuenta que creó la invitación desde su portal (propietario o inquilino).
// Sirve para avisar de la llegada a quien invitó; las que registra la garita
// u oficina quedan sin ella y se avisan a quien vive en la casa (avisoVisita.js).
if (!(await tieneColumna('visitantes', 'invitado_por'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN invitado_por INTEGER REFERENCES usuarios(id)');
}
// Acompañantes: cuántas personas puede traer el invitado (lo fija quien invita)
// y cuántas entraron con él según la garita.
if (!(await tieneColumna('visitantes', 'acompanantes'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN acompanantes INTEGER NOT NULL DEFAULT 0');
}
if (!(await tieneColumna('accesos', 'acompanantes'))) {
  await db.exec('ALTER TABLE accesos ADD COLUMN acompanantes INTEGER');
}
// Invitación para varios (v152): un solo enlace que quien invita manda a
// muchos (varios chats de WhatsApp o un grupo). Cada persona que lo abre
// escribe sus datos y recibe su PROPIA invitación con su QR, hasta llenar
// los cupos. Ver invitacionGrupo.js.
await db.exec(`CREATE TABLE IF NOT EXISTS invitaciones_grupo (
  id             ${T.id},
  propietario_id INTEGER NOT NULL REFERENCES propietarios(id) ON DELETE CASCADE,
  inquilino_id   INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_por     INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
  token          TEXT NOT NULL UNIQUE,
  titulo         TEXT,
  fecha_visita   TEXT NOT NULL,
  cupos          INTEGER NOT NULL DEFAULT 10,
  activo         INTEGER NOT NULL DEFAULT 1,
  creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora}
)`);
// Invitación de grupo desde la OFICINA (13-dic-2026): la crea la administración
// para una institución (p. ej., una iglesia que pide un bautizo en el río), sin
// propietario. `anfitrion_texto` es el nombre de la institución anfitriona.
if (!(await tieneColumna('invitaciones_grupo', 'anfitrion_texto'))) {
  await db.exec('ALTER TABLE invitaciones_grupo ADD COLUMN anfitrion_texto TEXT');
}
if (client === 'postgres') {
  const c = await db.get(
    "SELECT is_nullable FROM information_schema.columns WHERE table_name = 'invitaciones_grupo' AND column_name = 'propietario_id'"
  );
  if (c && c.is_nullable === 'NO') await db.exec('ALTER TABLE invitaciones_grupo ALTER COLUMN propietario_id DROP NOT NULL');
} else {
  const c = (await db.all('PRAGMA table_info(invitaciones_grupo)')).find((x) => x.name === 'propietario_id');
  if (c && Number(c.notnull) === 1) {
    // SQLite no quita un NOT NULL: se rehace la tabla con los mismos datos. Las
    // llaves foráneas se apagan para que borrar la vieja no suelte los
    // visitantes (visitantes.grupo_id apunta a esta tabla por su nombre).
    await db.exec(`PRAGMA foreign_keys = OFF;
      BEGIN;
      CREATE TABLE invitaciones_grupo_nueva (
        id             ${T.id},
        propietario_id INTEGER REFERENCES propietarios(id) ON DELETE CASCADE,
        inquilino_id   INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
        creado_por     INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
        token          TEXT NOT NULL UNIQUE,
        titulo         TEXT,
        fecha_visita   TEXT NOT NULL,
        cupos          INTEGER NOT NULL DEFAULT 10,
        activo         INTEGER NOT NULL DEFAULT 1,
        creado_en      ${T.ts} NOT NULL DEFAULT ${T.ahora},
        anfitrion_texto TEXT
      );
      INSERT INTO invitaciones_grupo_nueva (id, propietario_id, inquilino_id, creado_por, token, titulo, fecha_visita, cupos, activo, creado_en, anfitrion_texto)
        SELECT id, propietario_id, inquilino_id, creado_por, token, titulo, fecha_visita, cupos, activo, creado_en, anfitrion_texto FROM invitaciones_grupo;
      DROP TABLE invitaciones_grupo;
      ALTER TABLE invitaciones_grupo_nueva RENAME TO invitaciones_grupo;
      COMMIT;
      PRAGMA foreign_keys = ON;`);
  }
}
if (!(await tieneColumna('visitantes', 'grupo_id'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN grupo_id INTEGER REFERENCES invitaciones_grupo(id) ON DELETE SET NULL');
}
// Placa del vehículo con que entró el visitante (la confirma la garita).
if (!(await tieneColumna('accesos', 'placa'))) {
  await db.exec('ALTER TABLE accesos ADD COLUMN placa TEXT');
}
if (!(await tieneColumna('visitas', 'placa'))) {
  await db.exec('ALTER TABLE visitas ADD COLUMN placa TEXT');
}
// Cédula / pasaporte del visitante al entrar y si la garita la verificó.
if (!(await tieneColumna('accesos', 'documento'))) {
  await db.exec('ALTER TABLE accesos ADD COLUMN documento TEXT');
}
if (!(await tieneColumna('accesos', 'documento_verificado'))) {
  await db.exec('ALTER TABLE accesos ADD COLUMN documento_verificado INTEGER NOT NULL DEFAULT 0');
}
// Entró en el carro de otro invitado (13-dic-2026): id del visitante con quien
// entró (ver «Ya está dentro» y «¿Vienen otros invitados?» en el Portón).
if (!(await tieneColumna('accesos', 'entro_con'))) {
  await db.exec('ALTER TABLE accesos ADD COLUMN entro_con INTEGER');
}
if (!(await tieneColumna('visitas', 'documento'))) {
  await db.exec('ALTER TABLE visitas ADD COLUMN documento TEXT');
}
// Cuándo el invitado completó su cédula / placa desde su credencial.
if (!(await tieneColumna('visitantes', 'datos_invitado_en'))) {
  await db.exec(`ALTER TABLE visitantes ADD COLUMN datos_invitado_en ${client === 'postgres' ? 'TIMESTAMPTZ' : 'TEXT'}`);
}
// Invitación enviada por WhatsApp sin nombre: el invitado lo escribe en su
// credencial. Mientras sea 1 no hay QR ni puede entrar por el Portón.
if (!(await tieneColumna('visitantes', 'nombre_pendiente'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN nombre_pendiente INTEGER NOT NULL DEFAULT 0');
}
// A quién le mandó el propietario la invitación por WhatsApp (solo lo ve él),
// para saber a quién llamar mientras el invitado no escriba su nombre.
if (!(await tieneColumna('visitantes', 'para_quien'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN para_quien TEXT');
}
// Fotos subidas desde la Agenda: quedan unidas a su actividad (no dependen
// del título ni de la fecha para encontrarse).
if (!(await tieneColumna('documentos', 'actividad_id'))) {
  await db.exec('ALTER TABLE documentos ADD COLUMN actividad_id INTEGER');
}
// Lo que el invitado va escribiendo en su enlace antes de terminar (nombre) y
// cuándo lo abrió: el propietario sabe quién es y a quién llamar.
if (!(await tieneColumna('visitantes', 'nombre_borrador'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN nombre_borrador TEXT');
}
if (!(await tieneColumna('visitantes', 'abierto_en'))) {
  await db.exec(`ALTER TABLE visitantes ADD COLUMN abierto_en ${client === 'postgres' ? 'TIMESTAMPTZ' : 'TEXT'}`);
}
// Día de la visita del invitado (aaaa-mm-dd). Su QR fijo vale solo ese día.
// Vacío (invitaciones anteriores): el QR que se ve vale solo el día en que se abre.
if (!(await tieneColumna('visitantes', 'fecha_visita'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN fecha_visita TEXT');
}
// Último día de la visita (aaaa-mm-dd) si el invitado se queda varios días
// (p. ej., un fin de semana). Vacío: solo fecha_visita. La invitación vence al
// terminar ese día (ver salidaAutomatica.js).
if (!(await tieneColumna('visitantes', 'fecha_hasta'))) {
  await db.exec('ALTER TABLE visitantes ADD COLUMN fecha_hasta TEXT');
}
// Las sesiones iniciadas antes de esta fecha dejan de valer (traspaso de cargo).
if (!(await tieneColumna('usuarios', 'sesiones_desde'))) {
  await db.exec('ALTER TABLE usuarios ADD COLUMN sesiones_desde TEXT');
}
// Carné del empleado del propietario.
if (!(await tieneColumna('empleados_propietario', 'carnet'))) {
  await db.exec('ALTER TABLE empleados_propietario ADD COLUMN carnet TEXT');
}
// Descuento autorizado por la presidencia sobre una cuota (máx. 20%).
if (!(await tieneColumna('facturas', 'descuento_pct'))) {
  await db.exec(`ALTER TABLE facturas ADD COLUMN descuento_pct ${client === 'postgres' ? 'NUMERIC' : 'REAL'} DEFAULT 0`);
}
if (!(await tieneColumna('facturas', 'descuento_motivo'))) {
  await db.exec('ALTER TABLE facturas ADD COLUMN descuento_motivo TEXT');
}
if (!(await tieneColumna('facturas', 'descuento_por'))) {
  await db.exec('ALTER TABLE facturas ADD COLUMN descuento_por INTEGER REFERENCES usuarios(id)');
}
if (!(await tieneColumna('facturas', 'descuento_en'))) {
  await db.exec(`ALTER TABLE facturas ADD COLUMN descuento_en ${client === 'postgres' ? 'TIMESTAMPTZ' : 'TEXT'}`);
}
// Datos adicionales de la ficha del empleado (recursos humanos).
const COLUMNAS_RH = [
  ['fecha_nacimiento', 'TEXT'], ['nacionalidad', 'TEXT'], ['estado_civil', 'TEXT'],
  ['genero', 'TEXT'], ['direccion', 'TEXT'], ['tipo_contrato', 'TEXT'],
  ['nss', 'TEXT'], ['contacto_emergencia', 'TEXT'], ['telefono_emergencia', 'TEXT'],
  ['banco', 'TEXT'], ['cuenta_banco', 'TEXT'], ['notas', 'TEXT'],
];
for (const [col, tipo] of COLUMNAS_RH) {
  if (!(await tieneColumna('empleados', col))) {
    await db.exec(`ALTER TABLE empleados ADD COLUMN ${col} ${tipo}`);
  }
}
// El tipo de propiedad 'residencia' pasa a llamarse 'edificado'.
await db.run("UPDATE propietarios SET tipo_propiedad = 'edificado' WHERE tipo_propiedad = 'residencia'");

// Brazo/punto de acceso en la cola de la barrera (bases creadas antes de los 3 brazos).
if (!(await tieneColumna('comandos_barrera', 'punto'))) {
  await db.exec("ALTER TABLE comandos_barrera ADD COLUMN punto TEXT NOT NULL DEFAULT 'entrada'");
}

// Depreciación de activos: distingue activos fijos de los que se deprecian.
if (!(await tieneColumna('activos', 'depreciable'))) {
  await db.exec('ALTER TABLE activos ADD COLUMN depreciable INTEGER DEFAULT 0');
}
if (!(await tieneColumna('activos', 'vida_util_anios'))) {
  await db.exec(`ALTER TABLE activos ADD COLUMN vida_util_anios ${client === 'postgres' ? 'NUMERIC' : 'REAL'}`);
}
if (!(await tieneColumna('activos', 'valor_residual'))) {
  await db.exec(`ALTER TABLE activos ADD COLUMN valor_residual ${client === 'postgres' ? 'NUMERIC' : 'REAL'} DEFAULT 0`);
}
// Genera el token de cuenta para los propietarios que aún no lo tienen.
const sinToken = await db.all('SELECT id FROM propietarios WHERE token_cuenta IS NULL');
for (const p of sinToken) {
  await db.run('UPDATE propietarios SET token_cuenta = ? WHERE id = ?', [generarCodigo() + generarCodigo().slice(3), p.id]);
}
// Genera el código de acceso (QR) para los propietarios que aún no lo tienen.
const sinCodigoProp = await db.all('SELECT id FROM propietarios WHERE codigo IS NULL');
for (const p of sinCodigoProp) {
  await db.run('UPDATE propietarios SET codigo = ? WHERE id = ?', [generarCodigo(), p.id]);
}
const sinCodigo = await db.all('SELECT id FROM visitantes WHERE codigo IS NULL');
for (const v of sinCodigo) {
  await db.run('UPDATE visitantes SET codigo = ? WHERE id = ?', [generarCodigo(), v.id]);
}

// Catálogo base de tipos de incidencia (se crean solo si no existen).
const TIPOS_INCIDENCIA_BASE = [
  'Producción de ruidos',
  'Riñas',
  'Accidente',
  'Choque o daño a vehículo',
  'Robo',
  'Violación de propiedad',
  'Verter residuos sólidos',
  'Quema de basura',
  'Otro',
];
for (const nombre of TIPOS_INCIDENCIA_BASE) {
  await db.run(
    'INSERT INTO tipos_incidencia (nombre) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM tipos_incidencia WHERE nombre = ?)',
    [nombre, nombre]
  );
}

// Fecha del acta/documento en normas (bases antiguas).
if (!(await tieneColumna('documentos', 'fecha'))) {
  await db.exec(`ALTER TABLE documentos ADD COLUMN fecha ${client === 'postgres' ? 'DATE' : 'TEXT'}`);
}

// Contenido inicial de normas y reglamentos (se crean solo si no existen).
const { DOCUMENTOS_BASE } = await import('./documentosBase.js');
for (const d of DOCUMENTOS_BASE) {
  await db.run(
    `INSERT INTO documentos (titulo, categoria, descripcion, contenido, fecha, publicado, orden)
     SELECT ?, ?, ?, ?, ?, 1, ? WHERE NOT EXISTS (SELECT 1 FROM documentos WHERE titulo = ?)`,
    [d.titulo, d.categoria, d.descripcion, d.contenido, d.fecha || null, d.orden, d.titulo]
  );
}

// Valores de configuración por defecto.
// - meta_rondas_turno: meta de rondas por turno.
// - gps_token: clave que el proveedor de GPS usa para enviarnos las posiciones.
const CONFIG_DEFECTO = {
  meta_rondas_turno: '6',
  // Energía: circuito de Edesur que alimenta el proyecto (según la CDEEE,
  // Lomas Lindas está en el CSAT101D) y su estado, que actualiza la garita.
  energia_circuito: 'CSAT101D',
  energia_estado: 'normal',
  // Instrucciones de pago de la cuota que ve el propietario en su portal (editables).
  pago_titular: 'Asociación de Propietarios Centro de Retiro Lomas Lindas',
  pago_instrucciones: 'Después de pagar, envía la foto del comprobante a la oficina indicando tu nombre, tu número de carnet y el mes que estás pagando. La administración registrará el pago y tu saldo se actualizará.',
  pago_whatsapp: '',
  pago_correo: '',
  // Montos de la cuota de mantenimiento según el tipo de propiedad (editables).
  cuota_solar: '500',
  cuota_edificado: '1000',
  // Tasas de nómina (editables). AFP/SFS en %, escala del ISR en monto anual y %.
  nomina_afp: '2.87',
  nomina_sfs: '3.04',
  // Aportes patronales a la TSS (a cargo de la asociación, % del salario).
  nomina_afp_patronal: '7.10',   // AFP (pensión) patronal
  nomina_sfs_patronal: '7.09',   // SFS (salud) patronal
  nomina_srl: '1.20',            // Seguro de Riesgos Laborales (patronal)
  nomina_infotep: '1.00',        // INFOTEP (patronal)
  // Topes de cotización de la TSS (por salario mensual). El tope es un múltiplo
  // del salario mínimo cotizable. 0 en el salario mínimo = sin tope.
  // Actualizar el salario mínimo cotizable según la resolución vigente de la TSS.
  tss_salario_min_cotizable: '10000',
  tss_tope_sfs: '10',            // SFS: hasta 10 salarios mínimos cotizables
  tss_tope_afp: '20',            // AFP: hasta 20 salarios mínimos cotizables
  tss_tope_srl: '4',             // Riesgos laborales: hasta 4 salarios mínimos cotizables
  isr_exento: '416220',
  isr_tramo2: '624329',
  isr_tasa2: '15',
  isr_tramo3: '867123',
  isr_tasa3: '20',
  isr_tasa4: '25',
  // Fundamento estatutario de cada categoría de normas (editable): el artículo
  // de los Estatutos que sustenta la categoría. Ajustar a los estatutos reales.
  fundamento_reglamento_interno: 'Arts. 2, 4 y 7 de los Estatutos',
  fundamento_convivencia: 'Art. 2 de los Estatutos (convivencia)',
  fundamento_medio_ambiente: 'Art. 2 de los Estatutos (áreas comunes y entorno)',
  fundamento_resoluciones: 'Art. 7 de los Estatutos (facultades de la Directiva)',
  fundamento_resoluciones_asamblea_ordinaria: 'Arts. 6 y 8 de los Estatutos (asamblea ordinaria)',
  fundamento_resoluciones_asamblea_extraordinaria: 'Arts. 6 y 8 de los Estatutos (asamblea extraordinaria)',
  // Acceso por QR dinámico y barrera del portón.
  acceso_token_ttl: '45',     // segundos de validez del pase QR (rota antes de caducar)
  acceso_rele_url: '',        // URL del relé/controlador de la barrera (modo directo)
  acceso_abrir_en_salida: '1', // 1 = la barrera también abre al registrar salida
  // Modo de apertura de la barrera:
  //  - 'directo': el VPS hace un POST a acceso_rele_url (relé alcanzable desde la nube).
  //  - 'local'  : el VPS encola la orden y el "puente" de la caseta la ejecuta en la LAN.
  acceso_barrera_modo: 'directo',
  // Token que usa el puente de la caseta para autenticarse ante el VPS.
  acceso_bridge_token: generarCodigo() + generarCodigo().slice(3),
  acceso_bridge_visto: '',    // última vez (epoch ms) que el puente consultó; heartbeat
  acceso_pulso_ms: '1200',    // duración sugerida del pulso del relé (informativo para el puente)
  // Brazos (puntos de acceso) que maneja el puente, separados por coma.
  acceso_puntos: 'entrada,salida,propietarios',
  // Correo saliente (SMTP) para enviar las notificaciones. Editable desde el panel.
  // La contraseña (smtp_pass) NO se devuelve en la consulta general de configuración.
  smtp_activo: '0',
  smtp_host: '',
  smtp_port: '587',
  smtp_user: '',
  smtp_pass: '',
  smtp_from: '',
  gps_token: process.env.GPS_TOKEN || generarCodigo() + generarCodigo().slice(3),
  // Sincronización por consulta (pull) con la plataforma del proveedor (p. ej. Systrack+).
  gps_sync_activo: '0',
  gps_sync_url: '',
  gps_sync_token: '',
  gps_sync_intervalo: '60', // segundos entre consultas
};
for (const [clave, valor] of Object.entries(CONFIG_DEFECTO)) {
  await db.run(
    'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
    [clave, valor, clave]
  );
}

export function generarCodigo() {
  const hex = Math.random().toString(16).slice(2, 10).toUpperCase().padEnd(8, '0');
  return `LL-${hex}`;
}

export default db;
