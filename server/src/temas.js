// Temas sensibles (religión y política): cada residente puede desactivarlos en
// Mi perfil → Mis preferencias. Vienen ACTIVADOS por defecto: solo se ocultan a
// quien los apagó. La oficina y el equipo de seguridad los ven siempre (tienen
// que prepararse para el evento).
// Cada actividad o aviso puede tener tema = 'religion' | 'politica' | NULL (general).
// Se usa la conexión directa (database.js): db.js importa este módulo al migrar.
import db from './database.js';

export const TEMAS = ['religion', 'politica'];
export const ROLES_RESIDENTE = ['propietario', 'inquilino'];
export const esResidente = (u) => ROLES_RESIDENTE.includes(u?.rol);

const sinTildes = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const RELIGION = /\b(misas?|capilla|parroquia|iglesia|diacono|sacerdote|parroco|padre \w+ (celebra|oficia)|eucaristia|rosario|novena|adviento|cuaresma|semana santa|bendicion|culto|oracion|catequesis|bautizo|retiro espiritual|virgen|santisimo)\b/;
const POLITICA = /\b(eleccion(es)?|eleccionaria|electoral|planchas?|candidat[oa]s?|candidatura|campana electoral|votacion(es)?|sufragio|partidos? politicos?|campana politica|diputad[oa]s?|senador(a|es)?|regidor(a|es)?|alcalde(sa)?)\b/;

// Tema que corresponde por el tipo y el texto (si la oficina no eligió uno).
export function temaSugerido({ tipo, titulo, descripcion, mensaje } = {}) {
  if (tipo === 'misa') return 'religion';
  const texto = sinTildes(`${titulo || ''} ${descripcion || ''} ${mensaje || ''}`);
  if (POLITICA.test(texto)) return 'politica';
  if (RELIGION.test(texto)) return 'religion';
  return null;
}

// Lo que viene del formulario: 'religion' | 'politica' | 'general' | 'auto' (o nada).
export function temaDe(b, base) {
  const t = b?.tema;
  if (TEMAS.includes(t)) return t;
  if (t === 'general') return null;
  return temaSugerido(base);
}

// Preferencias de un usuario: { religion: 0|1, politica: 0|1 } (1 si nunca lo cambió).
export async function preferenciasDe(usuarioId) {
  const pref = Object.fromEntries(TEMAS.map((t) => [t, 1]));
  if (!usuarioId) return pref;
  for (const f of await db.all('SELECT tema, ver FROM preferencias_temas WHERE usuario_id = ?', [usuarioId])) {
    if (TEMAS.includes(f.tema)) pref[f.tema] = Number(f.ver) ? 1 : 0;
  }
  return pref;
}

// Temas que un usuario NO debe ver (vacío para el personal).
export async function temasOcultos(usuario) {
  if (!esResidente(usuario)) return [];
  const pref = await preferenciasDe(usuario.id);
  return TEMAS.filter((t) => pref[t] === 0);
}

// Condición SQL para filtrar una tabla con columna «tema».
export function sqlSinTemas(alias, ocultos) {
  if (!ocultos.length) return { sql: '', params: [] };
  return { sql: ` AND (${alias}.tema IS NULL OR ${alias}.tema NOT IN (${ocultos.map(() => '?').join(', ')}))`, params: ocultos };
}

// ¿Este usuario quiere recibir avisos de este tema? (para las notificaciones)
export async function quiereTema(usuario, tema) {
  if (!tema || !esResidente(usuario)) return true;
  return (await preferenciasDe(usuario.id))[tema] !== 0;
}

export async function guardarPreferencia(usuarioId, tema, ver) {
  await db.run(
    `INSERT INTO preferencias_temas (usuario_id, tema, ver) VALUES (?, ?, ?)
       ON CONFLICT(usuario_id, tema) DO UPDATE SET ver = excluded.ver`,
    [usuarioId, tema, ver ? 1 : 0]
  );
}
