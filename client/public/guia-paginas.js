// Guías con capturas: arma una vista por páginas (una pantalla por paso) a
// partir del contenido continuo de la guía, que se conserva para imprimir.
// Navegación: botones, deslizar el dedo o las flechas del teclado. La página
// actual queda en la dirección (#p3) para volver al mismo lugar.
(function () {
  var main = document.querySelector('main .wrap');
  var cab = document.querySelector('header.top');
  if (!main || !cab) return;

  var paginas = []; // { el, seccion }
  var cont = document.createElement('div');
  cont.id = 'paginas';

  function nodo(tag, clase, html) {
    var e = document.createElement(tag);
    if (clase) e.className = clase;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function nuevaPagina(seccion, clase) {
    var el = nodo('section', 'pg-slide ' + (clase || ''));
    var c = nodo('div', 'pg-cab');
    c.appendChild(nodo('span', 'pg-n', seccion ? seccion.n : '★'));
    c.appendChild(nodo('span', 'pg-tit', seccion ? seccion.titulo : cab.querySelector('h1').textContent));
    c.appendChild(nodo('span', 'pg-cont', ''));
    el.appendChild(c);
    var b = nodo('div', 'pg-barra'); b.appendChild(nodo('div')); el.appendChild(b);
    var cuerpo = nodo('div', 'pg-cuerpo');
    el.appendChild(cuerpo);
    paginas.push({ el: el, seccion: seccion });
    cont.appendChild(el);
    return cuerpo;
  }

  // Portada: título, cómo leer la guía e índice de partes.
  var secciones = Array.prototype.slice.call(main.querySelectorAll('section.parte'));
  var portada = nuevaPagina(null, 'pg-portada pg-solo');
  var tp = nodo('div', 'pg-texto');
  var logo = nodo('div', 'pg-logo');
  var img = cab.querySelector('img');
  if (img) logo.appendChild(img.cloneNode(true));
  var tt = nodo('div');
  tt.appendChild(nodo('h1', '', cab.querySelector('h1').innerHTML));
  var sub = cab.querySelector('p');
  if (sub) tt.appendChild(nodo('p', '', sub.innerHTML));
  logo.appendChild(tt);
  tp.appendChild(logo);
  var intro = main.querySelector(':scope > .intro');
  if (intro) tp.appendChild(intro.cloneNode(true));
  var indice = nodo('div', 'pg-indice');
  tp.appendChild(indice);
  portada.appendChild(tp);

  var inicioSeccion = {}; // id de sección → número de página
  secciones.forEach(function (s) {
    var h2 = s.querySelector('h2');
    var n = (h2.querySelector('.n') || {}).textContent || '';
    var titulo = h2.textContent.replace(n, '').trim();
    var seccion = { id: s.id, n: n, titulo: titulo };
    var introSec = s.querySelector(':scope > .intro');
    var pasos = Array.prototype.slice.call(s.querySelectorAll('.paso'));
    inicioSeccion[s.id] = paginas.length;
    pasos.forEach(function (p, i) {
      var foto = p.querySelector(':scope > img');
      var cuerpo = nuevaPagina(seccion, foto ? '' : 'pg-solo');
      if (foto) {
        var f = nodo('div', 'pg-foto');
        f.appendChild(foto.cloneNode(true));
        f.appendChild(nodo('span', 'pg-lupa', '🔍 Toca para ampliar'));
        cuerpo.appendChild(f);
      }
      var t = nodo('div', 'pg-texto');
      if (i === 0 && introSec) t.appendChild(nodo('div', 'pg-intro-sec', introSec.querySelector('p') ? introSec.querySelector('p').innerHTML : introSec.innerHTML));
      var div = foto ? p.querySelector(':scope > div') : p.querySelector(':scope > div');
      Array.prototype.slice.call(div.childNodes).forEach(function (c) { t.appendChild(c.cloneNode(true)); });
      cuerpo.appendChild(t);
    });
    var b = nodo('button', '', '<span class="pg-n">' + n + '</span><span>' + titulo + '</span>');
    b.type = 'button';
    b.onclick = function () { ir(inicioSeccion[s.id]); };
    indice.appendChild(b);
  });

  // Cierre: lo más importante.
  var reglas = main.querySelector('.reglas');
  if (reglas) {
    var cr = nuevaPagina({ n: '⭐', titulo: 'Lo más importante' }, 'pg-solo');
    var tr = nodo('div', 'pg-texto');
    Array.prototype.slice.call(reglas.childNodes).forEach(function (c) { if (c.tagName !== 'H2') tr.appendChild(c.cloneNode(true)); });
    cr.appendChild(tr);
  }

  // Pie de navegación.
  var pie = nodo('nav', 'pg-pie');
  var bAnt = nodo('button', 'sec', '‹ Anterior'); bAnt.type = 'button';
  var bInd = nodo('button', 'sec ind', '☰'); bInd.type = 'button'; bInd.title = 'Índice'; bInd.setAttribute('aria-label', 'Índice');
  var bSig = nodo('button', '', 'Siguiente ›'); bSig.type = 'button';
  pie.appendChild(bAnt); pie.appendChild(bInd); pie.appendChild(bSig);
  cont.appendChild(pie);

  // Foto ampliada.
  var zoom = nodo('div', 'pg-zoom', '<img alt=""><span>✕ Cerrar</span>');
  zoom.onclick = function () { zoom.classList.remove('abierta'); };
  cont.appendChild(zoom);
  cont.addEventListener('click', function (e) {
    var f = e.target.closest && e.target.closest('.pg-foto');
    if (!f) return;
    zoom.querySelector('img').src = f.querySelector('img').src;
    zoom.classList.add('abierta');
  });

  document.body.appendChild(cont);
  document.body.classList.add('paginado');

  var actual = 0;
  function ir(i) {
    i = Math.max(0, Math.min(paginas.length - 1, i));
    paginas[actual].el.classList.remove('activa');
    actual = i;
    var p = paginas[i].el;
    p.classList.add('activa');
    p.querySelector('.pg-cont').textContent = (i + 1) + ' de ' + paginas.length;
    p.querySelector('.pg-barra > div').style.width = ((i + 1) / paginas.length * 100) + '%';
    var t = p.querySelector('.pg-texto'); if (t) t.scrollTop = 0;
    bAnt.disabled = i === 0;
    bSig.textContent = i === paginas.length - 1 ? '✓ Terminé' : (i === 0 ? 'Empezar ›' : 'Siguiente ›');
    try { history.replaceState(null, '', '#p' + (i + 1)); } catch (e) {}
  }
  bAnt.onclick = function () { ir(actual - 1); };
  bSig.onclick = function () { if (actual === paginas.length - 1) ir(0); else ir(actual + 1); };
  bInd.onclick = function () { ir(0); };
  document.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') ir(actual + 1);
    else if (e.key === 'ArrowLeft') ir(actual - 1);
    else if (e.key === 'Escape') zoom.classList.remove('abierta');
  });
  // Deslizar el dedo a los lados cambia de página.
  var x0 = null, y0 = null;
  cont.addEventListener('touchstart', function (e) { if (e.touches.length === 1) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; } }, { passive: true });
  cont.addEventListener('touchend', function (e) {
    if (x0 === null || zoom.classList.contains('abierta')) return;
    var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) ir(actual + (dx < 0 ? 1 : -1));
  }, { passive: true });

  // Página inicial: #p3, o el ancla de una sección (#rotaciones).
  var h = location.hash.slice(1);
  var m = /^p(\d+)$/.exec(h);
  paginas[0].el.classList.add('activa');
  ir(m ? Number(m[1]) - 1 : (inicioSeccion[h] != null ? inicioSeccion[h] : 0));
})();
