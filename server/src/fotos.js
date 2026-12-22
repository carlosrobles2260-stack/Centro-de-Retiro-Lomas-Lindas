import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Carpeta donde se guardan las imágenes subidas.
export const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

const TIPOS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * Guarda una imagen enviada como data URL (base64) en /uploads/<subcarpeta>.
 * Devuelve la ruta pública (ej. /uploads/incidentes/inc-xxxx.jpg) o null.
 */
export function guardarImagenBase64(dataUrl, subcarpeta = 'incidentes') {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const m = dataUrl.match(/^data:(image\/[a-zA-Z]+);base64,(.+)$/);
  if (!m) return null;
  const ext = TIPOS[m[1]] || 'jpg';
  const datos = Buffer.from(m[2], 'base64');
  if (datos.length > 6 * 1024 * 1024) return null; // límite 6 MB

  const dir = path.join(UPLOADS_DIR, subcarpeta);
  fs.mkdirSync(dir, { recursive: true });
  const nombre = `inc-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, nombre), datos);
  return `/uploads/${subcarpeta}/${nombre}`;
}

// Tipos permitidos para documentos (normas y reglamentos): PDF e imágenes.
const TIPOS_DOC = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * Guarda un documento (PDF o imagen) enviado como data URL (base64) en
 * /uploads/<subcarpeta>. Devuelve la ruta pública o null si no es válido.
 */
export function guardarArchivoBase64(dataUrl, subcarpeta = 'documentos') {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const m = dataUrl.match(/^data:([a-zA-Z0-9/+.-]+);base64,(.+)$/);
  if (!m) return null;
  const ext = TIPOS_DOC[m[1]];
  if (!ext) return null;
  const datos = Buffer.from(m[2], 'base64');
  if (datos.length > 15 * 1024 * 1024) return null; // límite 15 MB

  const dir = path.join(UPLOADS_DIR, subcarpeta);
  fs.mkdirSync(dir, { recursive: true });
  const nombre = `doc-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, nombre), datos);
  return `/uploads/${subcarpeta}/${nombre}`;
}

// Videos de evidencia (cuerpo crudo). Devuelve la ruta pública o lanza un error con mensaje en español.
export const TIPOS_VIDEO = { 'video/webm': 'webm', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/3gpp': '3gp', 'video/x-matroska': 'mkv' };
export function guardarVideo(buffer, contentType, prefijo = 'inc') {
  const tipo = String(contentType || '').split(';')[0].trim().toLowerCase();
  const ext = TIPOS_VIDEO[tipo];
  if (!ext) throw new Error('Formato de video no válido.');
  if (!Buffer.isBuffer(buffer) || buffer.length < 1000) throw new Error('El video llegó vacío. Inténtalo de nuevo.');
  const dir = path.join(UPLOADS_DIR, 'incidentes', 'videos');
  fs.mkdirSync(dir, { recursive: true });
  const nombre = `${prefijo}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, nombre), buffer);
  return `/uploads/incidentes/videos/${nombre}`;
}

// Ubicación GPS enviada por el celular: { lat, lng, precision } dentro de rangos válidos, o null.
export function leerGps(g) {
  const lat = Number(g?.lat); const lng = Number(g?.lng); const p = Number(g?.precision);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, precision: Number.isFinite(p) && p >= 0 ? Math.round(p) : null };
}
