// Inicio personalizable de los portales del personal («anclar al inicio»).
//
// Dónde se guarda: en usuarios.inicio_recuadros (texto JSON):
//   NULL        nunca lo personalizó → se usa el inicio por defecto de su rol
//   '[...]'     su inicio, en orden: [{ "clave": "visitas", "tamano": "normal" }, ...]
//               ('[]' = lo dejó vacío a propósito)
// El inicio por defecto de cada rol vive en la tabla configuracion
// (inicio_defecto_<rol>); INICIO_DEFECTO es solo su semilla inicial.
// Siempre se filtra por permisos al leerlo: un recuadro sin permiso nunca sale.
import db from './db.js';
import { MAXIMO, TAMANOS, puedeVerModulo, modulosPermitidos, paraCliente, porClaveDe, gruposDe, esResidente } from './modulosInicio.js';

// Semilla del inicio por defecto (máximo 10 cada uno). Se puede cambiar
// después en la tabla configuracion sin tocar el código.
export const INICIO_DEFECTO = {
  // Guardia / portería
  seguridad: ['porton', 'visitas', 'incidentes'],
  jefe_garita: ['porton', 'visitas', 'incidentes'],
  supervisor: ['porton', 'visitas', 'incidentes', 'rondas', 'turnos'],
  patrullero: ['rondas', 'incidentes'],
  // Oficina (hace de tesorería)
  administracion: ['control_acceso', 'incidentes', 'cuentas_por_cobrar', 'panel_financiero', 'facturas',
    'gastos', 'bancos', 'propietarios', 'agenda', 'resumen'],
  // Directiva, presidencia y administrador: las 10 principales (lo demás, desde ☰)
  presidente: ['panel_financiero', 'cuentas_por_cobrar', 'estado_ingresos_gastos', 'facturas', 'propietarios',
    'agenda', 'directiva', 'documentos', 'reportes', 'resumen'],
  directiva: ['panel_financiero', 'cuentas_por_cobrar', 'estado_ingresos_gastos', 'facturas', 'propietarios',
    'agenda', 'directiva', 'documentos', 'reportes', 'resumen'],
  admin: ['control_acceso', 'incidentes', 'cuentas_por_cobrar', 'panel_financiero', 'propietarios',
    'agenda', 'empleados', 'usuarios', 'permisos', 'resumen'],
  // Residentes: lo del día a día (el inquilino no ve cuotas: tiene su núcleo familiar)
  propietario: ['invitados', 'garita', 'pase', 'cuenta', 'avisos-seguridad', 'agenda', 'denuncias', 'basura'],
  inquilino: ['invitados', 'garita', 'pase', 'familia', 'avisos-seguridad', 'agenda', 'denuncias', 'basura'],
};

// Opciones de residentes que solo salen si hay datos («cond» en el registro).
// Devuelve las claves que hoy NO están disponibles para esa persona.
export async function ocultasDe(usuario) {
  const ocultas = new Set();
  if (!esResidente(usuario?.rol)) return ocultas;
  const n = async (sql, p = []) => Number((await db.get(sql, p))?.n) || 0;
  if (usuario.rol !== 'propietario' || !usuario.propietario_id
    || !(await n('SELECT COUNT(*) AS n FROM empleados_propietario WHERE propietario_id = ?', [usuario.propietario_id]))) {
    ocultas.add('empleados');
  }
  if (!(await n("SELECT COUNT(*) AS n FROM directiva WHERE tipo = 'directiva'"))) ocultas.add('directiva');
  // Registro de comentarios: solo las cuentas marcadas «miembro de la Directiva».
  if (!usuario.miembro_directiva) ocultas.add('comentarios');
  return ocultas;
}

const claveConfig = (rol) => `inicio_defecto_${rol}`;

// Siembra el inicio por defecto de cada rol si aún no existe (idempotente:
// no pisa lo que se haya cambiado después en configuracion).
export async function sembrarInicioDefecto() {
  for (const [rol, claves] of Object.entries(INICIO_DEFECTO)) {
    const existe = await db.get('SELECT 1 AS x FROM configuracion WHERE clave = ?', [claveConfig(rol)]);
    if (!existe) {
      await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)',
        [claveConfig(rol), JSON.stringify(claves.map((clave) => ({ clave, tamano: 'normal' })))]);
    }
  }
}

