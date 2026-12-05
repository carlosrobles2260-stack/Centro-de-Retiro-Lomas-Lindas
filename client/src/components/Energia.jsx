import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Estado de la energía del proyecto (circuito de Edesur). Lo actualizan la
// garita y la oficina; los residentes además guardan el NIC de su propiedad
// (una sola vez) para consultar su suministro con Edesur en un toque.
const ESTADOS = {
  normal: { icono: '🟢', texto: 'Servicio normal', clase: 'en-normal' },
  averia: { icono: '🔴', texto: 'Avería en el circuito', clase: 'en-averia' },
  mantenimiento: { icono: '🟡', texto: 'Mantenimiento programado', clase: 'en-mant' },
  gestion: { icono: '🟠', texto: 'Gestión de energía (apagones por déficit)', clase: 'en-gestion' },
};
const EDESUR_TEL = '8096839393';
// Llamada que marca sola el menú: cada coma es ~2 s de pausa. Espera el
// saludo (~8 s), marca la opción 2 (estado del circuito), espera (~6 s) y
// marca el NIC seguido de #. El % 23 es el «#» codificado en el enlace.
const PAUSA_SALUDO = ',,,,';
const PAUSA_NIC = ',,,';
const llamadaConNic = (nic) => `tel:${EDESUR_TEL}${PAUSA_SALUDO}2${PAUSA_NIC}${String(nic).replace(/\D/g, '')}%23`;
const EDESUR_WA = '18097479393';
const EDESUR_CIRCUITO = 'https://www.edesur.com.do/servicios/consulta-de-estado-del-circuito/';
const EDESUR_OV = 'https://ov.edesur.com.do/login';

