// Día de la visita del invitado (v115). Su QR es FIJO y vale solo ese día:
// así puede hacerle captura y entrar sin internet. Se elige al invitar y se
// puede cambiar después («Cambiar día»).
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

// Botones «Hoy» / «Mañana» / «Otro día» (calendario).
export function ElegirDia({ valor, onChange, titulo = '¿Qué día viene?' }) {
  const hoy = hoyRD(), manana = masDias(hoy, 1);
  const [otro, setOtro] = useState(valor && valor !== hoy && valor !== manana);
  return (
    <div className="dia-visita">
      <span>📅 {titulo}</span>
      <div className="dia-visita-opciones">
        <button type="button" className={!otro && valor === hoy ? '' : 'secundario'} onClick={() => { setOtro(false); onChange(hoy); }}>Hoy</button>
        <button type="button" className={!otro && valor === manana ? '' : 'secundario'} onClick={() => { setOtro(false); onChange(manana); }}>Mañana</button>
        <button type="button" className={otro ? '' : 'secundario'} onClick={() => setOtro(true)}>Otro día</button>
        {otro && <input type="date" aria-label="Día de la visita" min={hoy} max={masDias(hoy, 90)} value={valor || ''} onChange={(e) => e.target.value && onChange(e.target.value)} />}
      </div>
      {valor && <div className="dia-visita-elegido">Su código servirá solo el {fechaLarga(valor)}.</div>}
    </div>
  );
}

// En la lista de invitados: el día y el botón «Cambiar día».
export function DiaCorregible({ ruta, valor, alGuardar }) {
  const [editando, setEditando] = useState(false);
  const [dia, setDia] = useState(valor || hoyRD());
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const paso = valor && String(valor).slice(0, 10) < hoyRD();

  async function guardarDia() {
    setGuardando(true); setError(null);
    try {
      await api.put(ruta, { fecha_visita: dia });
      setEditando(false);
      alGuardar?.();
    } catch (e) { setError(e.message); } finally { setGuardando(false); }
  }

  if (!editando) {
    return (
      <span className="dia-corregible">
        {valor
          ? <span className={paso ? 'badge rojo' : 'badge'}>📅 {paso ? `Era el ${fechaLarga(valor)}: ya pasó` : fechaLarga(valor)}</span>
          : <span className="badge">📅 Sin día fijo</span>}
        <button type="button" className="secundario chico" onClick={() => { setDia(paso || !valor ? hoyRD() : String(valor).slice(0, 10)); setEditando(true); }}>Cambiar día</button>
      </span>
    );
  }
  return (
    <div className="card" style={{ margin: '6px 0', padding: 10 }}>
      <ElegirDia valor={dia} onChange={setDia} titulo="¿Qué día viene ahora?" />
      <p className="descripcion" style={{ margin: '4px 0' }}>Después de cambiarlo, reenvíale el enlace por WhatsApp: la captura del día anterior ya no sirve.</p>
      {error && <p className="error">{error}</p>}
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" onClick={guardarDia} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar día'}</button>
        <button type="button" className="secundario" onClick={() => { setEditando(false); setError(null); }}>Cancelar</button>
      </div>
    </div>
  );
}
