// Agrega el correo y el WhatsApp (flota de la garita) de la asociación:
//  1) al contacto "Oficina administrativa · Garita / Seguridad (24h)" del portal.
//  2) a la configuración de "Notificar pago" (pago_correo / pago_whatsapp), para
//     que el propietario tenga los botones de WhatsApp y correo en su cuota.
//
// Una sola vez (marca en configuracion) para no pisar ediciones posteriores.
// Uso: docker compose exec -T server node src/seed-contactos-oficina.js
import db from './db.js';

const MARCA = 'contactos_oficina_2026_11';
const TITULO = 'Oficina administrativa · Garita / Seguridad (24h)';

const CORREO = 'asoprololi@hotmail.com';
const WHATSAPP_HUMANO = '809-350-4505';          // flota de la garita (línea móvil)
const WHATSAPP_WA = '1 809-350-4505';            // con código de país para wa.me

const DESCRIPCION = `Tel. 24h: 809-559-8337 · WhatsApp: ${WHATSAPP_HUMANO} · Correo: ${CORREO}`;
const CONTENIDO = 'Portón y oficina, las 24 horas. Para accesos, visitas, incidentes, pagos y trámites de la asociación.';

async function setConfig(clave, valor) {
  const existe = await db.get('SELECT clave FROM configuracion WHERE clave = ?', [clave]);
  if (existe) await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [valor, clave]);
  else await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [clave, valor]);
}

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• correo/WhatsApp de la oficina ya cargados antes. No se hace nada.'); process.exit(0); }

// 1) Contacto del portal (actualiza si existe; si no, lo crea publicado).
const existe = await db.get("SELECT id FROM documentos WHERE categoria = 'contactos' AND titulo = ?", [TITULO]);
if (existe) {
  await db.run('UPDATE documentos SET descripcion = ?, contenido = ?, publicado = 1, orden = 1 WHERE id = ?', [DESCRIPCION, CONTENIDO, existe.id]);
  console.log('↻ contacto de oficina actualizado con correo y WhatsApp.');
} else {
  await db.run(
    "INSERT INTO documentos (titulo, categoria, descripcion, contenido, publicado, orden) VALUES (?, 'contactos', ?, ?, 1, 1)",
    [TITULO, DESCRIPCION, CONTENIDO]
  );
  console.log('✓ contacto de oficina creado con correo y WhatsApp.');
}

// 2) Botones de "Notificar pago" en la cuota del propietario.
await setConfig('pago_correo', CORREO);
await setConfig('pago_whatsapp', WHATSAPP_WA);
console.log('✓ configurados pago_correo y pago_whatsapp.');

await setConfig(MARCA, new Date().toISOString());
console.log('Listo.');
process.exit(0);
