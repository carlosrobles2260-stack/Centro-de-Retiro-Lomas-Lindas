// Activación de las notificaciones en este celular (Web Push).
import { api } from './api.js';

export const pushSoportado = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// iPhone/iPad: solo reciben notificaciones si la app está instalada en la pantalla de inicio.
export const esIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const esInstalada = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

function claveABytes(base64) {
  const relleno = '='.repeat((4 - (base64.length % 4)) % 4);
  const b = atob((base64 + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...b].map((c) => c.charCodeAt(0)));
}

async function registro() {
  // El service worker lo registra la PWA; si aún no está, esperamos un máximo de 8 s.
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, rej) => setTimeout(() => rej(new Error('La app aún no terminó de instalarse. Actualiza la página e inténtalo de nuevo.')), 8000)),
  ]);
}

// 'activo' | 'inactivo' | 'bloqueado' | 'no-soportado'
export async function estadoPush() {
  if (!pushSoportado()) return 'no-soportado';
  if (Notification.permission === 'denied') return 'bloqueado';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    return sub && Notification.permission === 'granted' ? 'activo' : 'inactivo';
  } catch { return 'inactivo'; }
}

export async function activarPush() {
  if (!pushSoportado()) throw new Error('Este navegador no permite notificaciones.');
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') throw new Error('No se dio permiso para las notificaciones.');
  const reg = await registro();
  const { clave } = await api.get('/avisos/push/clave');
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: claveABytes(clave) });
    } catch {
      throw new Error('No se pudo registrar este celular. Revisa que Chrome tenga permiso de notificaciones en los ajustes del teléfono e inténtalo de nuevo.');
    }
  }
  await api.post('/avisos/push/suscribir', sub.toJSON());
  return sub;
}

export async function desactivarPush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && (await reg.pushManager.getSubscription());
  if (!sub) return;
  await api.post('/avisos/push/desuscribir', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}
