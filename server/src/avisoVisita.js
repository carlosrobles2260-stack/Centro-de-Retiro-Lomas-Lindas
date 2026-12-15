// Aviso de llegada cuando la garita verifica la ENTRADA de una visita
// (6-dic-2026). Va a la campanita del portal y como notificación al celular;
// ya no se envía por correo (decisión de Carlos: el correo de cada visita
// sería demasiado). Los familiares del núcleo no generan aviso (son de la
// casa). Nunca bloquea a la garita: si algo falla, solo se anota en el log.
//
// ¿A quién? (ajuste del 6-dic-2026, caso de una casa donde el dueño no vive):
//   1. Invitación de un INQUILINO u ocupante → solo a ese inquilino.
//   2. Invitación del PROPIETARIO desde su portal → a las cuentas de propietario.
//   3. Visita registrada por la garita u oficina (nadie la invitó por el
//      portal) → a QUIEN VIVE en la casa: los inquilinos/ocupantes activos de
//      esa propiedad; si no hay, a las cuentas de propietario.
//   Así el dueño que no vive ahí (o que alquila) no recibe las visitas de quien
//   sí vive, ni al revés.
import db from './db.js';
import { avisar } from './alertas.js';

const horaRD = () => new Date().toLocaleTimeString('es-DO', {
  timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit', hour12: true,
});

// visitante_id: ficha del visitante; propietario_id: casa que visita (si no
// viene, se toma de la ficha); clave: evita repetir el aviso del mismo ingreso.
// reingreso: { acompanantes, salio_a } cuando el invitado vuelve a entrar el
// mismo día (así el anfitrión se entera si algo no cuadra).
// Invitado de un grupo de la oficina (sin propietario): se avisa a quien creó
// el enlace, para que sepa que la institución ya está llegando.
async function avisarOficina(v, placa, clave) {
  const g = v.grupo_id ? await db.get('SELECT creado_por, anfitrion_texto, titulo FROM invitaciones_grupo WHERE id = ?', [v.grupo_id]) : null;
  if (!g?.creado_por) return 0;
  const ok = await avisar(g.creado_por, {
    tipo: 'visita', clave, enlace: '/visitas',
    titulo: `🚪 Llegó ${v.nombre} · ${g.anfitrion_texto || 'grupo de la oficina'}`,
    mensaje: `${g.titulo ? `«${g.titulo}» · ` : ''}La garita verificó su entrada a las ${horaRD()}${placa ? ` (vehículo ${placa})` : ''}.`,
  });
  return ok ? 1 : 0;
}

export async function avisarLlegadaVisita({ visitante_id, propietario_id = null, placa = null, clave, reingreso = null }) {
  try {
    const v = await db.get('SELECT id, nombre, tipo, propietario_id, inquilino_id, invitado_por, grupo_id FROM visitantes WHERE id = ?', [visitante_id]);
    if (!v || v.tipo === 'familiar') return 0;
    const casa = propietario_id || v.propietario_id;
    if (!casa) return avisarOficina(v, placa, clave);

    const propietarios = () => db.all("SELECT id FROM usuarios WHERE propietario_id = ? AND rol = 'propietario' AND activo = 1", [casa]);
    let destinatarios;
    if (v.inquilino_id) {
      destinatarios = await db.all("SELECT id FROM usuarios WHERE id = ? AND rol = 'inquilino' AND activo = 1", [v.inquilino_id]);
    } else if (v.invitado_por) {
      destinatarios = await propietarios();
    } else {
      const viven = await db.all("SELECT id FROM usuarios WHERE propietario_id = ? AND rol = 'inquilino' AND activo = 1", [casa]);
      destinatarios = viven.length ? viven : await propietarios();
    }

    let titulo = `🚪 Llegó tu visita: ${v.nombre}`;
    // «6:42 p. m.» ya termina en punto: no se agrega otro.
    let entrada = `La garita verificó su entrada a las ${horaRD()}${placa ? ` (vehículo ${placa})` : ''}`;
    if (reingreso) {
      const n = Number(reingreso.acompanantes) || 0;
      titulo = `🔁 Tu visita volvió a entrar: ${v.nombre}`;
      entrada = `Volvió a entrar a las ${horaRD()} ${n ? `con ${n} acompañante${n === 1 ? '' : 's'}` : 'sin acompañantes'}`
        + `${reingreso.salio_a ? ` (había salido a las ${reingreso.salio_a})` : ''}${placa ? `, vehículo ${placa}` : ''}`;
    }
    const mensaje = `${entrada}${entrada.endsWith('.') ? '' : '.'} Si no la esperabas o no cuadra, llama a la garita: 809-350-4505.`;
    let n = 0;
    for (const u of destinatarios) {
      if (await avisar(u.id, { tipo: 'visita', titulo, mensaje, enlace: '/?vista=invitados', clave })) n += 1;
    }
    return n;
  } catch (e) {
    console.error('Aviso de visita no enviado:', e.message || e);
    return 0;
  }
}
