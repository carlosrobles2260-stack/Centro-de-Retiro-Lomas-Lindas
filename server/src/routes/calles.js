// Calles del residencial (pedido de Carlos, 13-dic-2026). Las calles de Lomas
// Lindas tienen nombres que puso la comunidad y no salen en ningún mapa. El
// borrador de los tramos sale del recorrido GPS de la moto patrulla
// (seed-calles-borrador.js); aquí el supervisor o la oficina:
//  - le ponen nombre a cada tramo (varios tramos con el mismo nombre = una calle);
//  - le cambian el nombre a una calle entera;
//  - borran un tramo que no es calle;
//  - dibujan un tramo que falta.
import { readFileSync } from 'node:fs';
import { Router } from 'express';
import db from '../db.js';
import { distanciaMetros } from '../gps.js';

const router = Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const LARGO_NOMBRE = 60;
export const MAX_PUNTOS = 300;

// «  calle   las  palmas » → «calle las palmas»
const limpiar = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
// Para comparar sin mayúsculas ni tildes.
const clave = (v) => limpiar(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const quien = (req) => req.usuario?.nombre || null;
const ahora = () => new Date().toISOString();

const fila = (t) => ({ id: t.id, nombre: t.nombre || null, largo_m: Number(t.largo_m), origen: t.origen, puntos: JSON.parse(t.puntos) });

// Si ya hay una calle con ese nombre (sin contar mayúsculas ni tildes), se usa
// como está escrita: así «calle 1» y «Calle 1» quedan como la misma calle.
async function nombreFinal(texto) {
  const n = limpiar(texto);
  if (!n) return { nombre: null };
  if (n.length > LARGO_NOMBRE) {
    return { error: `El nombre es muy largo (máximo ${LARGO_NOMBRE} letras). Escríbelo más corto, por ejemplo sin «Calle» delante.` };
  }
  const k = clave(n);
  const usados = await db.all('SELECT DISTINCT nombre FROM calles_tramos WHERE nombre IS NOT NULL');
  const igual = usados.find((u) => clave(u.nombre) === k);
  return { nombre: igual ? igual.nombre : n };
}

function puntosValidos(lista) {
  if (!Array.isArray(lista) || lista.length < 2) return null;
  if (lista.length > MAX_PUNTOS) return null;
  const out = [];
  for (const p of lista) {
    const lat = Number(p?.[0]); const lng = Number(p?.[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    out.push([Math.round(lat * 1e6) / 1e6, Math.round(lng * 1e6) / 1e6]);
  }
  return out;
}

const largoDe = (p) => Math.round(p.slice(1).reduce((s, q, i) => s + distanciaMetros(p[i][0], p[i][1], q[0], q[1]), 0));

// Borrador de los tramos (seed-calles-borrador.json). Se carga una sola vez:
// lo hace el seed del despliegue o, si la pantalla se abre antes de que le
// llegue su turno, la propia pantalla. La marca se escribe primero (su clave
// es única) para que los dos no lo carguen a la vez.
export const MARCA_BORRADOR = 'calles_borrador_gps_2026_11';
export async function cargarBorrador() {
  if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA_BORRADOR])) return { cargados: 0, motivo: 'ya cargado antes' };
  try {
    await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA_BORRADOR, ahora()]);
  } catch {
    return { cargados: 0, motivo: 'otro proceso lo está cargando' };
  }
  const hay = await db.get('SELECT COUNT(*) AS n FROM calles_tramos');
  if (Number(hay?.n) > 0) return { cargados: 0, motivo: 'ya había calles' };
  const tramos = JSON.parse(readFileSync(new URL('../seed-calles-borrador.json', import.meta.url), 'utf8'));
  try {
    for (const t of tramos) {
      await db.run("INSERT INTO calles_tramos (nombre, puntos, largo_m, origen) VALUES (NULL, ?, ?, 'gps')", [JSON.stringify(t.puntos), t.largo_m]);
    }
  } catch (e) {
    // Se deja todo como estaba para que el próximo intento lo vuelva a cargar entero.
    await db.run('DELETE FROM calles_tramos');
    await db.run('DELETE FROM configuracion WHERE clave = ?', [MARCA_BORRADOR]);
    throw e;
  }
  return { cargados: tramos.length };
}

