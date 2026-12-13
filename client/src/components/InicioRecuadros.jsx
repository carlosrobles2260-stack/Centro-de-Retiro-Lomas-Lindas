// Cuadrícula personalizable del Inicio («anclar al inicio»), común a los
// portales del personal y de los residentes. Incluye los contadores en vivo,
// el menú de pulsación larga (quitar, mover, tamaño) y el modo «Editar inicio»
// (✕, arrastrar, flechas, agregar, restablecer y «Listo»).
// Cada portal decide qué hace un recuadro al tocarlo (prop «tocar»).
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useInicio, mover } from '../lib/inicio.jsx';
import IconoCamionBasura from './IconoCamionBasura.jsx';

export const titulo = (m) => m.corto || m.t;

// Ícono de un módulo: emoji, o un dibujo propio (el camión de la basura).
export function IconoModulo({ i }) {
  return i === 'camion-basura' ? <IconoCamionBasura /> : i;
}

// Pulsación larga (o clic derecho en la computadora) sobre un recuadro.
function usePulsacionLarga(alLargo) {
  const reloj = useRef(null);
  const fueLargo = useRef(false);
  const origen = useRef(null);
  const parar = () => { clearTimeout(reloj.current); reloj.current = null; };
  const abrir = (clave, conDedo) => { parar(); fueLargo.current = true; alLargo(clave, conDedo); };
  return {
    props: (clave) => ({
      onPointerDown: (e) => {
        fueLargo.current = false;
        if (e.button > 0) return;
        origen.current = { x: e.clientX, y: e.clientY };
        parar();
        reloj.current = setTimeout(() => {
          abrir(clave, true);
          try { navigator.vibrate?.(25); } catch { /* sin vibración */ }
        }, 550);
      },
      // Si el dedo se desliza (está bajando la pantalla), no es pulsación larga.
      onPointerMove: (e) => {
        if (reloj.current && origen.current && Math.hypot(e.clientX - origen.current.x, e.clientY - origen.current.y) > 10) parar();
      },
      onPointerUp: parar,
      onPointerCancel: parar,
      onPointerLeave: parar,
      // Clic derecho en la computadora. En el celular también llega al mantener
      // el dedo: si el reloj ya abrió el menú, no se repite.
      onContextMenu: (e) => { e.preventDefault(); if (!fueLargo.current) abrir(clave, false); },
    }),
    // true si el toque fue una pulsación larga (entonces no se abre el módulo).
    consumir: () => { const l = fueLargo.current; fueLargo.current = false; return l; },
  };
}

