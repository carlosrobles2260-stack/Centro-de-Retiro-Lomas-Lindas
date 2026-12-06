// Instalar la app (6-dic-2026). Dos formas:
//  - <TarjetaInstalar />: tarjeta visible en el Inicio (portal y panel) con el
//    botón de un toque o, si el navegador no lo ofrece, los pasos exactos para
//    ESE aparato (Android, iPhone, PC, o la página abierta dentro de WhatsApp).
//  - <InstalarApp /> (por defecto): versión corta para el menú ☰.
import { useState } from 'react';
import { useInstalar, plataforma, esCelular, PASOS } from '../lib/instalarApp.js';

export function TarjetaInstalar({ compacta = false }) {
  const ins = useInstalar();
  const [listo, setListo] = useState(false);
  const [verPasos, setVerPasos] = useState(!compacta);
  if (ins.instalada) return null;                       // ya se abrió como app
  if (!compacta && (ins.marcadaComoInstalada || ins.oculta) && !listo) return null;

  const p = plataforma();
  const donde = esCelular(p) ? 'tu celular' : 'tu computadora';

  if (listo) {
    return (
      <div className={compacta ? 'instalar-corto' : 'card instalar-tarjeta'}>
        <strong>✅ ¡Listo! La app quedó instalada.</strong>
        <p className="descripcion" style={{ margin: '4px 0 0' }}>Busca el ícono verde de la montaña con el sol en {esCelular(p) ? 'la pantalla de tu celular' : 'el escritorio o en el menú Inicio de la computadora'} y entra siempre desde ahí.</p>
      </div>
    );
  }

  async function instalar() {
    if (await ins.instalar()) setListo(true);
  }

  if (compacta) {
    return (
      <div className="instalar-corto">
        {ins.puedeDeUnToque
          ? <button type="button" onClick={instalar}>📲 Instalar la app</button>
          : <button type="button" className="secundario" onClick={() => setVerPasos((v) => !v)}>📲 Cómo instalar la app</button>}
        {!ins.puedeDeUnToque && verPasos && <ol className="instalar-pasos">{PASOS[p].map((t) => <li key={t}>{t}</li>)}</ol>}
      </div>
    );
  }

  return (
    <section className="card instalar-tarjeta">
      <div className="instalar-cab">
        <span className="instalar-ic" aria-hidden="true">📲</span>
        <div>
          <strong>Instala la app de Lomas Lindas en {donde}</strong>
          <p className="descripcion" style={{ margin: '2px 0 0' }}>Queda como un ícono verde, igual que WhatsApp: entras con un toque, sin buscar la página ni escribir la dirección.</p>
        </div>
      </div>
      {ins.puedeDeUnToque ? (
        <button type="button" className="instalar-boton" onClick={instalar}>📲 Instalar ahora</button>
      ) : (
        <>
          <p className="instalar-sub">Sigue estos pasos:</p>
          <ol className="instalar-pasos">{PASOS[p].map((t) => <li key={t}>{t}</li>)}</ol>
        </>
      )}
      <div className="instalar-pie">
        <button type="button" className="secundario chico" onClick={ins.yaLaTengo}>✓ Ya la instalé</button>
        <button type="button" className="secundario chico" onClick={() => ins.ahoraNo(7)}>Ahora no</button>
      </div>
    </section>
  );
}

export default function InstalarApp() {
  return <TarjetaInstalar compacta />;
}
