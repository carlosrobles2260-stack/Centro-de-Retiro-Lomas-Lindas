// Relación de una cuenta de PROPIETARIO con el titular de la propiedad
// (6-dic-2026). Una propiedad puede tener varias cuentas (el dueño, su
// cónyuge, un hijo, un apoderado…) y todas ven lo mismo: cuotas, pagos,
// invitados y núcleo familiar. Por eso, al dar acceso a alguien que no es el
// dueño:
//   1. la oficina debe indicar su relación con el titular (obligatorio);
//   2. si es familiar, queda también en el núcleo familiar (la garita lo ve);
//   3. se avisa al titular (correo) y a las otras cuentas de esa propiedad
//      (campanita + celular), para que
//      reconozcan quién ve su cuenta (los seeds nunca avisan);
//   4. la ficha del propietario lista las cuentas con acceso (ver
//      routes/propietarios.js → GET /:id/cuentas).
import db, { generarCodigo, SQL } from './db.js';
import { enviarEmail } from './notificaciones.js';
import { avisar } from './alertas.js';

export const RELACIONES = [
  { valor: 'titular', etiqueta: 'Titular (dueño de la propiedad)' },
  // Otro dueño de la misma propiedad (9-dic-2026: Orlando Núñez en la de Milagros Domínguez).
  { valor: 'copropietario', etiqueta: 'Copropietario(a) (también es dueño)' },
  { valor: 'conyuge', etiqueta: 'Cónyuge', parentesco: 'conyuge' },
  { valor: 'hijo', etiqueta: 'Hijo', parentesco: 'hijo' },
  { valor: 'hija', etiqueta: 'Hija', parentesco: 'hija' },
  { valor: 'padre', etiqueta: 'Padre', parentesco: 'padre' },
  { valor: 'madre', etiqueta: 'Madre', parentesco: 'madre' },
  { valor: 'otro_familiar', etiqueta: 'Otro familiar', parentesco: 'otro' },
  { valor: 'apoderado', etiqueta: 'Apoderado(a) / representante' },
  { valor: 'administrador', etiqueta: 'Administrador(a) de la propiedad' },
];

export const esRelacionValida = (v) => RELACIONES.some((r) => r.valor === v);
export const etiquetaRelacion = (v) => RELACIONES.find((r) => r.valor === v)?.etiqueta || 'Sin indicar';
// Sin la aclaración entre paréntesis («Titular», «Apoderado(a) / representante»).
export const etiquetaCorta = (v) => etiquetaRelacion(v).replace(/ \((dueño de la propiedad|también es dueño)\)$/, '');

// Mensaje para cuando falta la relación (Regla 3: dice qué hacer).
export const FALTA_RELACION = 'Escoge la «Relación con el titular»: Titular si es el dueño de la propiedad; '
  + 'Copropietario(a) si es otro dueño de la misma propiedad; '
  + 'si no, su relación con el dueño (cónyuge, hijo, apoderado…). '
  + 'Si no tiene ninguna relación ni autorización del dueño, no le crees cuenta de propietario: '
  + 'el dueño puede invitarlo desde su portal.';

const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Si ya existe otra cuenta TITULAR activa en esa ficha, devuelve un error claro.
export async function errorTitularRepetido({ propietario_id, excluirId = null }) {
  const otro = await db.get(
    `SELECT nombre, email FROM usuarios
      WHERE propietario_id = ? AND rol = 'propietario' AND relacion_titular = 'titular' AND activo = 1
        AND id <> ?
      LIMIT 1`,
    [propietario_id, excluirId || 0],
  );
  if (!otro) return null;
  return `Esa propiedad ya tiene la cuenta del titular (${otro.nombre}). `
    + 'Si esta persona también es dueña, escoge «Copropietario(a)»; si no, su relación con el dueño (cónyuge, hijo, apoderado…). '
    + 'Si es el mismo dueño con otro correo, no crees otra cuenta: edita la que ya tiene y cámbiale el correo.';
}

// Si la relación es familiar, registra a la persona en el núcleo familiar de
// la propiedad (con su credencial para la garita), salvo que ya esté.
export async function agregarAlNucleo({ propietario_id, nombre, relacion }) {
  const rel = RELACIONES.find((r) => r.valor === relacion);
  if (!rel?.parentesco || !propietario_id || !String(nombre || '').trim()) return false;
  const familia = await db.all(
    "SELECT id, nombre, parentesco FROM visitantes WHERE propietario_id = ? AND tipo = 'familiar' AND inquilino_id IS NULL",
    [propietario_id],
  );
  const ya = familia.find((f) => normalizar(f.nombre) === normalizar(nombre));
  if (ya) {
    // Ya estaba: solo se corrige el parentesco si la oficina lo cambió.
    if (ya.parentesco !== rel.parentesco) await db.run('UPDATE visitantes SET parentesco = ? WHERE id = ?', [rel.parentesco, ya.id]);
    return false;
  }
  await db.run(
    `INSERT INTO visitantes (nombre, tipo, propietario_id, parentesco, codigo, inquilino_id)
     VALUES (?, 'familiar', ?, ?, ?, NULL)`,
    [String(nombre).trim(), propietario_id, rel.parentesco, generarCodigo()],
  );
  return true;
}