// GET /api/calles — todos los tramos y los nombres ya usados.
router.get('/', ah(async (_req, res) => {
  await cargarBorrador();
  const tramos = (await db.all('SELECT id, nombre, puntos, largo_m, origen FROM calles_tramos ORDER BY id')).map(fila);
  const nombres = [...new Set(tramos.map((t) => t.nombre).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
  res.json({ tramos, nombres });
}));

// PUT /api/calles/renombrar  { de, a } — cambia el nombre de una calle entera.
// (Va antes de /:id para que «renombrar» no se tome como un número.)
router.put('/renombrar', ah(async (req, res) => {
  const de = limpiar(req.body?.de);
  if (!de) return res.status(400).json({ error: 'Falta la calle que quieres cambiar. Toca el ✏️ junto a su nombre en la lista.' });
  const n = limpiar(req.body?.a);
  if (!n) return res.status(400).json({ error: 'Escribe el nombre nuevo de la calle. Si lo que quieres es quitarle el nombre, toca cada tramo y «Quitar nombre».' });
  if (n.length > LARGO_NOMBRE) return res.status(400).json({ error: `El nombre es muy largo (máximo ${LARGO_NOMBRE} letras). Escríbelo más corto.` });
  // Si el nombre nuevo ya existe en otra calle, se juntan las dos con esa escritura.
  const otra = (await db.all('SELECT DISTINCT nombre FROM calles_tramos WHERE nombre IS NOT NULL'))
    .find((u) => clave(u.nombre) === clave(n) && u.nombre !== de);
  const final = otra ? otra.nombre : n;
  const r = await db.run('UPDATE calles_tramos SET nombre = ?, actualizado_por = ?, actualizado_en = ? WHERE nombre = ?', [final, quien(req), ahora(), de]);
  if (!r.changes) return res.status(404).json({ error: `No hay ninguna calle llamada «${de}». Puede que otra persona ya le cambiara el nombre: vuelve a abrir la pantalla.` });
  res.json({ ok: true, nombre: final, tramos: r.changes, juntadas: !!otra });
}));

// PUT /api/calles/:id  { nombre } — nombre del tramo («» o null lo quita).
router.put('/:id', ah(async (req, res) => {
  const t = await db.get('SELECT id FROM calles_tramos WHERE id = ?', [Number(req.params.id)]);
  if (!t) return res.status(404).json({ error: 'Ese tramo ya no existe (puede que alguien lo borrara). Vuelve a abrir la pantalla.' });
  const r = await nombreFinal(req.body?.nombre);
  if (r.error) return res.status(400).json({ error: r.error });
  await db.run('UPDATE calles_tramos SET nombre = ?, actualizado_por = ?, actualizado_en = ? WHERE id = ?', [r.nombre, quien(req), ahora(), t.id]);
  res.json({ ok: true, nombre: r.nombre });
}));

// POST /api/calles  { puntos: [[lat,lng],…], nombre? } — tramo dibujado a mano.
router.post('/', ah(async (req, res) => {
  const p = puntosValidos(req.body?.puntos);
  if (!p) return res.status(400).json({ error: `Para dibujar una calle toca en el mapa al menos 2 puntos a lo largo de ella (máximo ${MAX_PUNTOS}) y después «✓ Terminar».` });
  const largo = largoDe(p);
  if (largo < 5) return res.status(400).json({ error: 'Los puntos están casi en el mismo sitio. Toca el principio y el final de la calle, más separados.' });
  if (largo > 5000) return res.status(400).json({ error: 'Ese tramo mide más de 5 km: algún punto quedó fuera del residencial. Toca «↩️ Deshacer punto» y vuelve a marcarlo.' });
  const r = await nombreFinal(req.body?.nombre);
  if (r.error) return res.status(400).json({ error: r.error });
  const n = await db.run("INSERT INTO calles_tramos (nombre, puntos, largo_m, origen, actualizado_por, actualizado_en) VALUES (?, ?, ?, 'dibujado', ?, ?)",
    [r.nombre, JSON.stringify(p), largo, quien(req), ahora()]);
  res.json({ ok: true, id: n.lastID, largo_m: largo, nombre: r.nombre });
}));

// PUT /api/calles/:id/forma  { puntos } — corregir la forma del tramo a mano
// (arrastrando sus puntos sobre el camino de la foto). El nombre no cambia.
router.put('/:id/forma', ah(async (req, res) => {
  const t = await db.get('SELECT id FROM calles_tramos WHERE id = ?', [Number(req.params.id)]);
  if (!t) return res.status(404).json({ error: 'Ese tramo ya no existe (puede que alguien lo borrara). Vuelve a abrir la pantalla.' });
  const p = puntosValidos(req.body?.puntos);
  if (!p) return res.status(400).json({ error: `El tramo necesita al menos 2 puntos (máximo ${MAX_PUNTOS}). Toca «↩️ Deshacer» o «Cancelar» y vuelve a intentarlo.` });
  const largo = largoDe(p);
  if (largo < 5) return res.status(400).json({ error: 'Los puntos quedaron casi en el mismo sitio. Separa las puntas del tramo, una en cada extremo de la calle.' });
  if (largo > 5000) return res.status(400).json({ error: 'El tramo quedó de más de 5 km: algún punto se fue muy lejos. Toca «↩️ Deshacer» hasta que vuelva a su sitio.' });
  await db.run('UPDATE calles_tramos SET puntos = ?, largo_m = ?, actualizado_por = ?, actualizado_en = ? WHERE id = ?', [JSON.stringify(p), largo, quien(req), ahora(), t.id]);
  res.json({ ok: true, largo_m: largo });
}));

// Punto de la línea más cercano a (lat, lng): en qué segmento cae, el punto
// exacto sobre la línea y a cuántos metros quedó el toque.
export function puntoMasCercano(puntos, lat, lng) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180); const ky = 110540;
  const xy = (q) => [(q[1] - lng) * kx, (q[0] - lat) * ky];
  let mejor = null;
  for (let i = 0; i < puntos.length - 1; i++) {
    const [ax, ay] = xy(puntos[i]); const [bx, by] = xy(puntos[i + 1]);
    const dx = bx - ax; const dy = by - ay; const l2 = dx * dx + dy * dy || 1e-9;
    const u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2));
    const px = ax + u * dx; const py = ay + u * dy;
    const d = Math.hypot(px, py);
    if (!mejor || d < mejor.metros) {
      mejor = { i, metros: d, punto: [Math.round((lat + py / ky) * 1e6) / 1e6, Math.round((lng + px / kx) * 1e6) / 1e6] };
    }
  }
  return mejor;
}

