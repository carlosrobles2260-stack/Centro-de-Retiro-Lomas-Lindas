// Aviso de la colecta para comprar bancos para la Capilla La Transfiguración.
// La pidió el padre Figuereo, de la Parroquia San Pablo Apóstol, en el grupo de
// avisos de ASOPROLOLI (24-nov-2026). Carlos pidió publicarlo con la cuenta
// para la transferencia (captura del mensaje enviada el 5-dic-2026).
// La cuenta es institucional (RNC), no de una persona.
// Tema «religión»: no lo ven ni se les notifica a los residentes que lo
// desactivaron en Mi perfil. No envía notificaciones (es un seed).
// Una sola vez (marca): no pisa ediciones de la oficina ni reaparece si se borra.
// Uso: docker compose exec -T server node src/seed-aviso-colecta-bancos-capilla.js
import db from './db.js';

const MARCA = 'aviso_colecta_bancos_capilla_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• aviso de la colecta para los bancos de la capilla ya cargado antes. No se hace nada.');
  process.exit(0);
}

const TITULO = 'Colecta para los bancos de la Capilla La Transfiguración';
const MENSAJE = 'El padre Figuereo, de la Parroquia San Pablo Apóstol, pide colaboración para comprar bancos '
  + 'para la Capilla La Transfiguración. Las personas dispuestas a colaborar pueden depositar en la cuenta '
  + 'corriente del Banco de Reservas n.º 9607080838, RNC 430028258.';

if (await db.get('SELECT id FROM avisos_seguridad WHERE titulo = ?', [TITULO])) {
  console.log('• el aviso ya existía:', TITULO);
} else {
  await db.run(
    "INSERT INTO avisos_seguridad (titulo, mensaje, nivel, vigente_hasta, tema) VALUES (?, ?, 'informativo', ?, 'religion')",
    [TITULO, MENSAJE, '2027-01-31']
  );
  console.log('✓ aviso:', TITULO);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