// Aviso al titular (correo de su ficha) y a las demás cuentas de la propiedad
// (notificación en el celular) cuando alguien recibe acceso a ella. Queda
// registrado en «Notificaciones». Devuelve un resumen para la oficina.
export async function avisarAlTitular({ usuario_id, nombre, email, relacion, propietario_id }) {
  const prop = await db.get('SELECT id, nombre, carnet, email FROM propietarios WHERE id = ?', [propietario_id]);
  if (!prop) return { correo: 'sin_ficha', cuentas: 0 };
  const inquilino = relacion === 'inquilino';
  const quien = `${nombre} (${inquilino ? 'inquilino u ocupante' : etiquetaCorta(relacion).toLowerCase()})`;
  const carnet = prop.carnet ? ` (carnet ${prop.carnet})` : '';
  const asunto = inquilino
    ? 'Nuevo inquilino u ocupante registrado en tu propiedad · Lomas Lindas'
    : 'Nueva cuenta con acceso a tu propiedad · Lomas Lindas';
  // Lo que ve cada uno: el inquilino NO ve las cuotas ni los datos del dueño.
  const alcance = inquilino
    ? 'Como inquilino u ocupante tiene su propia credencial para la garita, sus invitados y su núcleo familiar. '
      + 'NO ve tus cuotas, tus pagos ni tus datos personales, y tú no ves sus invitados.\n\n'
    : 'Con ella puede ver las cuotas, los pagos, los invitados y el núcleo familiar, igual que tú.\n\n';
  const mensaje = `Hola ${prop.nombre}:\n\n`
    + `La oficina registró en el portal de Lomas Lindas a ${quien} en tu propiedad${carnet}. `
    + alcance
    + 'Si estás de acuerdo, no tienes que hacer nada. Si NO lo reconoces o no estás de acuerdo, avisa a la oficina al 809-350-4505 '
    + 'y revisamos el acceso de inmediato.';

  // 1) Correo a la ficha del titular (si no es el mismo correo de la cuenta nueva).
  let correo = 'sin_correo';
  const destino = String(prop.email || '').trim();
  if (destino && destino.toLowerCase() !== String(email || '').trim().toLowerCase()) {
    const info = await db.run(
      `INSERT INTO notificaciones (propietario_id, canal, destino, nombre_destino, asunto, mensaje, estado)
       VALUES (?, 'email', ?, ?, ?, ?, 'pendiente')`,
      [prop.id, destino, prop.nombre, asunto, mensaje],
    );
    const r = await enviarEmail({ to: destino, subject: asunto, text: mensaje });
    correo = r.estado;
    await db.run(`UPDATE notificaciones SET estado = ?, detalle = ?, enviado_en = ${SQL.AHORA} WHERE id = ?`, [r.estado, r.detalle || null, info.lastID]);
  }

  // 2) Aviso en la app (campanita + celular) a las otras cuentas activas de la propiedad.
  const otras = await db.all(
    "SELECT id FROM usuarios WHERE propietario_id = ? AND rol = 'propietario' AND activo = 1 AND id <> ?",
    [prop.id, usuario_id],
  );
  let cuentas = 0;
  for (const o of otras) {
    const ok = await avisar(o.id, {
      tipo: 'general',
      clave: `acceso-nuevo:${usuario_id}:${prop.id}`,
      titulo: inquilino ? 'Nuevo inquilino u ocupante en tu propiedad' : 'Nueva cuenta con acceso a tu propiedad',
      mensaje: inquilino
        ? `${quien} quedó registrado en tu propiedad. No ve tus cuotas ni tus datos. Si no estás de acuerdo, llama a la oficina: 809-350-4505.`
        : `${quien} ya puede entrar a tu portal. Si no la reconoces, llama a la oficina: 809-350-4505.`,
      enlace: '/',
    });
    if (ok) cuentas += 1;
  }
  return { correo, cuentas };
}

// Todo lo que pasa cuando una cuenta de propietario recibe acceso a una
// propiedad (al crearla o al cambiarla de propiedad): núcleo familiar + aviso.
export async function alDarAcceso({ usuario_id, nombre, email, relacion, propietario_id }) {
  const nucleo = await agregarAlNucleo({ propietario_id, nombre, relacion });
  const aviso = relacion === 'titular'
    ? null
    : await avisarAlTitular({ usuario_id, nombre, email, relacion, propietario_id });
  return { agregado_al_nucleo: nucleo, aviso_titular: aviso };
}
