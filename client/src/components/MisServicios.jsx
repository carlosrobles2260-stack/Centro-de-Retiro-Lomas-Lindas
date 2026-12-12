// Recordatorios de pago de servicios (luz, agua, internet, teléfono…).
// El residente registra los de su casa; la oficina, los de la asociación.
// Avisos: 3 días antes y el día de pago, salvo que el mes esté marcado como pagado.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { dinero } from '../lib/format.jsx';

export const SERVICIOS = {
  luz: { t: 'Luz', i: '💡', ej: 'Edesur', fija: 'Edesur' }, // en Lomas Lindas la luz es siempre Edesur
  // El agua es siempre la CAASD, con dos tipos de contrato (7-dic-2026).
  agua: { t: 'Agua', i: '🚰', ej: 'CAASD', fija: 'CAASD', tipos: ['Acueducto', 'Pozo'] },
  // Internet, teléfono y cable: se escoge de la lista (o «Otra» y se escribe).
  internet: { t: 'Internet', i: '🌐', ej: 'Claro, Altice', opciones: ['Claro', 'Altice', 'Viva', 'EMASH'] },
  // Teléfono y cable también de una lista (7-dic-2026); «Otra» deja escribirla.
  telefono: { t: 'Teléfono', i: '📞', ej: 'Claro, Altice', opciones: ['Claro', 'Altice', 'Viva'] },
  cable: { t: 'Cable / TV', i: '📺', ej: 'Claro TV, Sky', opciones: ['Claro TV', 'Altice TV', 'Sky', 'Aster'] },
  otro: { t: 'Otro', i: '📄', ej: 'Gas, seguridad privada…' },
};
const dos = (n) => String(n).padStart(2, '0');
// Tipo de contrato guardado en la empresa: «CAASD · Pozo» → «Pozo».
const tipoDe = (sv, empresa) => (sv?.tipos || []).find((t) => String(empresa || '').toLowerCase().includes(t.toLowerCase())) || '';

// Situación del mes actual: pagado, cuántos días faltan o hace cuánto venció.
function situacion(s) {
  const hoy = new Date(); hoy.setHours(12, 0, 0, 0);
  const mes = `${hoy.getFullYear()}-${dos(hoy.getMonth() + 1)}`;
  if (s.ultimo_pagado === mes) return { c: 'verde', t: '✅ Pagado este mes' };
  const ultimo = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
  const venc = new Date(hoy.getFullYear(), hoy.getMonth(), Math.min(s.dia_pago, ultimo), 12);
  const d = Math.round((venc - hoy) / 86400000);
  if (d === 0) return { c: 'rojo', t: 'Vence hoy' };
  if (d < 0) return { c: 'rojo', t: `Venció hace ${-d} día${d === -1 ? '' : 's'}` };
  if (d <= 3) return { c: 'amarillo', t: `Vence en ${d} día${d === 1 ? '' : 's'}` };
  return { c: 'gris', t: `Vence el ${venc.getDate()}` };
}

