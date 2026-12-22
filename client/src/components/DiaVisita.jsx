// Día de la visita del invitado (v115). Su QR es FIJO y vale solo ese día:
// así puede hacerle captura y entrar sin internet. Se elige al invitar y se
// puede cambiar después («Cambiar día»).
// Si se queda varios días (p. ej., un fin de semana), «Hasta» dice su último
// día: el QR vale hasta entonces y la invitación vence esa noche (v252).
import { useState } from 'react';
import { api } from '../lib/api.js';

// Fecha de hoy en República Dominicana (UTC-4), como aaaa-mm-dd.
export const hoyRD = () => new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);
export const masDias = (f, n) => new Date(Date.parse(`${f}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// «sábado 7 de diciembre»
export function fechaLarga(f) {
  if (!f) return '';
  const d = new Date(`${String(f).slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? String(f) : d.toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '');
}

// «el sábado 9 de enero» o «del sábado 9 de enero al domingo 10 de enero».
export function textoDias(desde, hasta) {
  if (!desde) return '';
  const d = String(desde).slice(0, 10), h = hasta ? String(hasta).slice(0, 10) : null;
  return h && h > d ? `del ${fechaLarga(d)} al ${fechaLarga(h)}` : `el ${fechaLarga(d)}`;
}
// Último día de la invitación (aaaa-mm-dd).
export const ultimoDia = (desde, hasta) => {
  const d = desde ? String(desde).slice(0, 10) : null, h = hasta ? String(hasta).slice(0, 10) : null;
  return d && h && h > d ? h : d;
};
export const MAX_DIAS_ESTADIA = 15;

// Botones «Hoy» / «Mañana» / «Otro día» (calendario). Con `onHasta`, también
// «¿Cuántos días se queda?»: «Solo ese día» o «Varios días» (hasta qué día).
export function ElegirDia({ valor, onChange, titulo = '¿Qué día viene?', hasta = '', onHasta = null }) {
  const hoy = hoyRD(), manana = masDias(hoy, 1);
  const [otro, setOtro] = useState(valor && valor !== hoy && valor !== manana);
  const [varios, setVarios] = useState(!!hasta && hasta > (valor || ''));
  const cambiarDia = (f) => {
    onChange(f);
    // Si el último día queda antes del nuevo día de llegada, se ajusta.
    if (onHasta && hasta && hasta <= f) onHasta(varios ? masDias(f, 1) : '');
  };
  const hastaValido = varios && hasta && valor && hasta > valor;
  return (
    <div className="dia-visita">
      <span>📅 {titulo}</span>
      <div className="dia-visita-opciones">
        <button type="button" className={!otro && valor === hoy ? '' : 'secundario'} onClick={() => { setOtro(false); cambiarDia(hoy); }}>Hoy</button>
        <button type="button" className={!otro && valor === manana ? '' : 'secundario'} onClick={() => { setOtro(false); cambiarDia(manana); }}>Mañana</button>
        <button type="button" className={otro ? '' : 'secundario'} onClick={() => setOtro(true)}>Otro día</button>
        {otro && <input type="date" aria-label="Día de la visita" min={hoy} max={masDias(hoy, 90)} value={valor || ''} onChange={(e) => e.target.value && cambiarDia(e.target.value)} />}
      </div>
      {onHasta && valor && (
        <>
          <span>🛏️ ¿Cuántos días se queda?</span>
          <div className="dia-visita-opciones">
            <button type="button" className={varios ? 'secundario' : ''} onClick={() => { setVarios(false); onHasta(''); }}>Solo ese día</button>
            <button type="button" className={varios ? '' : 'secundario'} onClick={() => { setVarios(true); if (!(hasta && hasta > valor)) onHasta(masDias(valor, 1)); }}>Varios días</button>
            {varios && (
              <label className="dia-visita-hasta">Se va el
                <input type="date" aria-label="Último día de la visita" min={masDias(valor, 1)} max={masDias(valor, MAX_DIAS_ESTADIA - 1)} value={hasta || ''} onChange={(e) => e.target.value && onHasta(e.target.value)} />
              </label>
            )}
          </div>
        </>
      )}
      {valor && (
        <div className="dia-visita-elegido">
          {hastaValido
            ? `Su código servirá ${textoDias(valor, hasta)}. La invitación vence el ${fechaLarga(hasta)} a las 11:59 p. m.`
            : `Su código servirá solo el ${fechaLarga(valor)}.${onHasta ? ' La invitación vence ese día a las 11:59 p. m.' : ''}`}
        </div>
      )}
    </div>
  );
}

// En la lista de invitados: el día y el botón «Cambiar día».
export function DiaCorregible({ ruta, valor, valorHasta = null, alGuardar }) {
  const [editando, setEditando] = useState(false);
  const [dia, setDia] = useState(valor || hoyRD());
  const [hasta, setHasta] = useState(valorHasta ? String(valorHasta).slice(0, 10) : '');
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const fin = ultimoDia(valor, valorHasta);
  const paso = fin && fin < hoyRD();

  async function guardarDia() {
    setGuardando(true); setError(null);
    try {
      await api.put(ruta, { fecha_visita: dia, fecha_hasta: hasta && hasta > dia ? hasta : '' });
      setEditando(false);
      alGuardar?.();
    } catch (e) { setError(e.message); } finally { setGuardando(false); }
  }

  if (!editando) {
    return (
      <span className="dia-corregible">
        {valor
          ? <span className={paso ? 'badge rojo' : 'badge'}>📅 {paso ? `Era ${textoDias(valor, valorHasta)}: ya pasó` : (fin !== String(valor).slice(0, 10) ? textoDias(valor, valorHasta).replace(/^del /, 'Del ') : fechaLarga(valor))}</span>
          : <span className="badge">📅 Sin día fijo</span>}
        <button type="button" className="secundario chico" onClick={() => { setDia(paso || !valor ? hoyRD() : String(valor).slice(0, 10)); setHasta(paso ? '' : (valorHasta ? String(valorHasta).slice(0, 10) : '')); setEditando(true); }}>Cambiar día</button>
      </span>
    );
  }
  return (
    <div className="card" style={{ margin: '6px 0', padding: 10 }}>
      <ElegirDia valor={dia} onChange={setDia} titulo="¿Qué día viene ahora?" hasta={hasta} onHasta={setHasta} />
      <p className="descripcion" style={{ margin: '4px 0' }}>Después de cambiarlo, reenvíale el enlace por WhatsApp: la captura del día anterior ya no sirve.</p>
      {error && <p className="error">{error}</p>}
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" onClick={guardarDia} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar día'}</button>
        <button type="button" className="secundario" onClick={() => { setEditando(false); setError(null); }}>Cancelar</button>
      </div>
    </div>
  );
}
