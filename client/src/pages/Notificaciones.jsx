import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fechaHora, Badge } from '../lib/format.jsx';
import Paginacion from '../components/Paginacion.jsx';

// Configuración del correo saliente (SMTP). Solo administración.
function ConfiguracionSMTP() {
  const [cfg, setCfg] = useState(null);
  const [abierto, setAbierto] = useState(false);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [probarA, setProbarA] = useState('');
  const [probando, setProbando] = useState(false);

  useEffect(() => { api.get('/configuracion/smtp').then(setCfg).catch((e) => setError(e.message)); }, []);
  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }));

  async function guardar() {
    setGuardando(true); setError(null); setMsg(null);
    try {
      const payload = {
        smtp_activo: cfg.smtp_activo === '1' ? '1' : '0',
        smtp_host: cfg.smtp_host || '',
        smtp_port: cfg.smtp_port || '587',
        smtp_user: cfg.smtp_user || '',
        smtp_from: cfg.smtp_from || '',
      };
      if (cfg.smtp_pass) payload.smtp_pass = cfg.smtp_pass; // solo si escribió una nueva
      const r = await api.put('/configuracion/smtp', payload);
      setCfg({ ...r, smtp_pass: '' });
      setMsg('Configuración guardada.');
    } catch (e) { setError(e.message); }
    finally { setGuardando(false); }
  }

  async function probar() {
    setProbando(true); setError(null); setMsg(null);
    try {
      const r = await api.post('/configuracion/smtp/probar', { to: probarA });
      const txt = {
        enviada: '✅ Correo de prueba enviado. Revisa la bandeja (y spam).',
        simulada: 'SMTP no está activo todavía. Actívalo y guarda antes de probar.',
        error: '⚠️ No se pudo enviar: ' + (r.detalle || 'revisa los datos SMTP.'),
      }[r.estado] || `Resultado: ${r.estado}`;
      setMsg(txt);
    } catch (e) { setError(e.message); }
    finally { setProbando(false); }
  }

  if (error && !cfg) return <p className="error">{error}</p>;
  if (!cfg) return null;

  return (
    <div className="card" style={{ marginBottom: 18 }}>
      <div className="barra" style={{ cursor: 'pointer' }} onClick={() => setAbierto((v) => !v)}>
        <h3 style={{ margin: 0 }}>Correo saliente (SMTP) {cfg.smtp_activo === '1' ? '🟢 activo' : '⚪ inactivo'}</h3>
        <button type="button" className="secundario chico">{abierto ? 'Ocultar' : 'Configurar'}</button>
      </div>

      {abierto && (
        <div style={{ marginTop: 12 }}>
          <p className="descripcion" style={{ marginTop: 0 }}>
            Con Brevo: Host <b>smtp-relay.brevo.com</b>, Puerto <b>587</b>. El usuario y la clave
            están en Brevo → <b>SMTP &amp; API → SMTP</b>. El remitente debe ser un correo verificado en Brevo.
          </p>
          {msg && <p className="ok-msg">{msg}</p>}
          {error && <p className="error">{error}</p>}

          <div className="campo">
            <label>¿Activar envío real de correos?</label>
            <select value={cfg.smtp_activo} onChange={(e) => set('smtp_activo', e.target.value)}>
              <option value="0">No (quedan en estado «simulada»)</option>
              <option value="1">Sí, enviar de verdad</option>
            </select>
          </div>
          <div className="fila">
            <div className="campo"><label>Servidor (host)</label><input value={cfg.smtp_host} placeholder="smtp-relay.brevo.com" onChange={(e) => set('smtp_host', e.target.value)} /></div>
            <div className="campo campo-orden"><label>Puerto</label><input value={cfg.smtp_port} placeholder="587" onChange={(e) => set('smtp_port', e.target.value)} /></div>
          </div>
          <div className="campo"><label>Usuario (SMTP login de Brevo)</label><input value={cfg.smtp_user} placeholder="xxxxxx@smtp-brevo.com" onChange={(e) => set('smtp_user', e.target.value)} /></div>
          <div className="campo">
            <label>Contraseña / clave SMTP {cfg.smtp_pass_set && <span style={{ color: 'var(--texto-suave)', fontWeight: 400 }}>(ya guardada — déjala vacía para conservarla)</span>}</label>
            <input type="password" value={cfg.smtp_pass || ''} placeholder={cfg.smtp_pass_set ? '•••••••• (sin cambios)' : 'Pega aquí la clave SMTP de Brevo'} onChange={(e) => set('smtp_pass', e.target.value)} autoComplete="new-password" />
          </div>
          <div className="campo"><label>Remitente (correo verificado en Brevo)</label><input value={cfg.smtp_from} placeholder="correo@tudominio.com" onChange={(e) => set('smtp_from', e.target.value)} /></div>

          <div className="pie-modal" style={{ justifyContent: 'flex-start' }}>
            <button type="button" onClick={guardar} disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
          </div>

          <hr style={{ border: 'none', borderTop: '1px solid var(--borde, #ddd)', margin: '14px 0' }} />
          <div className="campo"><label>Enviar un correo de prueba a:</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input style={{ flex: 1, minWidth: 200 }} value={probarA} placeholder="tu-correo@ejemplo.com" onChange={(e) => setProbarA(e.target.value)} />
              <button type="button" className="secundario" onClick={probar} disabled={probando || !probarA}>{probando ? 'Enviando...' : 'Enviar prueba'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Bot de Telegram para recuperar contraseñas. Solo administración.
function ConfiguracionTelegram() {
  const [cfg, setCfg] = useState(null);
  const [abierto, setAbierto] = useState(false);
  const [token, setToken] = useState('');
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => { api.get('/telegram/config').then(setCfg).catch((e) => setError(e.message)); }, []);

  async function guardar() {
    setGuardando(true); setMsg(null); setError(null);
    try {
      const r = await api.put('/telegram/config', { token });
      setCfg(r); setToken('');
      setMsg(`✅ Bot conectado: @${r.bot}. Ya se puede usar para recuperar contraseñas.`);
    } catch (e) { setError(e.message); }
    finally { setGuardando(false); }
  }

  if (error && !cfg) return <p className="error">{error}</p>;
  if (!cfg) return null;
  const listo = cfg.token_set && cfg.bot && cfg.webhook?.url && !cfg.webhook?.error;

  return (
    <div className="card" style={{ marginBottom: 18 }}>
      <div className="barra" style={{ cursor: 'pointer' }} onClick={() => setAbierto((v) => !v)}>
        <h3 style={{ margin: 0 }}>Bot de Telegram (recuperar contraseña) {listo ? '🟢 activo' : '⚪ inactivo'}</h3>
        <button type="button" className="secundario chico">{abierto ? 'Ocultar' : 'Configurar'}</button>
      </div>
      {abierto && (
        <div style={{ marginTop: 12 }}>
          {cfg.bot && (
            <p className="descripcion" style={{ marginTop: 0 }}>
              Bot: <a href={`https://t.me/${cfg.bot}`} target="_blank" rel="noopener noreferrer"><b>@{cfg.bot}</b></a> · Personas vinculadas: <b>{cfg.vinculados}</b>
              {cfg.webhook?.error && <><br /><span className="error">⚠️ Telegram informa: {cfg.webhook.error}</span></>}
            </p>
          )}
          <ol className="descripcion" style={{ paddingLeft: 20 }}>
            <li>En Telegram, abra <a href="https://t.me/BotFather" target="_blank" rel="noopener noreferrer"><b>@BotFather</b></a> y escriba <b>/newbot</b>.</li>
            <li>Nombre: <b>Lomas Lindas</b>. Usuario: uno que termine en <b>bot</b> (p. ej. <b>LomasLindasBot</b>).</li>
            <li>BotFather responde con una clave larga (números, dos puntos y letras). Cópiela y péguela aquí.</li>
          </ol>
          {msg && <p className="ok-msg">{msg}</p>}
          {error && <p className="error">{error}</p>}
          <div className="campo">
            <label>Clave del bot {cfg.token_set && <span style={{ color: 'var(--texto-suave)', fontWeight: 400 }}>(ya guardada; pegue otra solo si quiere cambiar de bot)</span>}</label>
            <input type="password" value={token} placeholder={cfg.token_set ? '•••••••• (sin cambios)' : '123456789:AA...'} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
          </div>
          <div className="pie-modal" style={{ justifyContent: 'flex-start' }}>
            <button type="button" onClick={guardar} disabled={guardando || !token.trim()}>{guardando ? 'Conectando...' : 'Guardar y conectar'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Notificaciones() {
  const { usuario, puede } = useAuth();
  const puedeReenviar = puede('notificaciones', 'escribir');
  const esAdmin = usuario?.rol === 'admin' || usuario?.rol === 'administracion';
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtro, setFiltro] = useState('');
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(1);
  const [total, setTotal] = useState(0);

  const cargar = useCallback(async () => {
    setCargando(true);
    const qs = new URLSearchParams();
    if (filtro) qs.set('estado', filtro);
    qs.set('pagina', String(pagina));
    qs.set('limite', '10');
    const r = await api.get('/notificaciones?' + qs.toString());
    const lista = Array.isArray(r) ? r : (r.datos || []);
    setFilas(lista);
    setPaginas(Array.isArray(r) ? 1 : (r.paginas || 1));
    setTotal(Array.isArray(r) ? lista.length : (r.total || 0));
    setCargando(false);
  }, [filtro, pagina]);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { setPagina(1); }, [filtro]);

  async function reenviar(n) {
    await api.post(`/notificaciones/${n.id}/reenviar`);
    cargar();
  }

  return (
    <div>
      <h2>Notificaciones a propietarios</h2>
      <p className="descripcion">
        Avisos enviados a los propietarios cuando se registra o ingresa una visita.
        Si no hay servidor de correo (SMTP) configurado, las notificaciones quedan
        en estado <em>simulada</em>.
      </p>

      {esAdmin && <ConfiguracionSMTP />}
      {esAdmin && <ConfiguracionTelegram />}

      <div className="barra">
        <div className="filtros">
          <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="">Estado: todos</option>
            <option value="enviada">Enviada</option>
            <option value="simulada">Simulada</option>
            <option value="pendiente">Pendiente</option>
            <option value="error">Error</option>
          </select>
        </div>
      </div>

      <div className="tabla-wrap">
        {cargando ? (
          <div className="cargando">Cargando...</div>
        ) : filas.length === 0 ? (
          <div className="vacio">No hay notificaciones.</div>
        ) : (
          <table className="tabla-resp">
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Propietario</th>
                <th>Destino</th>
                <th>Asunto</th>
                <th>Estado</th>
                {puedeReenviar && <th>Acciones</th>}
              </tr>
            </thead>
            <tbody>
              {filas.map((n) => (
                <tr key={n.id}>
                  <td>{fechaHora(n.creado_en)}</td>
                  <td>{n.propietario_nombre || '—'}</td>
                  <td>{n.destino || <span style={{ color: 'var(--rojo)' }}>sin correo</span>}</td>
                  <td>
                    {n.asunto}
                    {n.detalle && <div style={{ fontSize: 14, color: 'var(--texto-suave)' }}>{n.detalle}</div>}
                  </td>
                  <td><Badge estado={n.estado} /></td>
                  {puedeReenviar && <td>
                    <div className="acciones">
                      <button className="secundario" onClick={() => reenviar(n)}>Reenviar</button>
                    </div>
                  </td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {!cargando && <Paginacion pagina={pagina} paginas={paginas} total={total} etiqueta="notificación" etiquetaPlural="notificaciones" onCambio={setPagina} />}
    </div>
  );
}
