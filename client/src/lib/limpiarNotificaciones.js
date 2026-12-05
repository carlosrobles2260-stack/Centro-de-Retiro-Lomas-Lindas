// Al abrir la app (o volver a ella) se quitan de la barra del celular las
// notificaciones de Lomas Lindas. En los Samsung el número del ícono cuenta
// esas notificaciones, y si se abría la app desde el ícono quedaban ahí
// aunque ya se hubieran leído. No se pierde nada: cada notificación también
// se guarda en la campanita 🔔 (tabla «avisos»), sin leer hasta que se abra.
async function limpiar() {
  try {
    if (!('serviceWorker' in navigator)) return;
    const registro = await navigator.serviceWorker.getRegistration();
    if (registro?.getNotifications) {
      const notificaciones = await registro.getNotifications();
      notificaciones.forEach((n) => n.close());
    }
    // Donde el sistema lo permite, también se borra el número del ícono.
    if (navigator.clearAppBadge) await navigator.clearAppBadge();
  } catch { /* sin permiso o sin soporte: no pasa nada */ }
}

export function activarLimpiezaNotificaciones() {
  limpiar();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') limpiar();
  });
}
