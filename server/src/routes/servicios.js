// Recordatorios de pago de servicios (luz, agua, internet, teléfono…).
//  - Residentes: los de su casa (cada usuario ve y edita solo los suyos).
//  - Oficina: los de la asociación (ámbito «asociacion»).
import { Router } from 'express';
import db from '../db.js';
import { ah } from '../async.js';

const router = Router();
const SERVICIOS = ['luz', 'agua', 'internet', 'telefono', 'cable', 'otro'];
const esOficina = (req) => ['admin', 'administracion'].includes(req.usuario?.rol);
const esResidente = (req) => ['propietario', 'inquilino'].includes(req.usuario?.rol);

// ¿De quién son los servicios que maneja este usuario?
function filtro(req) {
  if (esResidente(req)) return { sql: "ambito = 'propietario' AND usuario_id = ?", params: [req.usuario.id] };
  if (esOficina(req)) return { sql: "ambito = 'asociacion'", params: [] };
  return null;
}
// Empresa según el servicio (pedido de Carlos, 7-dic-2026):
//   - Luz: siempre Edesur.
//   - Agua: siempre la CAASD, con su tipo de contrato: «CAASD · Acueducto» o «CAASD · Pozo».
//   - El resto (internet: Claro, Altice, Viva, EMASH u otra): lo que se escogió.
function empresaDe(b) {
  const texto = String(b?.empresa || '').trim().slice(0, 80);
  if (b?.servicio === 'luz') return 'Edesur';
  if (b?.servicio === 'agua') {
    const t = texto.toLowerCase();
    if (t.includes('pozo')) return 'CAASD · Pozo';
    if (t.includes('acueducto')) return 'CAASD · Acueducto';
    return undefined; // falta el tipo de contrato
  }
  return texto || null;
}

function datos(b) {
  const dia = Number(b?.dia_pago);
  const d = {
    servicio: SERVICIOS.includes(b?.servicio) ? b.servicio : 'otro',
    empresa: empresaDe(b),
    contrato: String(b?.contrato || '').trim().slice(0, 40) || null,
    dia_pago: dia,
    monto: b?.monto === '' || b?.monto == null ? null : Number(b.monto),
    activo: b?.activo === 0 || b?.activo === false ? 0 : 1,
  };
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) return { error: 'El día de pago debe estar entre 1 y 31.' };
  if (d.empresa === undefined) return { error: 'Escoge el tipo de contrato del agua: Acueducto o Pozo. Lo dice tu factura de la CAASD; si no lo sabes, pregúntalo en la oficina.' };
  if (d.monto != null && !(d.monto >= 0)) return { error: 'El monto no es válido.' };
  return { d };
}

router.use((req, res, next) => (filtro(req) ? next() : res.status(403).json({ error: 'No tienes permiso para esta acción' })));

router.get('/', ah(async (req, res) => {
  const f = filtro(req);
  res.json(await db.all(`SELECT * FROM servicios_recordatorio WHERE ${f.sql} ORDER BY dia_pago, servicio`, f.params));
}));

router.post('/', ah(async (req, res) => {
  const { d, error } = datos(req.body);
  if (error) return res.status(400).json({ error });
  const ambito = esResidente(req) ? 'propietario' : 'asociacion';
  const info = await db.run(
    'INSERT INTO servicios_recordatorio (ambito, usuario_id, servicio, empresa, contrato, dia_pago, monto, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [ambito, ambito === 'propietario' ? req.usuario.id : null, d.servicio, d.empresa, d.contrato, d.dia_pago, d.monto, d.activo]
  );
  res.status(201).json(await db.get('SELECT * FROM servicios_recordatorio WHERE id = ?', [info.lastID]));
}));

// Solo sobre los servicios propios (o los de la asociación, para la oficina).
async function propio(req, res) {
  const f = filtro(req);
  const s = await db.get(`SELECT * FROM servicios_recordatorio WHERE id = ? AND ${f.sql}`, [req.params.id, ...f.params]);
  if (!s) res.status(404).json({ error: 'Servicio no encontrado.' });
  return s;
}

router.put('/:id', ah(async (req, res) => {
  if (!(await propio(req, res))) return;
  const { d, error } = datos(req.body);
  if (error) return res.status(400).json({ error });
  await db.run('UPDATE servicios_recordatorio SET servicio = ?, empresa = ?, contrato = ?, dia_pago = ?, monto = ?, activo = ? WHERE id = ?',
    [d.servicio, d.empresa, d.contrato, d.dia_pago, d.monto, d.activo, req.params.id]);
  res.json(await db.get('SELECT * FROM servicios_recordatorio WHERE id = ?', [req.params.id]));
}));

// Marca (o desmarca) el mes actual como pagado: ya no llegan avisos este mes.
router.post('/:id/pagado', ah(async (req, res) => {
  if (!(await propio(req, res))) return;
  const mes = new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 7);
  await db.run('UPDATE servicios_recordatorio SET ultimo_pagado = ? WHERE id = ?', [req.body?.deshacer ? null : mes, req.params.id]);
  res.json({ ok: true, ultimo_pagado: req.body?.deshacer ? null : mes });
}));

router.delete('/:id', ah(async (req, res) => {
  if (!(await propio(req, res))) return;
  await db.run('DELETE FROM servicios_recordatorio WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
}));

export default router;
