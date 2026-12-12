// Estado de la energía del proyecto (circuito de Edesur) y consulta del
// suministro de cada propiedad. Edesur no ofrece un servicio público para
// leer el estado del circuito: lo actualizan la garita y la oficina a mano,
// y cada residente consulta su NIC con Edesur por teléfono o WhatsApp.
import { Router } from 'express';
import db, { SQL } from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';

const router = Router();
const ESTADOS = ['normal', 'averia', 'mantenimiento', 'gestion'];
const QUIEN_CAMBIA = ['seguridad', 'supervisor', 'jefe_garita', 'administracion'];
const CLAVES = ['energia_circuito', 'energia_estado', 'energia_nota', 'energia_horario', 'energia_actualizado_en', 'energia_actualizado_por'];

async function leerCfg() {
  const filas = await db.all(`SELECT clave, valor FROM configuracion WHERE clave IN (${CLAVES.map(() => '?').join(',')})`, CLAVES);
  const c = {}; for (const f of filas) c[f.clave] = f.valor;
  return c;
}
async function guardar(clave, valor) {
  const existe = await db.get('SELECT clave FROM configuracion WHERE clave = ?', [clave]);
  if (existe) await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [valor ?? '', clave]);
  else await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [clave, valor ?? '']);
}

// GET /api/energia -> estado del circuito (todos los usuarios con sesión),
// el NIC de la propiedad (residentes) y si el usuario puede cambiar el estado.
router.get('/', ah(async (req, res) => {
  const c = await leerCfg();
  const rol = req.usuario?.rol;
  const resp = {
    circuito: c.energia_circuito || 'CSAT101D',
    estado: ESTADOS.includes(c.energia_estado) ? c.energia_estado : 'normal',
    nota: c.energia_nota || '',
    horario: c.energia_horario || '',
    actualizado_en: c.energia_actualizado_en || null,
    actualizado_por: c.energia_actualizado_por || null,  // se reemplaza abajo por el nombre actual
    puede_cambiar: rol === 'admin' || QUIEN_CAMBIA.includes(rol),
    puede_cambiar_circuito: ['admin', 'administracion'].includes(rol),
  };
  // Quién actualizó: el nombre ACTUAL del usuario (con alias), según el último
  // registro del historial; si no hay historial, el texto guardado.
  const ultimo = await db.get(
    `SELECT ${SQL.conAlias('u')} AS nombre FROM energia_historial h JOIN usuarios u ON u.id = h.registrado_por ORDER BY h.id DESC LIMIT 1`
  );
  if (ultimo?.nombre) resp.actualizado_por = ultimo.nombre;
  if ((rol === 'propietario' || rol === 'inquilino') && req.usuario.propietario_id) {
    const p = await db.get('SELECT nic_edesur FROM propietarios WHERE id = ?', [req.usuario.propietario_id]);
    resp.nic = p?.nic_edesur || '';
  }
  if (resp.puede_cambiar) {
    resp.historial = await db.all(
      `SELECT h.estado, h.nota, h.horario, h.fecha, ${SQL.conAlias('u')} AS registrado_por_nombre
         FROM energia_historial h LEFT JOIN usuarios u ON u.id = h.registrado_por
        ORDER BY h.fecha DESC, h.id DESC LIMIT 10`
    );
  }
  res.json(resp);
}));

// PUT /api/energia {estado, nota, horario, circuito?} -> garita y oficina.
router.put('/', requiereRol(...QUIEN_CAMBIA), ah(async (req, res) => {
  const { estado, nota, horario, circuito } = req.body || {};
  if (!ESTADOS.includes(estado)) return res.status(400).json({ error: 'Estado no válido.' });
  const limpiar = (t, n) => String(t || '').trim().slice(0, n);
  await guardar('energia_estado', estado);
  await guardar('energia_nota', limpiar(nota, 300));
  await guardar('energia_horario', estado === 'normal' ? '' : limpiar(horario, 120));
  await guardar('energia_actualizado_en', new Date().toISOString());
  await guardar('energia_actualizado_por', req.usuario?.nombre || '');
  // Solo la oficina cambia el nombre del circuito.
  if (circuito && ['admin', 'administracion'].includes(req.usuario?.rol)) await guardar('energia_circuito', limpiar(circuito, 30).toUpperCase());
  await db.run('INSERT INTO energia_historial (estado, nota, horario, registrado_por) VALUES (?, ?, ?, ?)',
    [estado, limpiar(nota, 300) || null, limpiar(horario, 120) || null, req.usuario?.id ?? null]);
  res.json({ ok: true });
}));

// PUT /api/energia/mi-nic {nic} -> el residente guarda el NIC de su propiedad.
router.put('/mi-nic', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: 'Tu cuenta no está vinculada a una propiedad.' });
  const nic = String(req.body?.nic || '').replace(/\s+/g, '').trim();
  if (nic && !/^[0-9A-Za-z-]{4,20}$/.test(nic)) return res.status(400).json({ error: 'El número de contrato (NIC) debe tener solo números (entre 4 y 20).' });
  await db.run('UPDATE propietarios SET nic_edesur = ? WHERE id = ?', [nic || null, propId]);
  res.json({ ok: true, nic });
}));

export default router;