function Formulario({ inicial, alGuardar, alCerrar, asociacion }) {
  const [f, setF] = useState(() => ({ servicio: 'luz', empresa: '', contrato: '', dia_pago: '', monto: '', ...inicial }));
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const sv = SERVICIOS[f.servicio];
  // «Otra» compañía (no está en la lista): se escribe a mano.
  const [otra, setOtra] = useState(() => !!(sv?.opciones && inicial?.empresa && !sv.opciones.includes(inicial.empresa)));
  const cambia = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  // Al cambiar de servicio, la empresa del anterior ya no aplica.
  const cambiaServicio = (e) => { setOtra(false); setF((x) => ({ ...x, servicio: e.target.value, empresa: '' })); };

  async function guardar(e) {
    e.preventDefault(); setError(null); setGuardando(true);
    try {
      if (f.id) await api.put(`/servicios/${f.id}`, f);
      else await api.post('/servicios', f);
      alGuardar();
    } catch (err) { setError(err.message); } finally { setGuardando(false); }
  }
  async function eliminar() {
    if (!window.confirm('¿Quitar este servicio? Dejarás de recibir sus recordatorios.')) return;
    try { await api.del(`/servicios/${f.id}`); alGuardar(); } catch (err) { setError(err.message); }
  }

  return (
    <div className="modal-fondo" onClick={alCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{f.id ? 'Editar servicio' : 'Agregar servicio'}</h3>
        <div className="campo"><label>Servicio</label>
          <select value={f.servicio} onChange={cambiaServicio}>
            {Object.entries(SERVICIOS).map(([k, v]) => <option key={k} value={k}>{v.i} {v.t}</option>)}
          </select>
        </div>
        <div className="campo"><label>Empresa</label>
          {sv?.fija && <input value={sv.fija} readOnly aria-readonly="true" className="campo-fijo" />}
          {sv?.opciones && (
            <select value={otra ? '__otra' : (f.empresa || '')} onChange={(e) => {
              const v = e.target.value;
              setOtra(v === '__otra');
              setF((x) => ({ ...x, empresa: v === '__otra' ? '' : v }));
            }} required>
              <option value="" disabled>Escoge la compañía…</option>
              {sv.opciones.map((o) => <option key={o} value={o}>{o}</option>)}
              <option value="__otra">Otra (escribirla)</option>
            </select>
          )}
          {!sv?.fija && (!sv?.opciones || otra) && (
            <input value={f.empresa || ''} onChange={cambia('empresa')} placeholder={`Ej.: ${sv?.ej || ''}`} maxLength={80} required={!!otra} style={otra ? { marginTop: 8 } : undefined} />
          )}
        </div>
        {sv?.tipos && (
          <div className="campo"><label>Tipo de contrato *</label>
            <select value={tipoDe(sv, f.empresa)} onChange={(e) => setF((x) => ({ ...x, empresa: `${sv.fija} · ${e.target.value}` }))} required>
              <option value="" disabled>Escoge: {sv.tipos.join(' o ')}</option>
              {sv.tipos.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        )}
        <div className="campo"><label>N.º de contrato o cuenta (opcional)</label><input value={f.contrato || ''} onChange={cambia('contrato')} maxLength={40} /></div>
        <div className="fila">
          <div className="campo"><label>Día de pago *</label><input type="number" inputMode="numeric" min={1} max={31} value={f.dia_pago} onChange={cambia('dia_pago')} placeholder="1 a 31" required /></div>
          <div className="campo"><label>Monto aproximado (RD$)</label><input type="number" inputMode="decimal" min={0} step="0.01" value={f.monto ?? ''} onChange={cambia('monto')} placeholder="Opcional" /></div>
        </div>
        <p className="descripcion" style={{ marginTop: 0 }}>🔔 {asociacion ? 'La oficina recibe' : 'Recibirás'} un aviso 3 días antes y el día de pago. Al marcarlo como pagado, no llegan más avisos ese mes.</p>
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          {f.id && <button type="button" className="secundario ag-eliminar" onClick={eliminar}>Quitar</button>}
          <button type="button" className="secundario" onClick={alCerrar}>Cancelar</button>
          <button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}

export default function MisServicios({ asociacion = false }) {
  const [lista, setLista] = useState(null);
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState(null);

  const cargar = () => api.get('/servicios').then(setLista).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);

  async function pagado(s, deshacer) {
    try { await api.post(`/servicios/${s.id}/pagado`, { deshacer }); cargar(); } catch (e) { setError(e.message); }
  }

  return (
    <div className="servicios">
      <p className="descripcion">
        {asociacion
          ? 'Servicios que paga la asociación. La oficina recibe un aviso 3 días antes y el día de pago de cada uno.'
          : 'Anota la luz, el agua, el internet y otros servicios de tu casa. Te avisamos 3 días antes y el día de pago.'}
      </p>
      {error && <p className="error">{error}</p>}
      {!lista ? <div className="cargando">Cargando…</div> : (
        <>
          {lista.length === 0 && <div className="card"><p className="descripcion" style={{ margin: 0 }}>Aún no hay servicios registrados.</p></div>}
          {lista.map((s) => {
            const sv = SERVICIOS[s.servicio] || SERVICIOS.otro;
            const st = situacion(s);
            return (
              <div key={s.id} className="card sv-item">
                <span className="sv-ic" aria-hidden="true">{sv.i}</span>
                <div className="sv-info">
                  <strong>{sv.t}{(s.empresa || sv.fija) ? ` · ${s.servicio === 'luz' ? sv.fija : (s.empresa || sv.fija)}` : ''}</strong>
                  <div className="ag-meta">Día de pago: {s.dia_pago}{s.monto != null ? ` · ${dinero(s.monto)}` : ''}{s.contrato ? ` · Contrato ${s.contrato}` : ''}</div>
                  <div className="sv-acciones">
                    <span className={`badge ${st.c}`}>{st.t}</span>
                    {st.c === 'verde'
                      ? <button type="button" className="av-link" onClick={() => pagado(s, true)}>Deshacer</button>
                      : <button type="button" className="sv-pagar" onClick={() => pagado(s, false)}>Marcar pagado</button>}
                    <button type="button" className="av-link" onClick={() => setEditando(s)}>✏️ Editar</button>
                  </div>
                </div>
              </div>
            );
          })}
          <button type="button" className="sv-agregar" onClick={() => setEditando({})}>+ Agregar servicio</button>
        </>
      )}
      {editando && <Formulario asociacion={asociacion} inicial={editando} alCerrar={() => setEditando(null)} alGuardar={() => { setEditando(null); cargar(); }} />}
    </div>
  );
}
