// Campanita de avisos (🔔): recordatorios de cuotas, actividades y servicios.
// Incluye el botón para activar las notificaciones en este celular.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { pushSoportado, estadoPush, activarPush, desactivarPush, esIOS, esInstalada } from '../lib/push.js';

const ICONO = { cuota: '🧾', actividad: '🗓️', servicio: '💡', calidad: '⭐', denuncia: '📣', seguridad: '🛡️', proveedor: '🛒', basura: '🗑️', visita: '🚪', general: '🔔' };

// Texto del botón para ir a la sección del aviso (sin botón si no lleva a
// ninguna parte útil, p. ej. la pantalla principal).
const DESTINOS = {
  invitados: 'Ver mis invitados', agenda: 'Ver la agenda', cuenta: 'Ver mi estado de cuenta', servicios: 'Ver servicios',
  denuncias: 'Ver mis denuncias', proveedores: 'Ver proveedores', basura: 'Ver recogida de basura',
  '/agenda': 'Ver la agenda', '/incidentes': 'Ver incidentes', '/proveedores': 'Ver proveedores', '/servicios': 'Ver servicios', '/turnos': 'Ver turnos',
};
function destino(enlace) {
  const e = String(enlace || '').trim();
  if (!e || e === '/' || /^\/\?vista=inicio\b/.test(e)) return null;
  const vista = (e.match(/[?&]vista=(\w+)/) || [])[1];
  const t = (e.startsWith('/?') ? DESTINOS[vista] : DESTINOS[e.split('?')[0]]) || 'Abrir';
  return `${t} →`;
}

