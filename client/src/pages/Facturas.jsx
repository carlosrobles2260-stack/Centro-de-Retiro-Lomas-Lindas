import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { dinero, fecha, Badge } from '../lib/format.jsx';
import Paginacion from '../components/Paginacion.jsx';

export default function Facturas() {
  // Solo consulta (p. ej. la Directiva): sin crear, cobrar ni eliminar.
  const { puede } = useAuth();
  const escribe = puede('facturas', 'escribir');
  const [filas, setFilas] = useState([]);
  const [propietarios, setPropietarios] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtroEstado, setFiltroEstado] = useState('');
  const [modalNueva, setModalNueva] = useState(false);
  const [modalPago, setModalPago] = useState(null);
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(1);
  const [total, setTotal] = useState(0);
  const [verEliminadas, setVerEliminadas] = useState(0); // 0 = cerrado; cambia para recargar

  const cargar = useCallback(async () => {
    setCargando(true);
    const params = new URLSearchParams();
    if (filtroEstado) params.set('estado', filtroEstado);
    params.set('pagina', String(pagina));
    params.set('limite', '10');
    const r = await api.get('/facturas?' + params.toString());
    const lista = Array.isArray(r) ? r : (r.datos || []);
    setFilas(lista);
    setPaginas(Array.isArray(r) ? 1 : (r.paginas || 1));
    setTotal(Array.isArray(r) ? lista.length : (r.total || 0));
    setCargando(false);
  }, [filtroEstado, pagina]);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { setPagina(1); }, [filtroEstado]);
  useEffect(() => { api.get('/propietarios').then(setPropietarios).catch(() => {}); }, []);

  // Solo cuotas sin pagos (creadas por error). Se pide el motivo y queda en el
  // registro de «Cuotas eliminadas», porque borrar una cuota es dejar de cobrarla.
  async function eliminar(f) {
    const motivo = prompt(
      `Eliminar la cuota «${f.concepto}» de ${f.propietario_nombre || 'este propietario'} (${dinero(f.monto)}).\n\n`
      + 'Solo para cuotas creadas por error y sin pagos. Escribe el motivo (queda registrado):',
    );
    if (motivo === null) return;
    if (motivo.trim().length < 5) { alert('Escribe el motivo (al menos 5 letras), por ejemplo: «creada por error, duplicada».'); return; }
    try {
      await api.del(`/facturas/${f.id}`, { motivo: motivo.trim() });
      cargar();
      setVerEliminadas((v) => (v ? v + 1 : v)); // refresca el registro si está abierto
    } catch (e) {
      // Antes el rechazo del servidor no se mostraba y parecía que no pasaba nada.
      alert(e.message);
    }
  }

  return (
    <div>
      <div className="barra">
        <div>
          <h2>Facturas y cuotas</h2>
          <p className="descripcion">Cuotas de mantenimiento y cobros a los propietarios.</p>
        </div>
        {escribe && <button onClick={() => setModalNueva(true)}>+ Nueva factura</button>}
      </div>

      <div className="barra">
        <div className="filtros">
          <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
            <option value="">Estado: todos</option>
            <option value="pendiente">Pendiente</option>
            <option value="pagada">Pagada</option>
            <option value="vencida">Vencida</option>
          </select>
        </div>
      </div>

      <div>
        {cargando ? (
          <div className="cargando">Cargando...</div>
        ) : filas.length === 0 ? (
          <div className="vacio">No hay facturas registradas.</div>
        ) : (
          <div className="inc-lista">
            {filas.map((f) => {
              const pendiente = Math.max(0, Number(f.monto) * (1 - (Number(f.descuento_pct) || 0) / 100) - Number(f.pagado || 0));
              const abierta = f.estado !== 'pagada' && f.estado !== 'anulada';
              return (
                <article key={f.id} className="card inc-card">
                  <div className="inc-cab">
                    <span className="inc-tipo">{f.propietario_nombre}</span>
                    <span className="inc-badges"><Badge estado={f.estado} /></span>
                  </div>
                  {f.propiedad && <div className="inc-suave">{f.propiedad}</div>}
                  <div>{f.concepto}</div>
                  <div className="tarj-montos">
                    <span>Monto<strong>{dinero(f.monto)}</strong></span>
                    <span>Pagado<strong>{dinero(f.pagado)}</strong></span>
                    {abierta && <span className={pendiente > 0 ? 'debe' : ''}>Pendiente<strong>{dinero(pendiente)}</strong></span>}
                  </div>
                  {Number(f.descuento_pct) > 0 && (
                    <div className="inc-meta" style={{ color: 'var(--verde)' }}>
                      <span>−{f.descuento_pct}% de descuento{f.descuento_por_nombre ? ` · autorizó ${f.descuento_por_nombre}` : ''}{f.descuento_en ? ` (${fecha(f.descuento_en)})` : ''}</span>
                      {f.descuento_motivo && <span style={{ fontStyle: 'italic' }}>«{f.descuento_motivo}»</span>}
                    </div>
                  )}
                  <div className="inc-meta">
                    <span>📅 Emitida: {fecha(f.fecha_emision)} · Vence: {f.fecha_vencimiento ? fecha(f.fecha_vencimiento) : '—'}</span>
                  </div>
                  {escribe && <div className="inc-acc">
                    {abierta && <button onClick={() => setModalPago(f)}>Registrar pago</button>}
                    {/* Con pagos no se puede borrar (se perdería el historial de cobros). */}
                    {Number(f.pagado) > 0.001
                      ? <span className="nota-chica">Tiene pagos: no se puede eliminar</span>
                      : <button className="peligro" onClick={() => eliminar(f)}>Eliminar</button>}
                  </div>}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {!cargando && <Paginacion pagina={pagina} paginas={paginas} total={total} etiqueta="factura" onCambio={setPagina} />}

      <details className="cuotas-eliminadas" onToggle={(e) => setVerEliminadas(e.currentTarget.open ? Date.now() : 0)}>
        <summary>🗂️ Cuotas eliminadas por error (registro)</summary>
        {verEliminadas ? <RegistroEliminadas clave={verEliminadas} /> : null}
      </details>

      {modalNueva && (
        <ModalNuevaFactura
          propietarios={propietarios}
          onCerrar={() => setModalNueva(false)}
          onGuardado={() => { setModalNueva(false); cargar(); }}
        />
      )}
      {modalPago && (
        <ModalPago
          factura={modalPago}
          onCerrar={() => setModalPago(null)}
          onGuardado={() => { setModalPago(null); cargar(); }}
        />
      )}
    </div>
  );
}

function ModalNuevaFactura({ propietarios, onCerrar, onGuardado }) {
  const [datos, setDatos] = useState({ propietario_id: '', concepto: 'Cuota de mantenimiento mensual', monto: '', fecha_vencimiento: '' });
  const [error, setError] = useState(null);

  async function enviar(e) {
    e.preventDefault();
    try {
      await api.post('/facturas', datos);
      onGuardado();
    } catch (e) { setError(e.message); }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h3>Nueva factura</h3>
        <div className="campo">
          <label>Propietario *</label>
          <select value={datos.propietario_id} required onChange={(e) => setDatos((d) => ({ ...d, propietario_id: e.target.value }))}>
            <option value="">Seleccionar...</option>
            {propietarios.map((p) => <option key={p.id} value={p.id}>{p.nombre} {p.propiedad ? `· ${p.propiedad}` : ''}</option>)}
          </select>
        </div>
        <div className="campo">
          <label>Concepto *</label>
          <input value={datos.concepto} required onChange={(e) => setDatos((d) => ({ ...d, concepto: e.target.value }))} />
        </div>
        <div className="fila">
          <div className="campo">
            <label>Monto *</label>
            <input type="number" step="any" value={datos.monto} required onChange={(e) => setDatos((d) => ({ ...d, monto: e.target.value }))} />
          </div>
          <div className="campo">
            <label>Fecha de vencimiento</label>
            <input type="date" value={datos.fecha_vencimiento} onChange={(e) => setDatos((d) => ({ ...d, fecha_vencimiento: e.target.value }))} />
          </div>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit">Guardar</button>
        </div>
      </form>
    </div>
  );
}

function ModalPago({ factura, onCerrar, onGuardado }) {
  const descuento = Number(factura.descuento_pct) || 0;
  const saldo = (factura.monto || 0) * (1 - descuento / 100) - (factura.pagado || 0);
  const [datos, setDatos] = useState({ monto: saldo > 0 ? saldo.toFixed(2) : '', metodo: 'efectivo', referencia: '' });
  const [error, setError] = useState(null);

  async function enviar(e) {
    e.preventDefault();
    try {
      // El abono se aplica a la cuota más antigua del propietario (regla FIFO).
      await api.post('/cuentas-por-cobrar/abono', { propietario_id: factura.propietario_id, monto: Number(datos.monto), metodo: datos.metodo, referencia: datos.referencia });
      onGuardado();
    } catch (e) { setError(e.message); }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h3>Registrar pago</h3>
        <p className="descripcion">
          {factura.propietario_nombre}<br />
          El abono se aplica a la <strong>cuota más antigua</strong> pendiente del propietario.
        </p>
        <div className="fila">
          <div className="campo">
            <label>Monto *</label>
            <input type="number" step="any" value={datos.monto} required onChange={(e) => setDatos((d) => ({ ...d, monto: e.target.value }))} />
          </div>
          <div className="campo">
            <label>Método</label>
            <select value={datos.metodo} onChange={(e) => setDatos((d) => ({ ...d, metodo: e.target.value }))}>
              <option value="efectivo">Efectivo</option>
              <option value="transferencia">Transferencia</option>
              <option value="tarjeta">Tarjeta</option>
              <option value="cheque">Cheque</option>
            </select>
          </div>
        </div>
        <div className="campo">
          <label>Referencia</label>
          <input value={datos.referencia} onChange={(e) => setDatos((d) => ({ ...d, referencia: e.target.value }))} />
        </div>
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit">Registrar pago</button>
        </div>
      </form>
    </div>
  );
}

// Registro de cuotas eliminadas: qué se borró, de quién, quién lo hizo y por qué.
function RegistroEliminadas({ clave }) {
  const [filas, setFilas] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api.get('/facturas/eliminadas').then(setFilas).catch((e) => setError(e.message));
  }, [clave]);
  if (error) return <p className="error">{error}</p>;
  if (!filas) return <div className="cargando">Cargando…</div>;
  if (!filas.length) return <p className="descripcion">No se ha eliminado ninguna cuota.</p>;
  return (
    <div className="tabla-wrap">
      {/* tabla-resp: en el celular cada fila se ve como una tarjeta. */}
      <table className="tabla-resp">
        <thead>
          <tr><th>Propietario</th><th>Cuota</th><th>Monto</th><th>Motivo</th><th>Eliminada</th><th>Por</th></tr>
        </thead>
        <tbody>
          {filas.map((r) => (
            <tr key={r.id}>
              <td data-label="Propietario">{r.propietario_nombre || '—'}{r.carnet ? ` · Carnet ${r.carnet}` : ''}</td>
              <td data-label="Cuota">{r.concepto}{r.fecha_emision ? ` (${fecha(r.fecha_emision)})` : ''}</td>
              <td data-label="Monto">{dinero(r.monto)}</td>
              <td data-label="Motivo">{r.motivo}</td>
              <td data-label="Eliminada">{fecha(r.eliminado_en)}</td>
              <td data-label="Por">{r.eliminado_por_nombre || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
