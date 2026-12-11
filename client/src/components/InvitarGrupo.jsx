// «Invitar a varios» (v152): UN SOLO enlace para un grupo grande. Se manda por
// WhatsApp a varios chats a la vez (hasta 5 por envío) o a un grupo de
// WhatsApp. Cada persona que lo abre escribe su nombre, su cédula y su
// vehículo, y recibe su propia invitación con su QR, hasta llenar los cupos.
// La garita no tiene que pedirle nada. Ver server/src/invitacionGrupo.js.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { enviarPorWhatsApp, esAndroid } from '../lib/compartir.js';
import { ElegirDia, fechaLarga, hoyRD } from './DiaVisita.jsx';
import { COMO_GUARDAR } from './InvitarWhatsApp.jsx';

export const MAX_CUPOS = 60;
export const enlaceGrupo = (token) => `${window.location.origin}/inv/${token}`;

export function mensajeGrupo(token, titulo, fecha) {
  const que = titulo ? ` a «${titulo}»` : '';
  const dia = fecha ? `, el ${fechaLarga(fecha)}` : '';
  return `Hola 👋, te invito${que} en el Centro de Retiro Lomas Lindas${dia}. Abre este enlace, escribe tu nombre, tu cédula y la placa de tu vehículo (o marca «Vengo a pie») y toca «Guardar»: ahí aparece tu código para entrar. Cada persona debe abrirlo y poner sus propios datos. ${COMO_GUARDAR} ${enlaceGrupo(token)}`;
}

const AYUDA_WA = 'En WhatsApp puedes marcar hasta 5 chats a la vez. ¿Son más? Pégalo en un grupo de WhatsApp: un solo envío llega a todos.';

function copiarTexto(t) {
  try { navigator.clipboard.writeText(t); return true; } catch { return false; }
}

