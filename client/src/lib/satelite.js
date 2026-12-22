// Foto satelital (Esri) con el ajuste guardado en «🛣️ Calles → Ajustar la foto
// satelital» (pedido de Carlos, 14-dic-2026). En esta zona la foto está corrida
// unos metros respecto al GPS: se corre la foto, no los datos, y así las calles,
// las casas, las motos y el perímetro caen sobre los caminos y techos.
import L from 'leaflet';
import { api } from './api.js';

const TESELAS = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const CERO = { este_m: 0, norte_m: 0 };
let pedido = null;

// Pide el ajuste una vez por sesión (todos los mapas lo comparten).
export function leerAjuste(forzar = false) {
  if (!pedido || forzar) pedido = api.get('/mapa-ajuste').catch(() => CERO);
  return pedido;
}
export function olvidarAjuste() { pedido = null; }

// Agrega la foto al mapa y la corre según el ajuste. Devuelve fijar(este, norte)
// para mover la foto en vivo mientras se ajusta.
export function capaSatelite(mapa, opciones = {}) {
  const capa = L.tileLayer(TESELAS, { attribution: 'Imágenes © Esri', maxZoom: 19, ...opciones }).addTo(mapa);
  let este = 0; let norte = 0;
  const aplicar = (zoom) => {
    const caja = capa.getContainer(); if (!caja) return;
    if (!este && !norte) { caja.style.transform = ''; return; }
    const z = zoom ?? mapa.getZoom();
    const c = mapa.getCenter();
    const dLat = norte / 111320;
    const dLng = este / (111320 * Math.cos((c.lat * Math.PI) / 180));
    const p0 = mapa.project(c, z); const p1 = mapa.project([c.lat + dLat, c.lng + dLng], z);
    caja.style.transform = `translate(${p1.x - p0.x}px, ${p1.y - p0.y}px)`;
  };
  mapa.on('zoomanim', (e) => aplicar(e.zoom));
  mapa.on('zoomend viewreset', () => aplicar());
  const fijar = (e, n) => { este = Number(e) || 0; norte = Number(n) || 0; aplicar(); };
  leerAjuste().then((a) => fijar(a.este_m, a.norte_m));
  return { capa, fijar };
}