// Convierte lo guardado (texto o arreglo, claves sueltas o {clave,tamano}) en
// una lista limpia: solo módulos que existen y que el rol puede ver, sin
// repetidos, con tamaño válido y como máximo MAXIMO.
export function limpiarLista(rol, lista, ocultas = new Set()) {
  const POR_CLAVE = porClaveDe(rol);
  let arr = lista;
  if (typeof arr === 'string') {
    try { arr = JSON.parse(arr); } catch { arr = []; }
  }
  if (!Array.isArray(arr)) return [];
  const vistos = new Set();
  const salida = [];
  for (const x of arr) {
    const clave = typeof x === 'string' ? x : x?.clave;
    if (!clave || vistos.has(clave) || ocultas.has(clave)) continue;
    if (!puedeVerModulo(rol, POR_CLAVE.get(clave))) continue;
    vistos.add(clave);
    salida.push({ clave, tamano: TAMANOS.includes(x?.tamano) ? x.tamano : 'normal' });
    if (salida.length >= MAXIMO) break;
  }
  return salida;
}

export async function inicioDefectoDeRol(rol, ocultas) {
  const f = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [claveConfig(rol)]);
  return limpiarLista(rol, f ? f.valor : (INICIO_DEFECTO[rol] || []), ocultas);
}

// Inicio resuelto de una persona: el suyo (si lo personalizó) o el de su rol.
export async function resolverInicio(usuario, ocultas) {
  ocultas ||= await ocultasDe(usuario);
  const fila = await db.get('SELECT inicio_recuadros FROM usuarios WHERE id = ?', [usuario.id]);
  const propio = fila?.inicio_recuadros;
  const personalizado = propio != null;
  const recuadros = personalizado ? limpiarLista(usuario.rol, propio, ocultas) : await inicioDefectoDeRol(usuario.rol, ocultas);
  return { recuadros, personalizado };
}

// Valida lo que manda el cliente al guardar. Devuelve { error } con un
// mensaje que dice qué hacer, o { recuadros } listo para guardar.
export function validarInicio(rol, cuerpo, ocultas = new Set()) {
  const POR_CLAVE = porClaveDe(rol);
  const lista = cuerpo?.recuadros;
  if (!Array.isArray(lista)) {
    return { error: 'No llegó la lista de recuadros. Vuelve a abrir el Inicio y toca «Listo» otra vez.' };
  }
  if (lista.length > MAXIMO) {
    return { error: `Tu inicio admite hasta ${MAXIMO} recuadros y enviaste ${lista.length}. Quita ${lista.length - MAXIMO} con la ✕ y toca «Listo»; lo demás sigue en el menú ☰.` };
  }
  const vistos = new Set();
  for (const x of lista) {
    const clave = typeof x === 'string' ? x : x?.clave;
    const m = POR_CLAVE.get(clave);
    if (!m) return { error: `«${clave}» no es una opción del sistema. Recarga la página para ver las opciones al día y vuelve a intentarlo.` };
    if (ocultas.has(clave)) {
      return { error: `«${m.t}» no está disponible ahora en tu portal (no hay datos que mostrar). Quítalo y guarda; aparecerá en el menú ☰ cuando los haya.` };
    }
    if (!puedeVerModulo(rol, m)) {
      return { error: `«${m.t}» no está entre tus permisos, así que no puede ir en tu inicio. Quítalo y guarda; si lo necesitas, pide al administrador que te dé acceso en «Permisos por rol».` };
    }
    if (vistos.has(clave)) return { error: `«${m.t}» está dos veces. Quita uno de los dos y guarda.` };
    vistos.add(clave);
    if (x?.tamano != null && !TAMANOS.includes(x.tamano)) {
      return { error: `El tamaño de «${m.t}» no es válido. Elige «Normal» o «Ancho completo».` };
    }
  }
  return { recuadros: lista.map((x) => ({ clave: typeof x === 'string' ? x : x.clave, tamano: x?.tamano || 'normal' })) };
}

export async function guardarInicio(usuarioId, recuadros) {
  await db.run('UPDATE usuarios SET inicio_recuadros = ? WHERE id = ?',
    [recuadros == null ? null : JSON.stringify(recuadros), usuarioId]);
}

// Respuesta completa para el cliente: catálogo permitido + inicio resuelto.
export async function respuestaInicio(usuario) {
  const ocultas = await ocultasDe(usuario);
  const catalogo = modulosPermitidos(usuario.rol).filter((m) => !ocultas.has(m.clave)).map(paraCliente);
  const usados = new Set(catalogo.map((m) => m.grupo));
  const { recuadros, personalizado } = await resolverInicio(usuario, ocultas);
  return { catalogo, grupos: gruposDe(usuario.rol).filter((g) => usados.has(g.grupo)), recuadros, personalizado, maximo: MAXIMO };
}
