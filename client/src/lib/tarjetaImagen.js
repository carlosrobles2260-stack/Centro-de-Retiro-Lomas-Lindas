// Dibuja la tarjeta de acceso como imagen PNG (para copiarla al portapapeles o
// compartirla por WhatsApp). Se dibuja a mano en un <canvas>, sin librerías.

function cargarImagen(src) {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = mal;
    img.src = src;
  });
}

// Parte un texto en líneas que quepan en `ancho`.
function lineas(ctx, texto, ancho) {
  const palabras = String(texto).split(/\s+/);
  const res = [];
  let actual = '';
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (ctx.measureText(prueba).width > ancho && actual) { res.push(actual); actual = p; }
    else actual = prueba;
  }
  if (actual) res.push(actual);
  return res;
}

function rectRedondo(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const FUENTE = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

// datos: { nombre, email, qr (dataURL), pasos: [texto], nota }
// Devuelve un Blob PNG.
export async function tarjetaComoImagen({ nombre, email, qr, pasos, nota }) {
  const W = 600, M = 32, ESC = 2;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');

  // Primero se mide el alto que hace falta.
  ctx.font = `15px ${FUENTE}`;
  const pasosLineas = pasos.map((t, i) => lineas(ctx, `${i + 1}. ${t}`, W - 2 * M));
  ctx.font = `13px ${FUENTE}`;
  const notaLineas = lineas(ctx, nota || '', W - 2 * M);
  const altoPasos = pasosLineas.reduce((s, l) => s + l.length * 21 + 6, 0);
  const H = 96 + 70 + 250 + 20 + altoPasos + 72 + notaLineas.length * 18 + 30;

  c.width = W * ESC;
  c.height = H * ESC;
  ctx.scale(ESC, ESC);

  // Fondo y borde.
  ctx.fillStyle = '#ffffff';
  rectRedondo(ctx, 0, 0, W, H, 18);
  ctx.fill();
  ctx.save();
  rectRedondo(ctx, 0, 0, W, H, 18);
  ctx.clip();

  // Cabecera verde con el emblema.
  ctx.fillStyle = '#2f6e4f';
  ctx.fillRect(0, 0, W, 80);
  try {
    const logo = await cargarImagen('/emblema.png');
    ctx.fillStyle = '#ffffff';
    rectRedondo(ctx, M, 16, 48, 48, 9);
    ctx.fill();
    ctx.drawImage(logo, M + 4, 20, 40, 40);
  } catch { /* sin emblema, sigue */ }
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 22px ${FUENTE}`;
  ctx.fillText('Lomas Lindas', M + 62, 40);
  ctx.font = `14px ${FUENTE}`;
  ctx.fillText('Tu acceso a la plataforma', M + 62, 62);

  // Nombre.
  let y = 96 + 26;
  ctx.fillStyle = '#1f2a24';
  ctx.font = `700 24px ${FUENTE}`;
  ctx.textAlign = 'center';
  ctx.fillText(nombre || '', W / 2, y, W - 2 * M);
  ctx.textAlign = 'left';
  y += 30;

  // QR.
  const qrImg = await cargarImagen(qr);
  ctx.drawImage(qrImg, (W - 240) / 2, y, 240, 240);
  y += 250 + 20;

  // Pasos.
  ctx.fillStyle = '#3d4a43';
  ctx.font = `15px ${FUENTE}`;
  for (const ls of pasosLineas) {
    for (const l of ls) { ctx.fillText(l, M, y); y += 21; }
    y += 6;
  }

  // Usuario.
  y += 4;
  ctx.fillStyle = '#f5f2eb';
  rectRedondo(ctx, M, y, W - 2 * M, 54, 10);
  ctx.fill();
  ctx.fillStyle = '#5d6b63';
  ctx.font = `12px ${FUENTE}`;
  ctx.fillText('TU USUARIO', M + 14, y + 20);
  ctx.fillStyle = '#1f2a24';
  ctx.font = `600 17px ui-monospace, Consolas, "DejaVu Sans Mono", monospace`;
  ctx.fillText(email || '', M + 14, y + 43, W - 2 * M - 28);
  y += 54 + 26;

  // Nota final.
  ctx.fillStyle = '#5d6b63';
  ctx.font = `13px ${FUENTE}`;
  ctx.textAlign = 'center';
  for (const l of notaLineas) { ctx.fillText(l, W / 2, y); y += 18; }
  ctx.restore();

  // Borde verde.
  ctx.strokeStyle = '#2f6e4f';
  ctx.lineWidth = 2;
  rectRedondo(ctx, 1, 1, W - 2, H - 2, 18);
  ctx.stroke();

  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
