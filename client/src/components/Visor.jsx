// Visor a pantalla completa DENTRO de la app, con «← Volver».
//
// Con la app instalada, un enlace a una página del propio sitio con
// target="_blank" (credencial, guía, foto, PDF) se abría en una ventana aparte
// sin botones, y la persona no tenía cómo regresar al portal. Ahora esas
// páginas se ven aquí:
//  - PDF: se dibuja con pdf.js (Android no muestra un PDF dentro de la página);
//    se carga solo al abrir un PDF.
//  - Fotos: la imagen, que se amplía al tocarla.
//  - Otras páginas del sitio (credencial, guías): dentro de un marco.
// El botón «Atrás» del celular también cierra el visor.
// Los enlaces a otros sitios (Google Maps, Edesur, Telegram…) se siguen
// abriendo aparte: el celular les pone su propio botón para cerrar.
import { createContext, useContext, useEffect, useRef, useState } from 'react';

const ContextoVisor = createContext(null);

export const tipoDe = (src = '') => {
  const ruta = String(src).split(/[?#]/)[0];
  if (/\.pdf$/i.test(ruta)) return 'pdf';
  if (/\.(jpe?g|png|webp|gif)$/i.test(ruta)) return 'imagen';
  return 'pagina';
};

// ¿Es una página del propio sitio? (solo esas se abren en el visor)
export const esDelSitio = (href) => {
  if (!href) return false;
  try { return new URL(href, window.location.origin).origin === window.location.origin; }
  catch { return false; }
};

function VisorPdf({ src }) {
  const caja = useRef(null);
  const [estado, setEstado] = useState('cargando'); // cargando | listo | error
  const [zoom, setZoom] = useState(1);
  const [paginas, setPaginas] = useState(0);

  useEffect(() => {
    let cancelado = false;
    let doc = null;
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const trabajador = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
        pdfjs.GlobalWorkerOptions.workerSrc = trabajador;
        doc = await pdfjs.getDocument(src).promise;
        if (cancelado) return;
        setPaginas(doc.numPages);
        const cont = caja.current;
        cont.innerHTML = '';
        const ancho = (cont.clientWidth - 16) * zoom;
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        for (let n = 1; n <= doc.numPages; n++) {
          if (cancelado) return;
          const pag = await doc.getPage(n);
          const base = pag.getViewport({ scale: 1 });
          const vp = pag.getViewport({ scale: (ancho / base.width) * dpr });
          const lienzo = document.createElement('canvas');
          lienzo.width = Math.floor(vp.width);
          lienzo.height = Math.floor(vp.height);
          lienzo.style.width = `${Math.floor(ancho)}px`;
          lienzo.className = 'visor-pdf-pag';
          lienzo.setAttribute('aria-label', `Página ${n}`);
          cont.appendChild(lienzo);
          await pag.render({ canvasContext: lienzo.getContext('2d'), viewport: vp }).promise;
          if (n === 1 && !cancelado) setEstado('listo');
        }
      } catch {
        if (!cancelado) setEstado('error');
      }
    })();
    return () => { cancelado = true; doc?.destroy?.(); };
  }, [src, zoom]);

  return (
    <>
      <div className="visor-pdf-zoom">
        <button type="button" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label="Reducir">−</button>
        <span>{Math.round(zoom * 100)} %{paginas ? ` · ${paginas} pág.` : ''}</span>
        <button type="button" onClick={() => setZoom((z) => Math.min(3, z + 0.5))} disabled={zoom >= 3} aria-label="Ampliar">+</button>
      </div>
      {estado === 'cargando' && <p className="visor-aviso">Abriendo el documento…</p>}
      {estado === 'error' && (
        <p className="visor-aviso">No se pudo mostrar el documento. <a href={src} download>Descargarlo</a></p>
      )}
      <div className="visor-pdf" ref={caja} />
    </>
  );
}

export function Visor({ src, titulo = 'Documento', alCerrar }) {
  const cerrarRef = useRef(alCerrar);
  cerrarRef.current = alCerrar;
  const tipo = tipoDe(src);
  const [grande, setGrande] = useState(false);

  useEffect(() => {
    window.history.pushState({ visor: true }, '');
    const alAtras = () => cerrarRef.current?.();
    window.addEventListener('popstate', alAtras);
    const desborde = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('popstate', alAtras);
      document.body.style.overflow = desborde;
    };
  }, []);

  // Se abrió con pushState: se cierra con «Atrás» para no dejar historial de sobra.
  function cerrar() {
    if (window.history.state?.visor) window.history.back();
    else alCerrar?.();
  }

  return (
    <div className="visor" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="visor-barra">
        <button type="button" className="visor-volver" onClick={cerrar}>← Volver</button>
        <span className="visor-tit">{titulo}</span>
      </div>
      {tipo === 'pagina' && <iframe className="visor-marco" src={src} title={titulo} />}
      {tipo === 'imagen' && (
        <div className="visor-cuerpo">
          <img className={grande ? 'visor-img grande' : 'visor-img'} src={src} alt={titulo}
            onClick={() => setGrande((g) => !g)} title={grande ? 'Tocar para ajustar' : 'Tocar para ampliar'} />
        </div>
      )}
      {tipo === 'pdf' && <div className="visor-cuerpo"><VisorPdf src={src} /></div>}
    </div>
  );
}

// Un solo visor para toda la app.
export function VisorProvider({ children }) {
  const [abierto, setAbierto] = useState(null); // { src, titulo }
  return (
    <ContextoVisor.Provider value={setAbierto}>
      {children}
      {abierto && <Visor src={abierto.src} titulo={abierto.titulo} alCerrar={() => setAbierto(null)} />}
    </ContextoVisor.Provider>
  );
}

// abrir({ src, titulo }) — o null si no hay visor (se usa un enlace normal).
export const useVisor = () => useContext(ContextoVisor);

// Enlace que, si es del propio sitio, abre el visor; si no, abre aparte como siempre.
export function EnlaceVisor({ href, titulo, children, ...resto }) {
  const abrir = useVisor();
  if (!abrir || !esDelSitio(href)) {
    return <a href={href} target="_blank" rel="noreferrer" {...resto}>{children}</a>;
  }
  return (
    <a href={href} {...resto}
      onClick={(e) => { e.preventDefault(); abrir({ src: href, titulo: titulo || 'Documento' }); }}>
      {children}
    </a>
  );
}
