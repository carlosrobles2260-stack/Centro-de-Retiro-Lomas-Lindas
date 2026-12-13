import { useRef, useState } from 'react';

// «¿A qué hora salió/entró?» (13-dic-2026): para los registros que se anotan
// después (p. ej., la garita estuvo sin sistema). Por defecto, la hora actual.
// Uso:
//   const [pedirHora, ventanaHora] = usePedirHora();
//   const hora = await pedirHora({ titulo, texto, que: 'salida', boton });
//   if (hora === undefined) return;   // canceló
//   api.post(…, { hora })             // null = ahora; si no, ISO de la hora real
// Y en el JSX: {ventanaHora}

const ZONA = 'America/Santo_Domingo';
// «HH:MM» de ahora en hora de RD.
export function horaAhoraRD() {
  return new Date().toLocaleTimeString('en-GB', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hour12: false });
}
// «HH:MM» (hora de RD) → ISO. Si esa hora todavía no llega hoy, es de ayer
// (turno de noche: salió a las 11:30 p. m. y se anota a la 1:00 a. m.).
// RD no cambia la hora en verano: siempre UTC-4.
export function horaRDaISO(hhmm) {
  const [H, M] = String(hhmm || '').split(':').map(Number);
  if (!Number.isFinite(H) || !Number.isFinite(M)) return null;
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: ZONA });
  let t = Date.parse(`${hoy}T${String(H).padStart(2, '0')}:${String(M).padStart(2, '0')}:00-04:00`);
  if (t > Date.now() + 60 * 1000) t -= 24 * 3600 * 1000;
  return new Date(t).toISOString();
}
const h12 = (hhmm) => {
  const [H, M] = String(hhmm).split(':').map(Number);
  return `${((H + 11) % 12) + 1}:${String(M).padStart(2, '0')} ${H < 12 ? 'a. m.' : 'p. m.'}`;
};

export function usePedirHora() {
  const [abierta, setAbierta] = useState(null); // { titulo, texto, que, boton }
  const [hora, setHora] = useState('');
  const [tocada, setTocada] = useState(false); // solo si la cambió a mano es «otra hora»
  const resolver = useRef(null);

  function pedirHora(opciones) {
    setHora(horaAhoraRD());
    setTocada(false);
    setAbierta(opciones);
    return new Promise((r) => { resolver.current = r; });
  }
  function cerrar(valor) {
    setAbierta(null);
    resolver.current?.(valor);
    resolver.current = null;
  }
  function confirmar() {
    // Si no la cambió (o puso la de ahora), se usa la hora actual del servidor
    // (aunque la ventana haya quedado abierta unos minutos).
    cerrar(!tocada || !hora || hora === horaAhoraRD() ? null : horaRDaISO(hora));
  }

  const ahora = horaAhoraRD();
  const esAhora = !tocada || hora === ahora;
  const ayer = hora && horaRDaISO(hora) && new Date(horaRDaISO(hora)).toLocaleDateString('en-CA', { timeZone: ZONA })
    !== new Date().toLocaleDateString('en-CA', { timeZone: ZONA });
  const ventana = abierta && (
    <div className="modal-fondo ph-fondo" role="dialog" aria-modal="true" onClick={() => cerrar(undefined)}>
      <div className="modal ph-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{abierta.titulo}</h3>
        {abierta.texto && <p className="ph-texto">{abierta.texto}</p>}
        <label className="ph-label" htmlFor="ph-hora">¿A qué hora {abierta.que === 'entrada' ? 'entró' : 'salió'}?</label>
        <div className="ph-fila">
          <input id="ph-hora" type="time" value={esAhora ? ahora : hora} onChange={(e) => { setHora(e.target.value); setTocada(true); }} />
          {!esAhora && <button type="button" className="secundario" onClick={() => setTocada(false)}>Ahora</button>}
        </div>
        <p className="ph-nota">
          {esAhora
            ? `Se anota con la hora actual. Si ${abierta.que === 'entrada' ? 'entró' : 'se fue'} antes, cambia la hora.`
            : hora ? `Se anota a las ${h12(hora)}${ayer ? ' de ayer.' : ''}` : 'Elige la hora.'}
        </p>
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={() => cerrar(undefined)}>Cancelar</button>
          <button type="button" onClick={confirmar} disabled={!hora}>{abierta.boton || 'Confirmar'}</button>
        </div>
      </div>
    </div>
  );
  return [pedirHora, ventana];
}