export default function InvitarGrupo({ alCrear, verInvitados }) {
  const [abierto, setAbierto] = useState(false);
  const [dia, setDia] = useState(hoyRD);
  const [titulo, setTitulo] = useState('');
  const [cupos, setCupos] = useState(10);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(null); // { token, titulo, fecha, cupos }
  const [resultado, setResultado] = useState(null);
  const [copiado, setCopiado] = useState(false);
  const [error, setError] = useState(null);

  const acotar = (v) => Math.max(1, Math.min(MAX_CUPOS, Math.trunc(Number(v) || 1)));

  async function mandar(g) {
    setResultado(null);
    setResultado(await enviarPorWhatsApp(mensajeGrupo(g.token, g.titulo, g.fecha), { alVolver: alCrear }));
  }
  async function crear() {
    setEnviando(true); setError(null);
    try {
      const r = await api.post('/mi-cuenta/invitaciones-grupo', { titulo, fecha_visita: dia, cupos });
      const g = { token: r.token, titulo: r.titulo, fecha: r.fecha_visita, cupos: r.cupos };
      setListo(g);
      alCrear?.();
      setEnviando(false);
      await mandar(g);
    } catch (e) { setError(e.message); }
    finally { setEnviando(false); }
  }
  function reiniciar() {
    setListo(null); setResultado(null); setCopiado(false); setTitulo(''); setCupos(10); setDia(hoyRD()); setAbierto(false); setError(null);
  }

  if (!abierto) {
    return (
      <button type="button" className="inv-grupo-btn" onClick={() => setAbierto(true)}>
        <span aria-hidden="true">👥</span>
        <span><strong>Invitar a varios con un solo enlace</strong><small>Para grupos: lo mandas a varios chats y cada uno pone sus datos</small></span>
      </button>
    );
  }

  if (listo) {
    const pendiente = resultado === 'cancelado' || resultado === 'requiere-toque';
    return (
      <div className="card inv-wa-panel" role="status">
        <p className="inv-wa-ok">✓ Enlace listo para {listo.cupos} persona{listo.cupos === 1 ? '' : 's'}</p>
        {listo.titulo && <p className="inv-wa-texto" style={{ marginBottom: 4 }}><strong>{listo.titulo}</strong></p>}
        <p className="inv-wa-texto">📅 {fechaLarga(listo.fecha)}</p>
        {resultado === null && <p className="inv-wa-texto">Abriendo WhatsApp…</p>}
        {pendiente && <p className="inv-wa-texto">Todavía <strong>no se envió</strong>. Toca el botón verde, elige <strong>WhatsApp</strong> y marca a las personas.</p>}
        {resultado !== null && !pendiente && <p className="inv-wa-texto">{AYUDA_WA}</p>}
        {resultado === 'whatsapp' && esAndroid() && <p className="inv-wa-texto inv-wa-volver">Para volver aquí después de enviar, toca el icono de <strong>Lomas Lindas</strong> o el botón de apps recientes (▢ o ☰).</p>}
        {resultado !== null && (
          <button type="button" className={pendiente ? 'inv-wa-enviar' : 'inv-wa-enviar secundario-wa'} onClick={() => mandar(listo)}>
            {pendiente ? 'Enviar por WhatsApp' : 'Enviarlo a más chats'}
          </button>
        )}
        <div className="inv-wa-pie">
          <button type="button" className="secundario" onClick={() => setCopiado(copiarTexto(mensajeGrupo(listo.token, listo.titulo, listo.fecha)))}>
            {copiado ? '✓ Mensaje copiado' : 'Copiar el mensaje'}
          </button>
          {verInvitados && <button type="button" className="secundario" onClick={verInvitados}>Ver quiénes se registran</button>}
          <button type="button" className="secundario" onClick={reiniciar}>Listo</button>
        </div>
      </div>
    );
  }

  return (
    <div className="card inv-wa-panel">
      <p className="inv-wa-tit">👥 Invitar a varios</p>
      <p className="inv-wa-texto">Un solo enlace para todo el grupo. Cada persona lo abre, pone <strong>sus</strong> datos y recibe su propio código.</p>
      <ElegirDia valor={dia} onChange={setDia} />
      <div className="campo" style={{ textAlign: 'left' }}>
        <label htmlFor="grupo-titulo">Nombre de la actividad (opcional)</label>
        <input id="grupo-titulo" value={titulo} maxLength={60} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej.: Cumpleaños de Ana" />
      </div>
      <p className="inv-wa-texto" style={{ marginTop: 12 }}>¿Cuántas personas pueden registrarse <strong>en total</strong>?</p>
      <div className="inv-wa-contador">
        <button type="button" aria-label="Menos" onClick={() => setCupos((n) => acotar(n - 1))} disabled={cupos <= 1}>−</button>
        <input type="number" inputMode="numeric" min="1" max={MAX_CUPOS} aria-label="Cupos" className="inv-wa-numero" value={cupos}
          onFocus={(e) => e.target.select()} onChange={(e) => setCupos(acotar(e.target.value))} />
        <button type="button" aria-label="Más" onClick={() => setCupos((n) => acotar(n + 1))} disabled={cupos >= MAX_CUPOS}>+</button>
      </div>
      <p className="inv-wa-nota">Cada persona cuenta 1, más los que vengan con ella en su vehículo.</p>
      {cupos >= MAX_CUPOS && <p className="aviso-limite">ℹ️ Máximo {MAX_CUPOS} por enlace. ¿Son más? Deja {MAX_CUPOS} aquí y crea otro enlace para el resto.</p>}
      {error && <p className="error">{error}</p>}
      <button type="button" className="inv-wa-enviar" onClick={crear} disabled={enviando}>{enviando ? 'Preparando…' : 'Crear enlace y enviar por WhatsApp'}</button>
      <button type="button" className="inv-wa-cancelar" onClick={reiniciar}>Cancelar</button>
    </div>
  );
}

