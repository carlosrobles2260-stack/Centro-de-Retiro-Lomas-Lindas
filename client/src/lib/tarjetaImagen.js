// Dibuja la tarjeta de acceso como imagen PNG (para compartirla por WhatsApp,
// copiarla al portapapeles o imprimirla). Mismo diseño que las tarjetas
// impresas de acceso: cabecera verde, nombre, página, usuario, QR y pasos.
// Se dibuja a mano en un <canvas>, sin librerías.

function cargarImagen(src) {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = mal;
    img.src = src;
  });
}

// Parte un texto en líneas que quepan en `ancho` (con la fuente ya puesta).
function lineas(ctx, texto, ancho) {
  const res = [];
  let actual = '';
  for (const p of String(texto).split(/\s+/)) {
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

const F = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const MONO = 'ui-monospace, Consolas, "DejaVu Sans Mono", monospace';
const VERDE = '#2f6e4f', TEXTO = '#1f2a24', SUAVE = '#5d6b63', CAJA = '#f5f2eb';

// datos: { nombre, subtitulo, cabecera, pagina, email, qr (dataURL),
//          qrTitulo, qrTexto, pasos: [texto], pie,
//          instalar: { titulo, bloques: [[rotulo, texto]] } (opcional) }
// Devuelve un Blob PNG.
export async function tarjetaComoImagen(d) {
  const W = 600, M = 28, ESC = 2;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const qrImg = await cargarImagen(d.qr);
  let logo = null;
  try { logo = await cargarImagen('/emblema.png'); } catch { /* sin emblema */ }

  // Se recorre dos veces: la primera solo mide el alto, la segunda dibuja.
  function pintar(dibujar) {
    const t = (txt, x, y, fuente, color, alin = 'left', max) => {
      ctx.font = fuente;
      if (!dibujar) return;
      ctx.fillStyle = color; ctx.textAlign = alin;
      max ? ctx.fillText(txt, x, y, max) : ctx.fillText(txt, x, y);
      ctx.textAlign = 'left';
    };

    // Cabecera.
    if (dibujar) {
      ctx.fillStyle = VERDE; ctx.fillRect(0, 0, W, 78);
      if (logo) {
        ctx.fillStyle = '#fff'; rectRedondo(ctx, M, 15, 48, 48, 9); ctx.fill();
        ctx.drawImage(logo, M + 4, 19, 40, 40);
      }
    }
    t('Lomas Lindas', M + 62, 39, `700 23px ${F}`, '#fff');
    t(d.cabecera || 'Acceso a la plataforma', M + 62, 61, `15px ${F}`, '#fff');

    // Nombre y subtítulo.
    let y = 78 + 36;
    t(d.nombre || '', M, y, `700 24px ${F}`, TEXTO, 'left', W - 2 * M);
    if (d.subtitulo) { y += 24; t(d.subtitulo, M, y, `15px ${F}`, SUAVE); }
    y += 16;

    // Cajas de datos (página y usuario).
    for (const [rotulo, valor, mono] of [['PÁGINA', d.pagina, false], ['USUARIO', d.email, true]]) {
      if (dibujar) { ctx.fillStyle = CAJA; rectRedondo(ctx, M, y, W - 2 * M, 54, 9); ctx.fill(); }
      t(rotulo, M + 14, y + 20, `12px ${F}`, SUAVE);
      t(valor || '', M + 14, y + 42, mono ? `600 17px ${MONO}` : `700 17px ${F}`, TEXTO, 'left', W - 2 * M - 28);
      y += 54 + 10;
    }

    // QR con su explicación al lado.
    y += 6;
    const Q = 170;
    if (dibujar) ctx.drawImage(qrImg, M, y, Q, Q);
    const xT = M + Q + 18, anchoT = W - xT - M;
    ctx.font = `700 15px ${F}`;
    const l1 = lineas(ctx, d.qrTitulo || '', anchoT);
    ctx.font = `15px ${F}`;
    const l2 = lineas(ctx, d.qrTexto || '', anchoT);
    const altoT = (l1.length + l2.length) * 21;
    let yT = y + Math.max(18, (Q - altoT) / 2 + 15);
    for (const l of l1) { t(l, xT, yT, `700 15px ${F}`, TEXTO); yT += 21; }
    for (const l of l2) { t(l, xT, yT, `15px ${F}`, TEXTO); yT += 21; }
    y += Q + 22;

    // Pasos numerados.
    for (const [i, paso] of (d.pasos || []).entries()) {
      ctx.font = `15px ${F}`;
      const ls = lineas(ctx, paso, W - 2 * M - 22);
      t(`${i + 1}.`, M, y, `15px ${F}`, TEXTO);
      for (const l of ls) { t(l, M + 22, y, `15px ${F}`, TEXTO); y += 21; }
      y += 3;
    }

    // Recuadro opcional: cómo poner el icono de la app en el celular.
    if (d.instalar) {
      y += 8;
      const ancho = W - 2 * M - 28;
      ctx.font = `14px ${F}`;
      const bloques = d.instalar.bloques.map(([rot, txt]) => [rot, lineas(ctx, txt, ancho)]);
      const alto = 16 + 22 + bloques.reduce((a, [, ls]) => a + 20 + ls.length * 19 + 6, 0) + 6;
      if (dibujar) { ctx.fillStyle = '#eef5f0'; rectRedondo(ctx, M, y, W - 2 * M, alto, 10); ctx.fill(); }
      let yi = y + 16 + 14;
      t(d.instalar.titulo, M + 14, yi, `700 15px ${F}`, VERDE);
      yi += 8;
      for (const [rot, ls] of bloques) {
        yi += 20; t(rot, M + 14, yi, `700 14px ${F}`, TEXTO);
        for (const l of ls) { yi += 19; t(l, M + 14, yi, `14px ${F}`, TEXTO); }
        yi += 6;
      }
      y += alto + 4;
    }

    // Pie.
    y += 6;
    if (dibujar) { ctx.fillStyle = '#e3e8e4'; ctx.fillRect(M, y, W - 2 * M, 1); }
    y += 20;
    ctx.font = `12.5px ${F}`;
    for (const l of lineas(ctx, d.pie || '', W - 2 * M)) { t(l, W / 2, y, `12.5px ${F}`, '#8a978f', 'center'); y += 17; }
    return y + 10;
  }

  const H = Math.ceil(pintar(false));
  c.width = W * ESC;
  c.height = H * ESC;
  ctx.scale(ESC, ESC);

  ctx.save();
  rectRedondo(ctx, 0, 0, W, H, 16);
  ctx.clip();
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  pintar(true);
  ctx.restore();
  ctx.strokeStyle = '#8aa596';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  rectRedondo(ctx, 1, 1, W - 2, H - 2, 16);
  ctx.stroke();

  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
