import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { api } from '../lib/api.js';
import { fechaHora } from '../lib/format.jsx';
import VisitasHoy from '../components/VisitasHoy.jsx';

const ABRIR_SALIDA = [
  { valor: '1', label: 'Sí, abre también al salir' },
  { valor: '0', label: 'No, solo al entrar' },
];
const MODOS = [
  { valor: 'directo', label: 'Directo (el servidor contacta el relé por una URL)' },
  { valor: 'local', label: 'Local con puente en la caseta (recomendado, sin nube)' },
];
const TIPO = { propietario: 'Propietario', inquilino: 'Inquilino', visitante: 'Visitante', empleado: 'Empleado', acompanantes: 'Acompañantes de' };

// Configuración del acceso por QR y la barrera del portón + bitácora de accesos.
// Cómo se registró el movimiento (columna «Barrera»).
const BARRERA = { manual: 'Marcado a mano (sin abrir)', con_otro: 'En el carro de otro invitado' };
// Salida que puso el sistema al vencer la invitación (la garita no la marcó):
// ver salidaAutomatica.js. 'auto24' es el nombre de la primera versión.
const AUTOS = ['auto', 'auto24'];

export default function ControlAcceso() {
  const { usuario } = useAuth();
  const esOficina = ['admin', 'administracion'].includes(usuario?.rol);
  const [cfg, setCfg] = useState(null);
  const [puente, setPuente] = useState(null);
  const [bitacora, setBitacora] = useState([]);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [probando, setProbando] = useState(null); // punto que se está probando

  const cargarBitacora = useCallback(() => {
    api.get('/acceso/bitacora').then(setBitacora).catch(() => {});
  }, []);

  const cargarPuente = useCallback(() => {
    api.get('/acceso/puente').then(setPuente).catch(() => {});
  }, []);

  useEffect(() => {
    api.get('/configuracion').then((c) => setCfg({
      acceso_barrera_modo: c.acceso_barrera_modo || 'directo',
      acceso_rele_url: c.acceso_rele_url || '',
      acceso_token_ttl: c.acceso_token_ttl || '45',
      acceso_abrir_en_salida: c.acceso_abrir_en_salida ?? '1',
      acceso_pulso_ms: c.acceso_pulso_ms || '1200',
    })).catch((e) => setError(e.message));
    cargarBitacora();
    cargarPuente();
  }, [cargarBitacora, cargarPuente]);

  // Mientras el modo es local, refresca el estado del puente cada 5s.
  useEffect(() => {
    if (cfg?.acceso_barrera_modo !== 'local') return;
    const t = setInterval(cargarPuente, 5000);
    return () => clearInterval(t);
  }, [cfg?.acceso_barrera_modo, cargarPuente]);

  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }));

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true); setError(null); setMsg(null);
    try {
      await api.put('/configuracion', {
        acceso_barrera_modo: String(cfg.acceso_barrera_modo || 'directo'),
        acceso_rele_url: String(cfg.acceso_rele_url || '').trim(),
        acceso_token_ttl: String(cfg.acceso_token_ttl || '45'),
        acceso_abrir_en_salida: String(cfg.acceso_abrir_en_salida || '1'),
        acceso_pulso_ms: String(cfg.acceso_pulso_ms || '1200'),
      });
      setMsg('Configuración guardada.');
      cargarPuente();
    } catch (err) { setError(err.message); }
    finally { setGuardando(false); }
  }

  async function probar(punto) {
    setProbando(punto); setError(null); setMsg(null);
    try {
      const r = await api.post('/acceso/probar-barrera', { punto });
      const txt = {
        abierta: '✅ La barrera recibió la señal (abierta).',
        encolada: `✅ Orden enviada al puente para el brazo "${punto}". Debe abrir en 1-2 segundos.`,
        no_configurada: 'No hay URL de relé configurada todavía.',
        omitida: 'Señal omitida.',
        error: '⚠️ No se pudo contactar el relé. Revisa la conexión.',
      }[r.barrera] || `Respuesta: ${r.barrera}`;
      setMsg(txt);
    } catch (err) { setError(err.message); }
    finally { setProbando(null); }
  }

  const PUNTO_LABEL = { entrada: 'Entrada', salida: 'Salida', propietarios: 'Propietarios' };

  async function regenerarToken() {
    if (!confirm('¿Generar un token nuevo para el puente? El puente actual dejará de funcionar hasta que lo actualices con el nuevo token.')) return;
    setError(null); setMsg(null);
    try {
      await api.post('/acceso/regenerar-token-puente', {});
      cargarPuente();
      setMsg('Token regenerado. Actualízalo en el puente de la caseta.');
    } catch (err) { setError(err.message); }
  }

  function copiar(txt) {
    try { navigator.clipboard.writeText(txt); setMsg('Copiado al portapapeles.'); } catch { /* ignore */ }
  }

  if (error && !cfg) return <p className="error">{error}</p>;
  if (!cfg) return <div className="cargando">Cargando...</div>;

  const esLocal = cfg.acceso_barrera_modo === 'local';

  return (
    <div>
      <div className="barra">
        <div>
          <h2>Control de acceso (QR y barrera)</h2>
          <p className="descripcion">Acceso al proyecto por QR dinámico con antipassback. Aquí se configura cómo se abre la barrera del portón.</p>
        </div>
      </div>

      {msg && <p className="ok-msg" style={{ marginBottom: 12 }}>{msg}</p>}
      {error && <p className="error">{error}</p>}

      <form className="card" style={{ marginBottom: 18 }} onSubmit={guardar}>
        <div className="campo">
          <label>¿Cómo se abre la barrera?</label>
          <select value={cfg.acceso_barrera_modo} onChange={(e) => set('acceso_barrera_modo', e.target.value)}>
            {MODOS.map((o) => <option key={o.valor} value={o.valor}>{o.label}</option>)}
          </select>
        </div>

        {esLocal ? (
          <div className="card" style={{ background: 'var(--fondo-suave, #f6f8fb)', marginBottom: 14 }}>
            <h4 style={{ margin: '0 0 8px' }}>Puente de la caseta</h4>
            <p style={{ fontSize: 14, color: 'var(--texto-suave)', marginTop: 0 }}>
              Un pequeño programa corre en la caseta (un teléfono Android con Termux, Raspberry Pi o
              mini-PC), consulta al servidor y le da el pulso al relé del brazo que corresponda. Hay un
              relé (Sonoff) por brazo: <b>Entrada</b>, <b>Salida</b> y <b>Propietarios</b>. Las IP de los
              relés se configuran en el puente, no aquí.
            </p>
            <div className="campo">
              <label>Estado del puente</label>
              <div>
                {puente?.conectado
                  ? <span className="badge verde">● Conectado{puente.hace_segundos != null ? ` (hace ${puente.hace_segundos}s)` : ''}</span>
                  : <span className="badge gris">○ Sin conexión{puente?.hace_segundos != null ? ` (último contacto hace ${puente.hace_segundos}s)` : ' (aún no se ha conectado)'}</span>}
              </div>
            </div>
            <div className="campo">
              <label>Token del puente (cópialo al archivo .env del puente)</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <code style={{ background: '#fff', padding: '6px 10px', borderRadius: 6, border: '1px solid var(--borde, #ddd)', wordBreak: 'break-all' }}>{puente?.token || '—'}</code>
                <button type="button" className="secundario chico" onClick={() => copiar(puente?.token || '')}>Copiar</button>
                <button type="button" className="secundario chico" onClick={regenerarToken}>Regenerar</button>
              </div>
            </div>
            <div className="campo">
              <label>Duración del pulso del relé (milisegundos)</label>
              <input type="number" min="300" max="5000" value={cfg.acceso_pulso_ms} onChange={(e) => set('acceso_pulso_ms', e.target.value)} />
              <div style={{ fontSize: 13, color: 'var(--texto-suave)', marginTop: 4 }}>Lo ideal es configurarlo en el propio Sonoff (PulseTime). Este valor es de referencia para el puente.</div>
            </div>
          </div>
        ) : (
          <div className="campo">
            <label>URL del relé / controlador de la barrera</label>
            <input value={cfg.acceso_rele_url} placeholder="https://… (vacío = no abre nada todavía)" onChange={(e) => set('acceso_rele_url', e.target.value)} />
            <div style={{ fontSize: 14, color: 'var(--texto-suave)', marginTop: 4 }}>El sistema hace un POST a esta URL cuando un acceso es válido. Úsalo solo si el relé es alcanzable desde internet.</div>
          </div>
        )}

        <div className="fila">
          <div className="campo"><label>Validez del pase QR (segundos)</label><input type="number" min="10" max="300" value={cfg.acceso_token_ttl} onChange={(e) => set('acceso_token_ttl', e.target.value)} /></div>
          <div className="campo"><label>¿Abrir la barrera también al salir?</label>
            <select value={cfg.acceso_abrir_en_salida} onChange={(e) => set('acceso_abrir_en_salida', e.target.value)}>
              {ABRIR_SALIDA.map((o) => <option key={o.valor} value={o.valor}>{o.label}</option>)}
            </select>
          </div>
        </div>
        <div className="pie-modal" style={{ justifyContent: 'flex-start' }}>
          {esOficina && <button type="submit" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>}
        </div>
        <div style={{ marginTop: 12 }}>
          <div style={{ color: 'var(--texto-suave)', fontSize: 14, marginBottom: 6 }}>Probar brazo (abre la barrera una vez):</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8 }}>
            {(puente?.puntos || ['entrada', 'salida', 'propietarios']).map((p) => (
              <button key={p} type="button" className="secundario" onClick={() => probar(p)} disabled={!!probando}>
                {probando === p ? 'Enviando...' : (PUNTO_LABEL[p] || p)}
              </button>
            ))}
          </div>
        </div>
      </form>

      <VisitasHoy />

      <div className="barra">
        <h3 style={{ margin: 0 }}>Bitácora de accesos</h3>
        <button className="secundario" onClick={cargarBitacora}>Actualizar</button>
      </div>
      <div className="tabla-wrap">
        {bitacora.length === 0 ? (
          <div className="vacio">Aún no hay accesos registrados.</div>
        ) : (
          <table className="tabla-resp">
            <thead>
              <tr><th>Nombre</th><th>Fecha</th><th>Tipo</th><th>Movimiento</th><th>Barrera</th><th>Registró</th></tr>
            </thead>
            <tbody>
              {bitacora.map((a) => (
                <tr key={a.id}>
                  <td><strong>{a.sujeto_nombre || '—'}</strong>{a.acompanantes > 0 && <span className="badge azul" style={{ marginLeft: 6 }}>+{a.acompanantes}</span>}{a.placa && <span className="dentro-placa">🚗 {a.placa}</span>}{a.documento && <span className="dentro-placa" title={Number(a.documento_verificado) ? 'Cédula verificada' : 'Cédula sin verificar'}>🪪 {a.documento}{Number(a.documento_verificado) ? ' ✓' : ''}</span>}{a.entro_con_nombre && <div className="dentro-suave">🚗 Entró con {a.entro_con_nombre}</div>}</td>
                  <td>{fechaHora(a.fecha)}</td>
                  <td>{TIPO[a.tipo_sujeto] || a.tipo_sujeto}</td>
                  <td><span className={`badge ${a.direccion === 'entrada' ? 'verde' : 'gris'}`}>{a.direccion}</span></td>
                  <td>{AUTOS.includes(a.barrera)
                    ? <span className="badge amarillo" title="Su invitación venció y seguía dentro sin salida registrada: el sistema le marcó la salida a las 11:59 p. m. de su último día. La garita no validó esta salida; si después escanea en el carril de salida, queda confirmada.">🕛 Salida automática (venció la invitación, sin validar)</span>
                    : (BARRERA[a.barrera] || a.barrera || '—')}</td>
                  <td>{a.registrado_por_nombre || (AUTOS.includes(a.barrera) ? 'Sistema' : '—')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