// POST /api/calles/:id/cortar  { lat, lng } — corta el tramo en dos donde se
// tocó (p. ej. si un tramo abarca dos calles). Las dos partes quedan con el
// mismo nombre; después se le puede poner otro a cada una.
router.post('/:id/cortar', ah(async (req, res) => {
  const t = await db.get('SELECT * FROM calles_tramos WHERE id = ?', [Number(req.params.id)]);
  if (!t) return res.status(404).json({ error: 'Ese tramo ya no existe (puede que alguien lo borrara). Vuelve a abrir la pantalla.' });
  const lat = Number(req.body?.lat); const lng = Number(req.body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return res.status(400).json({ error: 'Toca encima de la línea, en el sitio donde quieres cortarla.' });
  const puntos = JSON.parse(t.puntos);
  const c = puntoMasCercano(puntos, lat, lng);
  if (!c || c.metros > 30) return res.status(400).json({ error: 'Tocaste lejos de la línea. Acerca el mapa (➕) y toca justo encima del tramo, donde quieres cortarlo.' });
  const a = [...puntos.slice(0, c.i + 1), c.punto];
  const b = [c.punto, ...puntos.slice(c.i + 1)];
  const la = largoDe(a); const lb = largoDe(b);
  if (la < 5 || lb < 5) return res.status(400).json({ error: 'Ese sitio está casi en la punta del tramo: no queda nada que cortar. Toca más hacia el medio, donde empieza la otra calle.' });
  await db.run('UPDATE calles_tramos SET puntos = ?, largo_m = ?, actualizado_por = ?, actualizado_en = ? WHERE id = ?', [JSON.stringify(a), la, quien(req), ahora(), t.id]);
  const n = await db.run('INSERT INTO calles_tramos (nombre, puntos, largo_m, origen, actualizado_por, actualizado_en) VALUES (?, ?, ?, ?, ?, ?)',
    [t.nombre, JSON.stringify(b), lb, t.origen, quien(req), ahora()]);
  res.json({ ok: true, ids: [t.id, n.lastID], largos: [la, lb] });
}));

// Junta dos líneas por las puntas más cercanas, en el orden correcto (la
// punta final de una con la inicial de la otra). Devuelve también a cuántos
// metros estaban esas puntas.
export function juntarLineas(a, b) {
  const d = (p, q) => distanciaMetros(p[0], p[1], q[0], q[1]);
  const fa = a[a.length - 1]; const ia = a[0]; const fb = b[b.length - 1]; const ib = b[0];
  const opciones = [
    { metros: d(fa, ib), linea: () => [a, b] },
    { metros: d(fa, fb), linea: () => [a, [...b].reverse()] },
    { metros: d(ia, fb), linea: () => [b, a] },
    { metros: d(ia, ib), linea: () => [[...a].reverse(), b] },
  ];
  const mejor = opciones.sort((x, y) => x.metros - y.metros)[0];
  const [p, q] = mejor.linea();
  // Si las puntas casi coinciden, se deja un solo punto en la unión.
  const puntos = mejor.metros < 1 ? [...p, ...q.slice(1)] : [...p, ...q];
  return { puntos, metros: Math.round(mejor.metros) };
}

// POST /api/calles/:id/unir  { con } — une dos tramos de la misma calle en una
// sola línea. Se queda el tramo :id (con su nombre o el del otro) y el otro se borra.
router.post('/:id/unir', ah(async (req, res) => {
  const a = await db.get('SELECT * FROM calles_tramos WHERE id = ?', [Number(req.params.id)]);
  const b = await db.get('SELECT * FROM calles_tramos WHERE id = ?', [Number(req.body?.con)]);
  if (!a || !b) return res.status(404).json({ error: 'Uno de los dos tramos ya no existe (puede que alguien lo borrara). Vuelve a abrir la pantalla.' });
  if (a.id === b.id) return res.status(400).json({ error: 'Tocaste el mismo tramo. Toca OTRA línea: la que sigue a continuación de esta.' });
  if (a.nombre && b.nombre && clave(a.nombre) !== clave(b.nombre)) {
    return res.status(400).json({ error: `Son calles distintas: una es «${a.nombre}» y la otra «${b.nombre}». Si de verdad son la misma calle, ponle primero el mismo nombre a las dos y vuelve a unirlas.` });
  }
  const j = juntarLineas(JSON.parse(a.puntos), JSON.parse(b.puntos));
  if (j.metros > 40) {
    return res.status(400).json({ error: `Esos dos tramos no se tocan: sus puntas están a ${j.metros} m. Toca el tramo que sigue justo a continuación. Si falta un pedazo de calle entre los dos, dibújalo con «✏️ Dibujar una calle que no tiene línea».` });
  }
  if (j.puntos.length > MAX_PUNTOS) {
    return res.status(400).json({ error: `Unidos tendrían ${j.puntos.length} bolitas (máximo ${MAX_PUNTOS}). Quita algunas con «✋ Corregir la forma» en uno de los dos tramos y vuelve a unirlos.` });
  }
  const largo = largoDe(j.puntos);
  await db.run('UPDATE calles_tramos SET nombre = ?, puntos = ?, largo_m = ?, actualizado_por = ?, actualizado_en = ? WHERE id = ?',
    [a.nombre || b.nombre, JSON.stringify(j.puntos), largo, quien(req), ahora(), a.id]);
  await db.run('DELETE FROM calles_tramos WHERE id = ?', [b.id]);
  res.json({ ok: true, id: a.id, largo_m: largo, nombre: a.nombre || b.nombre, separacion_m: j.metros });
}));

// DELETE /api/calles/:id — borra un tramo que no es calle (p. ej. una entrada
// de casa o un parqueo que salió en el GPS).
router.delete('/:id', ah(async (req, res) => {
  const r = await db.run('DELETE FROM calles_tramos WHERE id = ?', [Number(req.params.id)]);
  if (!r.changes) return res.status(404).json({ error: 'Ese tramo ya no existe (puede que alguien lo borrara). Vuelve a abrir la pantalla.' });
  res.json({ ok: true });
}));

export default router;
