// «Salir» pide confirmación: en el celular queda junto a la campana 🔔 y un
// toque por error cerraba la sesión.
export function confirmarSalida() {
  return window.confirm('¿Cerrar sesión?\n\nSi solo querías ver los avisos, toca «Cancelar» y luego la campana 🔔.');
}