// Lista de mis enlaces para varios (en «Invitados»): cupos, cerrar, reenviar.
export function MisEnlacesGrupo({ version = 0, alCambiar }) {
  const [lista, setLista] = useState([]);
  const [editando, setEditando] = useState(null); // { id, cupos }
  const [error, setError] = useState(null);
  const [copiado, setCopiado] = useState(null);
  const [envio, setEnvio] = useState(null);
  const cargar = () => api.get('/mi-cuenta/invitaciones-grupo').then(setLista).catch(() => {});
  useEffect(() => { cargar(); }, [version]);

  const hoy = hoyRD();
  // Las que ya pasaron se muestran solo una semana más.
  const visibles = lista.filter((g) => g.fecha_visita >= new Date(Date.parse(`${hoy}T12:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10));
  if (!visibles.length) return null;

  async function guardar(g, cambios) {
    setError(null);
    try { await api.put(`/mi-cuenta/invitaciones-grupo/${g.id}`, cambios); setEditando(null); cargar(); alCambiar?.(); }
    catch (e) { setError(e.message); }
  }
  async function enviar(g) {
    setEnvio(await enviarPorWhatsApp(mensajeGrupo(g.token, g.titulo, g.fecha_visita), { alVolver: cargar }));
  }

  return (
    <div className="mc-inv-lista">
      <h3>Enlaces para varios</h3>
      {error && <p className="error">{error}</p>}
      {envio && envio !== 'cancelado' && <p className="tel-contacto-ok" role="status">{AYUDA_WA}</p>}
      {visibles.map((g) => {
        const lleno = g.restantes <= 0;
        const estado = g.vencida ? ['gris', 'Ya pasó'] : g.cerrada ? ['gris', 'Cerrado'] : lleno ? ['amarillo', 'Lleno'] : ['verde', 'Abierto'];
        const usable = !g.vencida && !g.cerrada;
        return (
          <div key={g.id} className="mc-inv-item">
            <div className="mc-inv-datos">
              <strong>👥 {g.titulo || 'Invitación para varios'}</strong>
              <div className="mc-inv-etiquetas">
                <span className={`badge ${estado[0]}`}>{estado[1]}</span>
                <span className="badge azul">{g.usados} de {g.cupos} cupos</span>
                <span className="badge gris">📅 {fechaLarga(g.fecha_visita)}</span>
              </div>
              <span className="mc-inv-sub">{g.registrados === 0 ? 'Nadie se ha registrado todavía.' : `${g.registrados} registrado${g.registrados === 1 ? '' : 's'}: aparecen abajo, en tus invitados.`}</span>
              {editando?.id === g.id && (
                <form className="mc-inv-acomp-form" onSubmit={(e) => { e.preventDefault(); guardar(g, { cupos: editando.cupos }); }}>
                  <span>¿Cuántos cupos en total?</span>
                  <div className="mc-inv-contador">
                    <button type="button" className="secundario" aria-label="Uno menos" onClick={() => setEditando((x) => ({ ...x, cupos: Math.max(1, x.cupos - 1) }))}>−</button>
                    <input type="number" inputMode="numeric" min="1" max={MAX_CUPOS} aria-label="Cupos" value={editando.cupos}
                      onFocus={(e) => e.target.select()} onChange={(e) => setEditando((x) => ({ ...x, cupos: Math.max(1, Math.min(MAX_CUPOS, Math.trunc(Number(e.target.value) || 1))) }))} />
                    <button type="button" className="secundario" aria-label="Uno más" onClick={() => setEditando((x) => ({ ...x, cupos: Math.min(MAX_CUPOS, x.cupos + 1) }))}>+</button>
                  </div>
                  <div className="mc-inv-item-acc">
                    <button className="primario chico">Guardar</button>
                    <button type="button" className="secundario chico" onClick={() => setEditando(null)}>Cancelar</button>
                  </div>
                </form>
              )}
            </div>
            <div className="mc-inv-item-acc">
              {usable && !lleno && <button className="wa chico" onClick={() => enviar(g)}>WhatsApp</button>}
              <button type="button" className="secundario chico" onClick={() => { copiarTexto(enlaceGrupo(g.token)); setCopiado(g.id); }}>{copiado === g.id ? '✓ Copiado' : 'Copiar enlace'}</button>
              {!g.vencida && <button type="button" className="secundario chico" onClick={() => setEditando({ id: g.id, cupos: g.cupos })}>Cupos</button>}
              {!g.vencida && (g.cerrada
                ? <button type="button" className="secundario chico" onClick={() => guardar(g, { activo: true })}>Abrir de nuevo</button>
                : <button type="button" className="peligro chico" onClick={() => { if (confirm('¿Cerrar este enlace? Nadie más podrá registrarse. Los que ya se registraron siguen con su invitación.')) guardar(g, { activo: false }); }}>Cerrar</button>)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