function hace(ts) {
  if (!ts) return '';
  // SQLite: «2026-12-02 12:51:07» (UTC, sin zona). PostgreSQL: ISO con zona.
  const s = String(ts);
  const d = new Date(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
  if (isNaN(d)) return '';
  const min = Math.round((Date.now() - d) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const dias = Math.round(h / 24);
  return dias === 1 ? 'ayer' : `hace ${dias} días`;
}

// Botón «Activar notificaciones en este celular».
// alCambiar(estado): avisa al panel de la campana para colocarlo arriba o al final.
export function ActivarNotificaciones({ compacto = false, alCambiar }) {
  const [estado, setEstado] = useState('cargando');
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => { estadoPush().then(setEstado); }, []);
  useEffect(() => { alCambiar?.(estado); }, [estado]); // eslint-disable-line react-hooks/exhaustive-deps

  async function activar() {
    setOcupado(true); setMsg(null);
    try {
      await activarPush();
      setEstado('activo');
      await api.post('/avisos/push/probar').catch(() => {});
      setMsg({ ok: true, t: 'Listo. Te enviamos una notificación de prueba.' });
    } catch (e) {
      setMsg({ ok: false, t: e.message });
      setEstado(await estadoPush());
    } finally { setOcupado(false); }
  }
  async function desactivar() {
    setOcupado(true); setMsg(null);
    try { await desactivarPush(); setEstado('inactivo'); } finally { setOcupado(false); }
  }

  if (estado === 'cargando') return null;
  let contenido;
  if (estado === 'no-soportado' || (esIOS() && !esInstalada())) {
    contenido = esIOS()
      ? <p className="av-nota">Para recibir notificaciones en el iPhone, primero instala la app: botón Compartir ⬆️ → «Agregar a pantalla de inicio», y ábrela desde ese ícono.</p>
      : <p className="av-nota">Este navegador no permite notificaciones. Usa Chrome en el celular.</p>;
  } else if (estado === 'bloqueado') {
    contenido = <p className="av-nota">Las notificaciones están bloqueadas para esta página. Actívalas en los ajustes del navegador (🔒 junto a la dirección → Notificaciones → Permitir).</p>;
  } else if (estado === 'activo') {
    contenido = (
      <div className="av-push-fila">
        <span className="av-push-ok">✅ Notificaciones activadas en este celular</span>
        <button type="button" className="secundario av-mini" onClick={desactivar} disabled={ocupado}>Desactivar</button>
      </div>
    );
  } else {
    contenido = (
      <button type="button" className={compacto ? 'av-activar' : 'av-activar grande'} onClick={activar} disabled={ocupado}>
        {ocupado ? 'Activando…' : '📲 Activar notificaciones en este celular'}
      </button>
    );
  }
  return (
    <div className="av-push">
      {contenido}
      {msg && <p className={msg.ok ? 'ok-msg' : 'error'}>{msg.t}</p>}
    </div>
  );
}

// irVista: en el portal del residente, abre la vista sin recargar (enlaces «/?vista=…»).
export default function Avisos({ irVista }) {
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState({ avisos: [], sin_leer: 0 });
  // ¿La opción de notificaciones va arriba (falta activarlas)? Se decide al
  // abrir la campana y no se mueve mientras esté abierta (si se activa ahí,
  // el «Listo» se ve en el mismo sitio).
  const [arriba, setArriba] = useState(null);
  const alCambiarPush = (e) => { if (e !== 'cargando') setArriba((a) => a ?? (e === 'inactivo' && !(esIOS() && !esInstalada()))); };
  useEffect(() => { if (!abierto) setArriba(null); }, [abierto]);
  const caja = useRef(null);
  const navegar = useNavigate();

  const cargar = () => api.get('/avisos').then(setDatos).catch(() => {});
  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 120000);
    const alVolver = () => { if (document.visibilityState === 'visible') cargar(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', alVolver); };
  }, []);
  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => { if (caja.current && !caja.current.contains(e.target)) setAbierto(false); };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [abierto]);

  // Tocar un aviso solo lo marca como leído y la lista sigue abierta (antes
  // se cerraba y llevaba a otra pantalla: para leer el siguiente había que
  // abrir la campana otra vez). Para ir a su sección está el botón «Ver …».
  function leer(a) {
    if (a.leido) return;
    setDatos((d) => ({ sin_leer: Math.max(0, d.sin_leer - 1), avisos: d.avisos.map((x) => (x.id === a.id ? { ...x, leido: 1 } : x)) }));
    api.post(`/avisos/${a.id}/leido`).catch(() => {});
  }
  function ir(a) {
    leer(a);
    setAbierto(false);
    const m = a.enlace.match(/^\/\?vista=(\w+)/);
    if (m && irVista) irVista(m[1]);
    else navegar(a.enlace);
  }
  async function leerTodos() {
    setDatos((d) => ({ sin_leer: 0, avisos: d.avisos.map((x) => ({ ...x, leido: 1 })) }));
    api.post('/avisos/leer-todos').catch(() => {});
  }

  const porActivar = arriba === true;
  return (
    <div className="av" ref={caja}>
      <button type="button" className="av-campana" aria-label={`Avisos${datos.sin_leer ? `: ${datos.sin_leer} sin leer` : ''}`} onClick={() => setAbierto((v) => !v)}>
        <span aria-hidden="true">🔔</span>
        {datos.sin_leer > 0 && <span className="av-contador">{datos.sin_leer > 9 ? '9+' : datos.sin_leer}</span>}
      </button>
      {abierto && (
        <div className="av-panel" role="dialog" aria-label="Avisos">
          <div className="av-cab">
            <strong>Avisos</strong>
            {datos.sin_leer > 0 && <button type="button" className="av-link" onClick={leerTodos}>Marcar todo como leído</button>}
          </div>
          <div className="av-lista">
            {/* Notificaciones: si faltan por activar, la invitación va arriba;
                si ya están activas (o no se pueden), al final y discreta. Antes
                era un pie fijo que ocupaba espacio y tapaba los avisos. */}
            {porActivar && <div className="av-push-arriba"><ActivarNotificaciones compacto alCambiar={alCambiarPush} /></div>}
            {datos.avisos.length === 0 ? (
              <p className="av-vacio">No tienes avisos por ahora.</p>
            ) : datos.avisos.map((a) => (
              <div key={a.id} className={`av-item ${a.leido ? '' : 'nuevo'}`} role="button" tabIndex={0}
                aria-label={`${a.titulo}${a.leido ? '' : ' (sin leer: toca para marcarlo leído)'}`}
                onClick={() => leer(a)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); leer(a); } }}>
                <span className="av-ic" aria-hidden="true">{ICONO[a.tipo] || '🔔'}</span>
                <span className="av-txt">
                  <strong>{a.titulo}</strong>
                  {a.mensaje && <span>{a.mensaje}</span>}
                  <small>{hace(a.creado_en)}</small>
                  {destino(a.enlace) && (
                    <button type="button" className="av-ver" onClick={(e) => { e.stopPropagation(); ir(a); }}>{destino(a.enlace)}</button>
                  )}
                </span>
              </div>
            ))}
            {!porActivar && <div className="av-push-final"><ActivarNotificaciones compacto alCambiar={alCambiarPush} /></div>}
          </div>
        </div>
      )}
    </div>
  );
}
