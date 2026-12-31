// ============================================================================
//  Puente del portón — Centro de Retiro Lomas Lindas
// ----------------------------------------------------------------------------
//  Corre en la CASETA (Raspberry Pi, mini-PC o teléfono viejo con Termux), en la
//  misma red Wi-Fi que el relé Sonoff/Tasmota. Cada pocos segundos le pregunta al
//  servidor "¿hay que abrir el brazo?"; cuando hay una orden válida, le da el pulso
//  al relé por la red LOCAL y confirma. Así el servidor (en la nube) nunca necesita
//  alcanzar el relé directamente: no hay que abrir puertos ni depender de terceros.
//
//  Requisito: Node.js 18 o superior (trae fetch incorporado).
//  SIN dependencias: no hace falta "npm install". Solo este archivo + .env.
//  Configuración: ver archivo .env (copiar desde .env.example).
//  Ejecutar:   node abridor.js
// ============================================================================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Carga simple del archivo .env que esté junto a este script (sin librerías).
(function cargarEnv() {
  try {
    const ruta = path.join(path.dirname(fileURLToPath(import.meta.url)), '.env');
    if (!fs.existsSync(ruta)) return;
    for (const linea of fs.readFileSync(ruta, 'utf8').split('\n')) {
      const s = linea.trim();
      if (!s || s.startsWith('#')) continue;
      const i = s.indexOf('=');
      if (i === -1) continue;
      const k = s.slice(0, i).trim();
      let v = s.slice(i + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!(k in process.env)) process.env[k] = v;
    }
  } catch { /* si falla, se usan las variables del sistema */ }
})();

const SERVIDOR = (process.env.SERVIDOR || 'https://lomaslindas.duckdns.org').replace(/\/+$/, '');
const TOKEN = process.env.BRAZO_TOKEN || '';
const TASMOTA_USER = process.env.TASMOTA_USER || '';
const TASMOTA_PASS = process.env.TASMOTA_PASS || '';

// Un relé (Sonoff) por brazo. Si solo defines TASMOTA_URL, se usa para todos.
const norm = (u) => (u || '').replace(/\/+$/, '');
const UNICO = norm(process.env.TASMOTA_URL);
const RELES = {
  entrada: norm(process.env.TASMOTA_ENTRADA) || UNICO,
  salida: norm(process.env.TASMOTA_SALIDA) || UNICO,
  propietarios: norm(process.env.TASMOTA_PROPIETARIOS) || UNICO,
};
// A qué relé mandar según el punto; si el punto no está mapeado, usa el único.
const releDe = (punto) => RELES[punto] || UNICO || RELES.entrada;
// Relé/canal del Sonoff. En un Sonoff Basic de un solo relé es "Power1".
const RELE = process.env.TASMOTA_RELE || 'Power1';
const INTERVALO_MS = Math.max(700, Number(process.env.INTERVALO_MS || 1500));
const PULSO_MS = Math.max(300, Number(process.env.PULSO_MS || 1200));
// '1' = el puente hace el pulso (ON, espera, OFF). '0' = confía en el PulseTime
// configurado en el propio Sonoff (recomendado: más confiable si el puente se cae).
const PULSO_LOCAL = String(process.env.PULSO_LOCAL || '0') === '1';

if (!TOKEN) {
  console.error('⛔ Falta BRAZO_TOKEN en el archivo .env. Cópialo del panel: Control de acceso → Puente de la caseta.');
  process.exit(1);
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const hora = () => new Date().toLocaleTimeString('es-DO');

// Lanza un comando a un Sonoff/Tasmota (por su URL base) por HTTP en la red local.
async function tasmota(base, cmnd) {
  if (!base) throw new Error('sin relé configurado para ese brazo');
  const params = new URLSearchParams({ cmnd });
  if (TASMOTA_USER) { params.set('user', TASMOTA_USER); params.set('password', TASMOTA_PASS); }
  const r = await fetch(`${base}/cm?${params.toString()}`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`Tasmota respondió ${r.status}`);
  return r.json().catch(() => ({}));
}

// Da el pulso de apertura al relé del brazo indicado.
async function abrir(punto) {
  const base = releDe(punto);
  if (PULSO_LOCAL) {
    await tasmota(base, `${RELE} ON`);
    await dormir(PULSO_MS);
    await tasmota(base, `${RELE} OFF`);
  } else {
    // Con PulseTime configurado en el Sonoff, un simple ON se apaga solo.
    await tasmota(base, `${RELE} ON`);
  }
}

// Consulta las órdenes pendientes al servidor.
async function pendientes() {
  const r = await fetch(`${SERVIDOR}/api/brazo/pendientes`, {
    headers: { 'x-brazo-token': TOKEN },
    signal: AbortSignal.timeout(8000),
  });
  if (r.status === 401) throw new Error('Token inválido (revisa BRAZO_TOKEN).');
  if (r.status === 503) throw new Error('El servidor aún no tiene el puente configurado.');
  if (!r.ok) throw new Error(`Servidor respondió ${r.status}`);
  const data = await r.json();
  return Array.isArray(data.pendientes) ? data.pendientes : [];
}

// Confirma al servidor que una orden se ejecutó (o falló).
async function confirmar(id, resultado) {
  await fetch(`${SERVIDOR}/api/brazo/confirmar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-brazo-token': TOKEN },
    body: JSON.stringify({ id, resultado }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => {});
}

let erroresSeguidos = 0;

async function ciclo() {
  try {
    const ordenes = await pendientes();
    erroresSeguidos = 0;
    for (const o of ordenes) {
      const punto = o.punto || 'entrada';
      try {
        await abrir(punto);
        await confirmar(o.id, 'ok');
        console.log(`${hora()}  🔓 Brazo "${punto}" abierto (orden #${o.id}, motivo: ${o.motivo || 'acceso'}).`);
      } catch (e) {
        await confirmar(o.id, `error: ${e.message}`.slice(0, 60));
        console.error(`${hora()}  ⚠️  No se pudo abrir el brazo "${punto}" (orden #${o.id}): ${e.message}`);
      }
    }
  } catch (e) {
    erroresSeguidos++;
    // No satura el log: avisa el primer error y luego cada 20 intentos.
    if (erroresSeguidos === 1 || erroresSeguidos % 20 === 0) {
      console.error(`${hora()}  ⚠️  Sin contacto con el servidor: ${e.message}`);
    }
  }
}

console.log('🚧 Puente del portón iniciado.');
console.log(`   Servidor:  ${SERVIDOR}`);
for (const [p, u] of Object.entries(RELES)) console.log(`   Brazo ${p.padEnd(12)} -> ${u || '(sin configurar)'}`);
console.log(`   Pulso: ${PULSO_LOCAL ? `${PULSO_MS}ms por el puente` : 'por PulseTime del Sonoff'} · consulta cada ${INTERVALO_MS} ms. Ctrl+C para detener.\n`);

// Bucle principal.
for (;;) {
  await ciclo();
  await dormir(INTERVALO_MS);
}