// alEditar(true|false): avisa al portal para que oculte lo de arriba
// (instalar la app, turno, votación) mientras se edita.
export default function InicioRecuadros({ tocar, abrirMenu, alEditar, textoRestablecer = 'Restablecer inicio del rol' }) {
  const ini = useInicio();
  const [contadores, setContadores] = useState({});
  const [menuDe, setMenuDe] = useState(null); // clave del recuadro con el menú de pulsación larga
  const [editando, setEditandoLocal] = useState(false);
  const setEditando = (v) => { setEditandoLocal(v); alEditar?.(v); if (v) { try { window.scrollTo(0, 0); } catch { /* */ } } };
  const [borrador, setBorrador] = useState([]);
  const [arrastre, setArrastre] = useState(null); // índice del recuadro que se arrastra
  // Al soltar el dedo tras la pulsación larga, el navegador «toca» donde
  // estaba el dedo (ya encima del menú). Hasta que se suelte, el menú ignora
  // los toques: así no se cierra solo ni se aprieta un botón sin querer.
  const bloqueoMenu = useRef(false);
  const abrirMenuLargo = (clave, conDedo) => {
    setMenuDe(clave);
    if (!conDedo) return;
    bloqueoMenu.current = true;
    const soltar = () => {
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
      setTimeout(() => { bloqueoMenu.current = false; }, 250);
    };
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
  };
  const largo = usePulsacionLarga(abrirMenuLargo);

  // Contadores en vivo, en una sola petición y solo de los recuadros visibles.
  const conNumero = ini.recuadros.filter((r) => ini.porClave.get(r.clave)?.contador).map((r) => r.clave).join(',');
  useEffect(() => {
    if (!conNumero) { setContadores({}); return undefined; }
    let vivo = true;
    const traer = () => api.get(`/inicio/contadores?claves=${conNumero}`).then((d) => vivo && setContadores(d)).catch(() => {});
    traer();
    const t = setInterval(traer, 60 * 1000);
    return () => { vivo = false; clearInterval(t); };
  }, [conNumero]);

  // ----- Menú de pulsación larga: quitar, mover y tamaño (se guarda al instante) -----
  const idxMenu = ini.recuadros.findIndex((r) => r.clave === menuDe);
  const moverA = (a) => ini.guardar(mover(ini.recuadros, idxMenu, a));
  const tamano = (t) => ini.guardar(ini.recuadros.map((r) => (r.clave === menuDe ? { ...r, tamano: t } : r)));

  // ----- Modo «Editar inicio»: se trabaja sobre un borrador y «Listo» lo guarda -----
  const empezarEdicion = () => { setBorrador(ini.recuadros); setMenuDe(null); setEditando(true); };
  const listo = async () => {
    const lista = borrador;
    setEditando(false);
    // Si el servidor no lo guarda, se vuelve a abrir con lo que había hecho.
    if (!(await ini.guardar(lista))) { setBorrador(lista); setEditando(true); }
  };
  const restablecer = async () => {
    if (!window.confirm('¿Volver al inicio original? Se pierde el orden que armaste (las opciones siguen en el menú ☰).')) return;
    if (await ini.restablecer()) setEditando(false);
  };
  const agregar = (m) => {
    if (borrador.length >= ini.maximo) return ini.avisoTope(m);
    setBorrador((b) => [...b, { clave: m.clave, tamano: 'normal' }]);
  };
  // Arrastrar con el dedo o el ratón desde el asa ⠿. El movimiento y el
  // «soltar» se escuchan en toda la ventana: al reordenar, el recuadro cambia
  // de lugar y el navegador puede perder el dedo.
  const asa = (idx) => ({
    onPointerDown: (e) => { e.preventDefault(); setArrastre(idx); },
  });
  useEffect(() => {
    if (arrastre == null) return undefined;
    const mover1 = (e) => {
      const destino = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-ini-idx]');
      if (!destino) return;
      const a = Number(destino.dataset.iniIdx);
      if (a !== arrastre) { setBorrador((b) => mover(b, arrastre, a)); setArrastre(a); }
    };
    const soltar = () => setArrastre(null);
    window.addEventListener('pointermove', mover1);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
    return () => {
      window.removeEventListener('pointermove', mover1);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
    };
  }, [arrastre]);

  if (!ini.cargado) {
    return ini.errorCarga ? (
      <div className="card">
        <p className="error">No se pudo cargar tu inicio ({ini.errorCarga}). Revisa tu internet y toca «Reintentar».</p>
        <button type="button" onClick={ini.cargar}>Reintentar</button>
      </div>
    ) : <div className="cargando">Cargando...</div>;
  }

  if (editando) {
    const enBorrador = new Set(borrador.map((r) => r.clave));
    return (
      <div className="ini-editar">
        <div className="card ini-editar-cab">
          <strong>✏️ Editar inicio</strong>
          <span className="ini-cuenta">{borrador.length} de {ini.maximo} recuadros</span>
          <p className="descripcion">Ordénalos arrastrando el asa ⠿ o con las flechas ◀ ▶. Toca ✕ para quitar uno: sigue en el menú ☰.</p>
        </div>
        {borrador.length === 0 && <p className="descripcion">Tu inicio quedará vacío. Agrega recuadros aquí abajo.</p>}
        <div className="mc-accesos pp-accesos ini-editando">
          {borrador.map((r, idx) => {
            const m = ini.porClave.get(r.clave);
            if (!m) return null;
            return (
              <div key={r.clave} data-ini-idx={idx}
                className={`mc-acceso card ini-ed ${r.tamano === 'ancho' ? 'ini-ancho' : ''} ${arrastre === idx ? 'ini-arrastrando' : ''}`}>
                <button type="button" className="ini-asa" aria-label={`Arrastrar «${titulo(m)}»`} {...asa(idx)}>⠿</button>
                <button type="button" className="ini-x" aria-label={`Quitar «${titulo(m)}» del inicio`}
                  onClick={() => setBorrador((b) => b.filter((x) => x.clave !== r.clave))}>✕</button>
                <span className="mc-acceso-ic" aria-hidden="true"><IconoModulo i={m.i} /></span>
                <span>{titulo(m)}</span>
                <div className="ini-flechas">
                  <button type="button" aria-label={`Mover «${titulo(m)}» antes`} disabled={idx === 0}
                    onClick={() => setBorrador((b) => mover(b, idx, idx - 1))}>◀</button>
                  <button type="button" className="ini-tam" aria-label={`Tamaño de «${titulo(m)}»`}
                    onClick={() => setBorrador((b) => b.map((x) => (x.clave === r.clave ? { ...x, tamano: x.tamano === 'ancho' ? 'normal' : 'ancho' } : x)))}>
                    {r.tamano === 'ancho' ? 'Normal' : 'Ancho'}
                  </button>
                  <button type="button" aria-label={`Mover «${titulo(m)}» después`} disabled={idx === borrador.length - 1}
                    onClick={() => setBorrador((b) => mover(b, idx, idx + 1))}>▶</button>
                </div>
              </div>
            );
          })}
        </div>

        <h3 className="ini-agregar-tit">➕ Agregar al inicio</h3>
        {borrador.length >= ini.maximo && (
          <p className="ini-tope">Llegaste al máximo de {ini.maximo} recuadros. Para agregar otro, quita uno con ✕.</p>
        )}
        {ini.grupos.map((g) => {
          const libres = ini.catalogo.filter((m) => m.grupo === g.grupo && !enBorrador.has(m.clave));
          if (!libres.length) return null;
          return (
            <div key={g.grupo} className="ini-agregar-grupo">
              <h4>{g.i} {g.grupo}</h4>
              <div className="ini-agregar">
                {libres.map((m) => (
                  <button key={m.clave} type="button" className="ini-agregar-btn" onClick={() => agregar(m)}>
                    <span aria-hidden="true">＋ <IconoModulo i={m.i} /></span> {m.t}
                  </button>
                ))}
              </div>
            </div>
          );
        })}

        <div className="ini-botones">
          <button type="button" className="secundario" onClick={restablecer}>↺ {textoRestablecer}</button>
          <button type="button" className="secundario" onClick={() => setEditando(false)}>Cancelar</button>
          <button type="button" onClick={listo}>✓ Listo</button>
        </div>
      </div>
    );
  }

  const mMenu = menuDe && idxMenu >= 0 ? ini.porClave.get(menuDe) : null;
  const rMenu = idxMenu >= 0 ? ini.recuadros[idxMenu] : null;

  return (
    <div>
      {ini.recuadros.length === 0 && (
        <div className="card ini-vacio">
          Tu inicio está vacío. Toca <b>«✏️ Editar inicio»</b> para agregar recuadros, o ánclalos desde el menú ☰ con <b>«📌 Anclar»</b>.
        </div>
      )}
      <div className="mc-accesos pp-accesos">
        {ini.recuadros.map((r) => {
          const m = ini.porClave.get(r.clave);
          const c = contadores[r.clave] || {};
          const sub = c.sub || m.sub;
          return (
            <button key={r.clave} type="button"
              className={`mc-acceso card ini-recuadro ${r.tamano === 'ancho' ? 'ini-ancho' : ''}`}
              {...largo.props(r.clave)}
              onClick={() => { if (!largo.consumir()) tocar(m); }}>
              <span className="mc-acceso-ic" aria-hidden="true"><IconoModulo i={m.i} /></span>
              <span>{titulo(m)}</span>
              {sub && <small className={`mc-acceso-sub ${c.alerta ? 'alerta' : ''}`}>{sub}</small>}
              {c.num > 0 && <span className="mc-acceso-num" aria-label={c.numTxt || `${c.num} nuevos`}>{c.num}</span>}
            </button>
          );
        })}
        {abrirMenu && (
          <button type="button" className="mc-acceso card" onClick={abrirMenu}>
            <span className="mc-acceso-ic" aria-hidden="true">☰</span>
            <span>Todas las opciones</span>
            <small className="mc-acceso-sub">El menú completo</small>
          </button>
        )}
      </div>
      <div className="ini-pie">
        <button type="button" className="secundario" onClick={empezarEdicion}>✏️ Editar inicio</button>
        <small>Mantén el dedo (o haz clic derecho) sobre un recuadro para quitarlo, moverlo o cambiar su tamaño.</small>
      </div>

      {/* Menú de pulsación larga */}
      {mMenu && rMenu && (
        <div className="modal-fondo ph-fondo" role="dialog" aria-modal="true" onClick={() => setMenuDe(null)}
          onClickCapture={(e) => { if (bloqueoMenu.current) { e.stopPropagation(); e.preventDefault(); } }}>
          <div className="modal ph-modal mc-ventana ini-menu" onClick={(e) => e.stopPropagation()}>
            <div className="mc-ventana-cab">
              <h3><IconoModulo i={mMenu.i} /> {titulo(mMenu)}</h3>
              <button type="button" className="secundario chico" onClick={() => setMenuDe(null)}>Cerrar</button>
            </div>
            <button type="button" className="ini-menu-quitar" onClick={() => { ini.quitar(menuDe); setMenuDe(null); }}>
              ✕ Quitar del inicio
            </button>
            <h4>Mover <small>(posición {idxMenu + 1} de {ini.recuadros.length})</small></h4>
            <div className="ini-menu-fila">
              <button type="button" className="secundario" disabled={idxMenu === 0} onClick={() => moverA(0)}>⏮ Al principio</button>
              <button type="button" className="secundario" disabled={idxMenu === 0} onClick={() => moverA(idxMenu - 1)}>◀ Antes</button>
              <button type="button" className="secundario" disabled={idxMenu === ini.recuadros.length - 1} onClick={() => moverA(idxMenu + 1)}>Después ▶</button>
              <button type="button" className="secundario" disabled={idxMenu === ini.recuadros.length - 1} onClick={() => moverA(ini.recuadros.length - 1)}>Al final ⏭</button>
            </div>
            <h4>Tamaño</h4>
            <div className="ini-menu-fila">
              <button type="button" className={rMenu.tamano === 'normal' ? '' : 'secundario'} aria-pressed={rMenu.tamano === 'normal'} onClick={() => tamano('normal')}>Normal</button>
              <button type="button" className={rMenu.tamano === 'ancho' ? '' : 'secundario'} aria-pressed={rMenu.tamano === 'ancho'} onClick={() => tamano('ancho')}>Ancho completo</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
