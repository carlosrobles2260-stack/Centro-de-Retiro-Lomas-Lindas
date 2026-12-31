// Control de la marca «Miembro de la Directiva» (Carlos, 15-dic-2026: «¿hay
// algún tipo de validación de que sea cierto?»). No hay una lista oficial con
// qué compararla, así que cada vez que se pone o se quita:
//   1. queda anotado quién lo hizo y cuándo (tabla marcas_directiva, se ve en
//      Usuarios → Cuentas de la Directiva → «Historial de la marca»);
//   2. se avisa a la cuenta de Presidencia y a la persona marcada (campanita +
//      celular), para que un error o un mal uso se note enseguida.
import db from './db.js';
import { avisar } from './alertas.js';

const TELEFONO_OFICINA = '809-350-4505';

export async function registrarMarcaDirectiva({ usuario_id, nombre, marcado, req }) {
  const hechoPor = req?.usuario?.id ?? null;
  const hechoPorNombre = req?.usuario?.nombre || null;
  const info = await db.run(
    'INSERT INTO marcas_directiva (usuario_id, nombre, accion, hecho_por, hecho_por_nombre) VALUES (?, ?, ?, ?, ?)',
    [usuario_id, nombre, marcado ? 'marcado' : 'quitado', hechoPor, hechoPorNombre],
  );
  const quien = hechoPorNombre ? ` (lo hizo ${hechoPorNombre})` : '';

  // 1) Presidencia: cuentas de cargo activas, salvo que sea quien hizo el cambio.
  const presidencia = await db.all(
    "SELECT id FROM usuarios WHERE cargo_directiva = 'presidencia' AND activo = 1 AND id <> ?",
    [hechoPor || 0],
  );
  for (const p of presidencia) {
    await avisar(p.id, {
      tipo: 'general',
      clave: `marca-directiva:${info.lastID}`,
      titulo: marcado ? '👔 Nuevo miembro de la Directiva en el portal' : '👔 Quitaron a un miembro de la Directiva',
      mensaje: marcado
        ? `${nombre} quedó marcado como miembro de la Directiva${quien}: ahora ve lo que revisa la Directiva. Si no es miembro, avisa a la oficina (${TELEFONO_OFICINA}) para quitarle la marca.`
        : `${nombre} ya no está marcado como miembro de la Directiva${quien}. Si eso es un error, avisa a la oficina (${TELEFONO_OFICINA}).`,
      enlace: '/',
    });
  }

  // 2) La persona marcada (si no fue ella misma quien lo hizo).
  if (Number(usuario_id) !== Number(hechoPor)) {
    await avisar(usuario_id, {
      tipo: 'general',
      clave: `marca-directiva:${info.lastID}:persona`,
      titulo: marcado ? '👔 Ya ves lo de la Directiva' : '👔 Ya no ves lo de la Directiva',
      mensaje: marcado
        ? `La oficina te marcó como miembro de la Directiva: en tu portal ves también lo que la Directiva revisa. Si no eres miembro, avisa a la oficina (${TELEFONO_OFICINA}).`
        : `La oficina te quitó la marca de miembro de la Directiva. Si eso es un error, avisa a la oficina (${TELEFONO_OFICINA}).`,
      enlace: '/',
    });
  }
}