function haceCuanto(iso) {
  if (!iso) return '';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(iso).toLocaleDateString('es-DO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export default function Energia({ residente = false }) {
  const [d, setD] = useState(null);
  const [editando, setEditando] = useState(false);
  const cargar = () => api.get('/energia').then(setD).catch(() => setD(false));
  useEffect(() => { cargar(); }, []);
  if (!d) return null;
  const e = ESTADOS[d.estado] || ESTADOS.normal;

  return (
    <section className={`card energia ${e.clase}`}>
      <div className="energia-cab">
        <span>⚡ Energía · Circuito <strong>{d.circuito}</strong> (Edesur)</span>
        {d.puede_cambiar && !editando && <button className="secundario chico" onClick={() => setEditando(true)}>Cambiar estado</button>}
      </div>
      <div className="energia-estado">
        <span className="energia-icono" aria-hidden="true">{e.icono}</span>
        <div>
          <strong>{e.texto}</strong>
          {d.horario && <div className="energia-horario">🕒 {d.horario}</div>}
          {d.nota && <div className="energia-nota">{d.nota}</div>}
          {d.actualizado_en && <div className="energia-act">Actualizado {haceCuanto(d.actualizado_en)}{d.actualizado_por ? ` por ${d.actualizado_por}` : ''}</div>}
        </div>
      </div>

      {editando && <FormEstado d={d} onListo={() => { setEditando(false); cargar(); }} onCancelar={() => setEditando(false)} />}

      {residente
        ? <MiSuministro nic={d.nic} circuito={d.circuito} onGuardado={cargar} />
        : (
          <div className="energia-botones">
            <a className="boton-sec" href={`tel:${EDESUR_TEL}`}>📞 Llamar a Edesur</a>
            <a className="boton-sec" href={EDESUR_CIRCUITO} target="_blank" rel="noreferrer">Mantenimientos</a>
          </div>
        )}

      {d.historial?.length > 0 && !residente && (
        <details className="energia-hist">
          <summary>Últimos cambios</summary>
          <ul>
            {d.historial.map((h, i) => (
              <li key={i}>{(ESTADOS[h.estado] || ESTADOS.normal).icono} {(ESTADOS[h.estado] || ESTADOS.normal).texto}
                {h.horario ? ` · ${h.horario}` : ''} — {haceCuanto(h.fecha)}{h.registrado_por_nombre ? `, ${h.registrado_por_nombre}` : ''}</li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

// Garita y oficina: cambiar el estado del circuito.
function FormEstado({ d, onListo, onCancelar }) {
  const [f, setF] = useState({ estado: d.estado, horario: d.horario || '', nota: d.nota || '', circuito: d.circuito || '' });
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  async function guardar(ev) {
    ev.preventDefault(); setGuardando(true); setError(null);
    try { await api.put('/energia', f); onListo(); } catch (e) { setError(e.message); setGuardando(false); }
  }
  return (
    <form className="energia-form" onSubmit={guardar}>
      <div className="energia-opciones">
        {Object.entries(ESTADOS).map(([k, v]) => (
          <label key={k} className={f.estado === k ? 'activo' : ''}>
            <input type="radio" name="estado" value={k} checked={f.estado === k} onChange={() => setF({ ...f, estado: k })} />
            {v.icono} {v.texto}
          </label>
        ))}
      </div>
      {f.estado !== 'normal' && (
        <div className="campo"><label>Horario (opcional)</label>
          <input value={f.horario} placeholder="Ej.: hoy de 8:00 a. m. a 4:00 p. m." onChange={(e) => setF({ ...f, horario: e.target.value })} /></div>
      )}
      <div className="campo"><label>Nota (opcional)</label>
        <input value={f.nota} placeholder="Ej.: Edesur estima regreso a las 3:00 p. m." onChange={(e) => setF({ ...f, nota: e.target.value })} /></div>
      {d.puede_cambiar_circuito && (
        <div className="campo"><label>Circuito de Edesur</label>
          <input value={f.circuito} placeholder="CSAT101D" onChange={(e) => setF({ ...f, circuito: e.target.value })} /></div>
      )}
      {error && <p className="error">{error}</p>}
      <div className="energia-botones">
        <button type="button" className="secundario" onClick={onCancelar}>Cancelar</button>
        <button type="submit" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar estado'}</button>
      </div>
    </form>
  );
}

// Residente: su NIC (se guarda una vez) y consulta directa a Edesur.
function MiSuministro({ nic, circuito, onGuardado }) {
  // Plegado por defecto: una línea que se abre al tocarla.
  const [abierto, setAbierto] = useState(false);
  const [editar, setEditar] = useState(!nic);
  const [valor, setValor] = useState(nic || '');
  const [error, setError] = useState(null);
  const [copiado, setCopiado] = useState(false);
  useEffect(() => { setValor(nic || ''); setEditar(!nic); }, [nic]);

  async function guardar(ev) {
    ev.preventDefault(); setError(null);
    try { await api.put('/energia/mi-nic', { nic: valor }); setEditar(false); onGuardado(); } catch (e) { setError(e.message); }
  }
  function copiar() {
    try { navigator.clipboard.writeText(nic); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { /* */ }
  }
  const mensaje = `Hola, quiero consultar el estado del suministro de mi contrato (NIC) ${nic}. Circuito ${circuito}, Lomas Lindas, Pedro Brand.`;

  return (
    <div className="energia-mio">
      <button type="button" className="energia-mio-tit" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
        <span style={{ whiteSpace: 'nowrap' }}>Mi suministro</span>
        <span className="energia-mio-flecha">{abierto ? '▲' : (nic ? 'Consultar mi luz ▼' : 'Agregar mi NIC ▼')}</span>
      </button>
      {!abierto ? null : editar ? (
        <form onSubmit={guardar}>
          <p className="energia-ayuda">Escribe una sola vez el número de contrato (NIC) de tu casa. Está en tu factura de Edesur.</p>
          <div className="energia-nic-fila">
            <input inputMode="numeric" value={valor} placeholder="Número de contrato (NIC)" onChange={(e) => setValor(e.target.value)} />
            <button type="submit">Guardar</button>
          </div>
          {error && <p className="error">{error}</p>}
          {nic && <button type="button" className="enlace" onClick={() => setEditar(false)}>Cancelar</button>}
        </form>
      ) : (
        <>
          <div className="energia-nic">
            NIC <strong>{nic}</strong>
            <button type="button" className="enlace" onClick={copiar}>{copiado ? '✓ Copiado' : 'Copiar'}</button>
            <button type="button" className="enlace" onClick={() => setEditar(true)}>Cambiar</button>
          </div>
          <a className="boton-consulta" href={llamadaConNic(nic)}>
            📞 Consultar mi luz
            <span>Llama a Edesur y marca solo la opción 2 y tu NIC</span>
          </a>
          <div className="energia-botones">
            <a className="boton-wa" href={`https://wa.me/${EDESUR_WA}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noreferrer">WhatsApp Edesur</a>
            <a className="boton-sec" href={EDESUR_OV} target="_blank" rel="noreferrer">Oficina Virtual</a>
          </div>
          <p className="energia-ayuda">¿Tu teléfono no marca solo? Marca la opción 2 y tu NIC.</p>
        </>
      )}
    </div>
  );
}
