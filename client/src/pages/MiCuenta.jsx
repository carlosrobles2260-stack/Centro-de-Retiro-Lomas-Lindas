import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import Clima from '../components/Clima.jsx';
import { InicioProvider, useInicio } from '../lib/inicio.jsx';
import InicioRecuadros, { IconoModulo } from '../components/InicioRecuadros.jsx';
import { useMisVisitasDia } from '../components/MisVisitasDia.jsx';
import Energia from '../components/Energia.jsx';
import Avisos, { ActivarNotificaciones } from '../components/Avisos.jsx';
import Agenda from '../components/Agenda.jsx';
import { PreferenciasTemas } from '../components/Temas.jsx';
import MisServicios from '../components/MisServicios.jsx';
import VincularTelegram from '../components/VincularTelegram.jsx';
import InstalarApp, { TarjetaInstalar } from '../components/InstalarApp.jsx';
import DirectorioProveedores from '../components/Proveedores.jsx';
import AvisoBasura from '../components/AvisoBasura.jsx';
import Denuncias from '../components/Denuncias.jsx';
import NombreConContacto, { formatoTelefono } from '../components/NombreConContacto.jsx';
import CampoTelefono from '../components/CampoTelefono.jsx';
import { tomarContactoCompartido } from '../lib/contactoCompartido.js';
import { VERSION } from '../lib/version.js';
import InvitarWhatsApp, { mensajeInvitacion, COMO_GUARDAR } from '../components/InvitarWhatsApp.jsx';
import InvitarGrupo, { MisEnlacesGrupo } from '../components/InvitarGrupo.jsx';
import { ElegirDia, DiaCorregible, fechaLarga, hoyRD, textoDias, ultimoDia } from '../components/DiaVisita.jsx';
import VisorCredencial from '../components/VisorCredencial.jsx';
import { EnlaceVisor } from '../components/Visor.jsx';
import { enviarPorWhatsApp, avisoEnvio } from '../lib/compartir.js';
import AvisosSeguridad from '../components/AvisosSeguridad.jsx';
import { Telefono, TextoConTelefonos, numeroParaMarcar, numeroWhatsApp } from '../lib/telefonos.jsx';
import { dinero, fecha, Badge } from '../lib/format.jsx';
import { MAX_ACOMPANANTES, acotarAcompanantes, AVISO_MAXIMO } from '../lib/limites.js';
import { puedeSinInternet, ventanaActual, qrDeVentana, leerGuardado, guardar } from '../lib/paseSinInternet.js';
import { confirmarSalida } from '../lib/salir.js';
import TelefonoInvitado from '../components/TelefonoInvitado.jsx';
import RegistroComentarios from '../components/RegistroComentarios.jsx';
import FiltroPeriodo, { CalendarioPeriodo, tocarDiaPeriodo, rangoRapido, textoPeriodo, enPeriodo, aISO } from '../components/FiltroPeriodo.jsx';

const PUESTO = { domestica: 'Empleada doméstica', encargado: 'Encargado', jardinero: 'Jardinero', cuidador: 'Cuidador', motorista: 'Motorista', otro: 'Otro' };
const CATEGORIA_DOC = {
  estatutos: 'Estatutos',
  reglamento_interno: 'Reglamento interno',
  convivencia: 'Normas de convivencia',
  medio_ambiente: 'Medio ambiente',
  resoluciones: 'Resoluciones de la Directiva',
  resoluciones_asamblea_ordinaria: 'Resoluciones de Asamblea Ordinaria',
  resoluciones_asamblea_extraordinaria: 'Resoluciones de Asamblea Extraordinaria',
  elecciones: 'Elecciones',
  otra: 'Otras normas',
};
const ORDEN_CAT = Object.keys(CATEGORIA_DOC);

// Agrupa los documentos por categoría, respetando el orden de CATEGORIA_DOC.
function agruparDocumentos(docs) {
  const mapa = new Map();
  for (const d of docs) {
    const k = d.categoria || 'otra';
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push(d);
  }
  const pos = (k) => { const i = ORDEN_CAT.indexOf(k); return i < 0 ? 99 : i; };
  return [...mapa.entries()].sort((a, b) => pos(a[0]) - pos(b[0]));
}

// Enlace al documento de Estatutos publicado (archivo o enlace), si existe.
function estatutoHref(docs) {
  const d = docs.find((x) => x.categoria === 'estatutos' && (x.archivo || x.enlace));
  return d ? (d.archivo || d.enlace) : null;
}

// Una categoría plegable: al presionar lista sus documentos, con filtro por
// año e indexados por la fecha del acta (más reciente primero).
function GrupoCategoria({ categoria, docs, fundamento, estatutoHref }) {
  const [abierto, setAbierto] = useState(false);
  const [anio, setAnio] = useState('');
  const anios = [...new Set(docs.map((d) => (d.fecha || '').slice(0, 4)).filter(Boolean))].sort().reverse();
  const lista = docs
    .filter((d) => !anio || (d.fecha || '').slice(0, 4) === anio)
    .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));

  return (
    <div className="mc-cat card">
      <button type="button" className="mc-cat-cab" onClick={() => setAbierto((v) => !v)}>
        <span className="mc-cat-nom">{CATEGORIA_DOC[categoria] || 'Normas'}</span>
        <span className="mc-cat-meta">{docs.length} documento{docs.length === 1 ? '' : 's'} <span className="mc-cat-flecha">{abierto ? '▲' : '▼'}</span></span>
      </button>
      {abierto && (
        <div className="mc-cat-cuerpo">
          {categoria !== 'estatutos' && fundamento && (
            <div className="mc-fundamento">
              <strong>Fundamento:</strong> {fundamento}
              {estatutoHref && <> · <EnlaceVisor href={estatutoHref} titulo="Estatutos">Ver estatutos</EnlaceVisor></>}
            </div>
          )}
          {anios.length > 1 && (
            <div className="mc-cat-filtro">
              <label>Año:</label>
              <select value={anio} onChange={(e) => setAnio(e.target.value)}>
                <option value="">Todos</option>
                {anios.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
          )}
          {lista.map((d) => {
            const destino = d.archivo || d.enlace;
            return (
              <div key={d.id} className="mc-doc-item">
                <div className="mc-doc-tit">{d.titulo}</div>
                {d.fecha && <div className="mc-doc-fecha">{fecha(d.fecha)}</div>}
                {d.descripcion && <div className="mc-doc-desc">{d.descripcion}</div>}
                <div className="mc-doc-acc">
                  {destino && <EnlaceVisor className="mc-doc-link" href={destino} titulo={d.titulo}>Ver documento</EnlaceVisor>}
                  {d.contenido && (
                    <details>
                      <summary>Leer</summary>
                      <div className="mc-doc-texto">{d.contenido}</div>
                    </details>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Guarda en este celular lo necesario para crear el pase SIN internet. Se
// llama cada vez que el portal abre con internet (no solo en «Mi pase»): Carlos
// llegó a la garita sin señal y el pase no salía porque en ese teléfono nunca
// había abierto «Mi pase» con internet (13-dic-2026).
const llavePase = (usuarioId) => `ll_pase_offline_${usuarioId || ''}`;
function guardarPaseSinInternet(usuarioId, p, t0) {
  // Diferencia entre la hora del servidor y la del celular (si está mal, se corrige).
  const dif = p.ahora ? Math.round(p.ahora - (t0 + Date.now()) / 2) : 0;
  if (p.offline) guardar(llavePase(usuarioId), { titular: p.titular, detalle: p.detalle, offline: p.offline, dif });
  return dif;
}
function prepararPaseSinInternet(usuarioId) {
  if (!usuarioId || !puedeSinInternet()) return;
  const t0 = Date.now();
  api.get('/acceso/mi-qr').then((p) => guardarPaseSinInternet(usuarioId, p, t0)).catch(() => {});
}

const SIN_PASE_GUARDADO = 'sin-pase-guardado';

// Pase de acceso del residente: QR que cambia solo cada 30 s (una captura
// caduca). Desde v115 el propio celular lo crea, aunque no tenga señal en el
// portón: basta con haber abierto la app con internet una vez.
function PaseAcceso() {
  const { usuario } = useAuth();
  const llave = llavePase(usuario?.id);
  const [pase, setPase] = useState(() => leerGuardado(llave));
  const [qr, setQr] = useState(null);
  const [error, setError] = useState(null);
  const [ultimoBien, setUltimoBien] = useState(0);
  const [ahora, setAhora] = useState(() => Date.now());
  const sinInternet = !!pase?.offline && puedeSinInternet();

  const cargar = useCallback(() => {
    const t0 = Date.now();
    return api.get('/acceso/mi-qr')
      .then((p) => {
        const dif = guardarPaseSinInternet(usuario?.id, p, t0);
        setPase({ ...p, dif }); setError(null); setUltimoBien(Date.now());
      })
      .catch((e) => setError(e.sinConexion ? SIN_PASE_GUARDADO : e.message));
  }, [usuario?.id]);

  // Con internet: se actualizan los datos (cada 15 s en el modo anterior; cada
  // 5 min cuando el celular crea su propio código).
  useEffect(() => {
    cargar();
    const id = setInterval(cargar, sinInternet ? 300000 : 15000);
    const reloj = setInterval(() => setAhora(Date.now()), 2000);
    const onVis = () => { if (!document.hidden) { setAhora(Date.now()); cargar(); } };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(id); clearInterval(reloj); document.removeEventListener('visibilitychange', onVis); };
  }, [cargar, sinInternet]);

  // Sin internet: un código nuevo cada 30 s, hecho aquí mismo.
  useEffect(() => {
    if (!sinInternet) return undefined;
    let ultima = -1, vivo = true;
    const pintar = () => {
      const n = ventanaActual(pase.offline, pase.dif || 0);
      if (n === ultima) return;
      ultima = n;
      qrDeVentana(pase.offline, n).then((d) => { if (vivo) setQr(d); }).catch(() => {});
    };
    pintar();
    const id = setInterval(pintar, 1000);
    return () => { vivo = false; clearInterval(id); };
  }, [sinInternet, pase?.offline?.k, pase?.dif]);

  if (!pase && error === SIN_PASE_GUARDADO) {
    return (
      <div className="card mc-pase-vencido">
        <strong>📶 Este celular todavía no tiene tu pase guardado para usarlo sin internet.</strong>
        <p>Ahora mismo: dile al guardia tu nombre y tu casa para que anote tu entrada o salida a mano.</p>
        <p>Para la próxima: abre la app una vez con internet (datos o Wi-Fi) y el pase queda guardado. Desde entonces funciona aunque no tengas señal.</p>
        <button type="button" onClick={cargar}>🔄 Ya tengo internet: intentar otra vez</button>
      </div>
    );
  }
  if (!pase && error) return <div className="card"><p className="descripcion">No se pudo generar tu pase. {error} Abre esta pantalla una vez con internet (datos o Wi-Fi); después funciona aunque no tengas señal.</p></div>;
  if (!pase || (sinInternet && !qr)) return <div className="card"><div className="cargando">Generando pase...</div></div>;

  // Modo anterior (celular sin la clave): sin señal el QR deja de renovarse y
  // la garita lo rechaza, así que se avisa en grande.
  const ttl = Number(pase.ttl) || 45;
  const vencido = !sinInternet && ahora - ultimoBien > (ttl - 5) * 1000;

  return (
    <div className="card mc-pase">
      <div className="mc-pase-qr">
        <img src={sinInternet ? qr : pase.qr} alt="Pase de acceso (QR que cambia solo)" style={{ opacity: vencido ? 0.15 : 1, filter: vencido ? 'blur(6px)' : 'none' }} />
        {!vencido && <span className="mc-pase-vivo"><i></i>en vivo</span>}
      </div>
      {vencido && (
        <div className="mc-pase-vencido">
          ⚠ Este código ya venció porque el celular no tiene internet. Conéctate a datos o Wi-Fi y toca:
          <button type="button" onClick={cargar}>🔄 Actualizar código</button>
        </div>
      )}
      <div className="mc-pase-info">
        <strong>{pase.titular}</strong>
        {pase.detalle && <div className="mc-perfil-carnet">{pase.detalle}</div>}
        {sinInternet && <div className="mc-pase-sin-red">📶 Funciona sin internet{error ? ' (ahora mismo no tienes señal, pero tu código sirve igual)' : ''}</div>}
        <p className="descripcion">Presenta este código en el portón para entrar. <strong>Cambia solo</strong> cada 30 segundos, así que una captura de pantalla no sirve. No lo compartas: tu acceso queda registrado y no permite reingresar sin haber salido.</p>
      </div>
    </div>
  );
}

// Votación de la Directiva: el propietario vota desde la app, sin necesidad de
// asistir a la asamblea. El voto es secreto (la boleta no se liga a su nombre),
// una sola vez, y solo si está al día (cuando la elección lo exige).
function VotacionDirectiva() {
  const [datos, setDatos] = useState(undefined); // undefined = cargando
  const [sel, setSel] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(null);
  const [confirmar, setConfirmar] = useState(false);

  const cargar = () => api.get('/elecciones/abierta')
    .then(setDatos).catch((e) => { setDatos(null); setError(e.message); });
  useEffect(() => { cargar(); }, []);

  if (datos === undefined) return null;          // aún cargando: no ocupa espacio
  if (!datos || !datos.eleccion) return null;    // no hay elección abierta

  const e = datos.eleccion;
  const votar = () => {
    setEnviando(true); setError(null);
    api.post(`/elecciones/${e.id}/votar`, { plancha_id: sel })
      .then(() => { setConfirmar(false); return cargar(); })
      .catch((err) => setError(err.message))
      .finally(() => setEnviando(false));
  };

  return (
    <>
      <h2>Elección de la Directiva</h2>
      <div className="card mc-voto">
        <div className="mc-voto-cab">
          <div>
            <strong>{e.titulo}</strong>
            {e.periodo && <span className="mc-voto-periodo">Período {e.periodo}</span>}
          </div>
          <span className="mc-voto-sello">Voto secreto</span>
        </div>
        {e.descripcion && <p className="descripcion">{e.descripcion}</p>}

        {datos.yaVoto ? (
          <div className="mc-voto-hecho">
            <span className="mc-voto-check">✓</span>
            <div>
              <strong>Tu voto quedó registrado.</strong>
              <p className="descripcion">Gracias por participar. El voto es secreto y no puede vincularse a tu nombre. Los resultados se publican al cerrar la elección.</p>
            </div>
          </div>
        ) : !datos.elegible ? (
          <div className="mc-voto-bloqueo">
            <p>{datos.motivo || 'En este momento no puedes votar en esta elección.'}</p>
            {e.solo_solventes && datos.saldo > 0 && (
              <p className="descripcion">Saldo pendiente: {dinero(datos.saldo)}. Ponte al día con la administración para habilitar tu voto mientras la elección siga abierta.</p>
            )}
          </div>
        ) : (
          <>
            <p className="descripcion">Elige una sola plancha. Puedes votar desde aquí aunque no hayas asistido a la asamblea; tu voto es secreto y vale una sola vez.</p>
            <div className="mc-planchas">
              {datos.planchas.map((p) => (
                <label key={p.id} className={`mc-plancha ${sel === p.id ? 'sel' : ''}`}>
                  <input type="radio" name="plancha" value={p.id} checked={sel === p.id} onChange={() => setSel(p.id)} />
                  <div className="mc-plancha-cuerpo">
                    <div className="mc-plancha-tit">
                      {p.numero != null && <span className="mc-plancha-num">{p.numero}</span>}
                      <strong>{p.nombre}</strong>
                    </div>
                    {p.lema && <div className="mc-plancha-lema">{p.lema}</div>}
                    {p.integrantes && <div className="mc-plancha-int">{p.integrantes}</div>}
                  </div>
                </label>
              ))}
            </div>
            {error && <p className="error">{error}</p>}
            {!confirmar ? (
              <button className="primario" disabled={!sel} onClick={() => setConfirmar(true)}>Votar</button>
            ) : (
              <div className="mc-voto-confirma">
                <p>Vas a emitir tu voto por <strong>{datos.planchas.find((p) => p.id === sel)?.nombre}</strong>. El voto es definitivo y no se puede cambiar.</p>
                <div className="mc-voto-acc">
                  <button className="secundario" disabled={enviando} onClick={() => setConfirmar(false)}>Cancelar</button>
                  <button className="primario" disabled={enviando} onClick={votar}>{enviando ? 'Enviando...' : 'Confirmar mi voto'}</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}

// Autorizar invitados: el propietario genera la credencial QR de su invitado
// y la comparte (p. ej. por WhatsApp). El invitado la presenta en el portón.
// Totales de los invitados del residente: cuántas personas autorizó en total
// (invitados + acompañantes) y cuántas están dentro del residencial ahora.
function ResumenInvitados({ lista }) {
  const acomp = lista.reduce((s, v) => s + (Number(v.acompanantes) || 0), 0);
  const adentro = lista.filter((v) => v.dentro);
  const acompDentro = adentro.reduce((s, v) => s + (Number(v.acompanantes_dentro) || 0), 0);
  const personasDentro = adentro.length + acompDentro;
  const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  // De los que entraron hoy: cuántos ya salieron y cuántos siguen dentro
  // (la misma cuenta que «Registro de visitas» en el ERP).
  const hoy = hoyRD();
  const entroHoy = (v) => !!v.ultima_entrada && diaRDde(v.ultima_entrada) === hoy;
  const entraronHoy = lista.filter(entroHoy);
  // Invitados para hoy (su día es hoy, o sin día y creados hoy) que no han entrado.
  const paraHoy = (v) => (v.fecha_visita ? String(v.fecha_visita).slice(0, 10) <= hoy && ultimoDia(v.fecha_visita, v.fecha_hasta) >= hoy : diaRDde(v.creado_en) === hoy);
  const noIngresaron = lista.filter((v) => paraHoy(v) && !entroHoy(v) && !v.dentro).length;
  const totalHoy = entraronHoy.length + noIngresaron;
  const salieron = entraronHoy.filter((v) => !v.dentro).length;
  const siguenHoy = entraronHoy.filter((v) => v.dentro).length;
  const deAntes = adentro.filter((v) => diaRDde(v.dentro_desde || v.ultima_entrada) !== hoy).length;
  return (
    <div className="mc-inv-resumen">
      <div>
        <span className="mc-inv-resumen-num">{lista.length + acomp}</span>
        <span>{lista.length + acomp === 1 ? 'persona autorizada' : 'personas autorizadas'}</span>
        <small>{pl(lista.length, 'invitado', 'invitados')}{acomp > 0 ? ` + ${pl(acomp, 'acompañante', 'acompañantes')}` : ''}</small>
      </div>
      <div className={personasDentro > 0 ? 'activo' : ''}>
        <span className="mc-inv-resumen-num">{personasDentro}</span>
        <span>dentro ahora</span>
        <small>{adentro.length > 0
          ? `${pl(adentro.length, 'invitado', 'invitados')}${acompDentro > 0 ? ` + ${pl(acompDentro, 'acompañante', 'acompañantes')}` : ''} en el residencial`
          : 'ninguno en el residencial'}</small>
      </div>
      {(totalHoy > 0 || deAntes > 0) && (
        <div className="mc-inv-hoy">
          <strong>📊 Hoy</strong>
          {totalHoy > 0 && (
            <div className="mc-inv-hoy-cifras">
              <span><b>{totalHoy}</b> total de invitados</span>
              <span><b>{entraronHoy.length}</b> ⬇️ entraron</span>
              <span><b>{salieron}</b> 👋 salieron</span>
              <span><b>{noIngresaron}</b> ⏳ no ingresaron</span>
            </div>
          )}
          {entraronHoy.length > 0 && <small>De los que entraron: 🟢 {siguenHoy} {siguenHoy === 1 ? 'sigue' : 'siguen'} dentro y 👋 {salieron} {salieron === 1 ? 'ya salió' : 'ya salieron'}.</small>}
          {deAntes > 0 && <span className="mc-inv-hoy-antes">⚠️ {pl(deAntes, 'invitado aparece', 'invitados aparecen')} dentro desde otro día: casi siempre se fueron sin escanear al salir. Si ya no están, avisa a la garita para que marque su salida.</span>}
        </div>
      )}
    </div>
  );
}

// Icono del documento de identidad: 🪪 si es cédula, 🛂 si es pasaporte.
// La cédula se guarda como 000-0000000-0; cualquier otro formato es pasaporte
// (algunos, como los de EE. UU., son solo números).
// «hoy a las 1:30 p. m.», «ayer a las …» o «el 10 dic. a las …» (hora de RD).
// SQLite guarda «aaaa-mm-dd hh:mm:ss» en hora universal, sin la «Z».
function fechaGuardada(iso) {
  const t = String(iso || '');
  return new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(t) ? t.replace(' ', 'T') + 'Z' : t);
}
// Día (aaaa-mm-dd) en hora de RD de una fecha guardada; '' si no hay fecha.
function diaRDde(iso) {
  const f = fechaGuardada(iso);
  return iso && !Number.isNaN(f.getTime()) ? f.toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' }) : '';
}
function cuandoFue(iso) {
  const f = fechaGuardada(iso);
  if (Number.isNaN(f.getTime())) return '';
  const zona = { timeZone: 'America/Santo_Domingo' };
  const dia = (d) => d.toLocaleDateString('en-CA', zona);
  const hora = f.toLocaleTimeString('es-DO', { ...zona, hour: 'numeric', minute: '2-digit' });
  const ayer = new Date(Date.now() - 86400000);
  const cual = dia(f) === dia(new Date()) ? 'hoy' : dia(f) === dia(ayer) ? 'ayer' : `el ${f.toLocaleDateString('es-DO', { ...zona, day: 'numeric', month: 'short' })}`;
  return `${cual} a las ${hora}`;
}
const iconoDocumento = (doc) => (/^\d{3}-\d{7}-\d$/.test(String(doc || '').trim()) ? '🪪' : '🛂');

// Nombre de un invitado o familiar con ✏️ para corregirlo (p. ej., el invitado
// lo escribió incompleto al llenar sus datos).
function NombreCorregible({ ruta, nombre, alGuardar }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(nombre);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  if (!editando) {
    return (
      <span className="mc-inv-nombre">
        <strong>{nombre}</strong>
        <button type="button" className="mc-inv-editar" aria-label={`Corregir el nombre de ${nombre}`} title="Corregir el nombre"
          onClick={() => { setValor(nombre); setError(null); setEditando(true); }}>✏️</button>
      </span>
    );
  }
  async function guardar(e) {
    e.preventDefault(); setGuardando(true); setError(null);
    try { await api.put(ruta, { nombre: valor }); setEditando(false); alGuardar?.(); }
    catch (err) { setError(err.message); }
    finally { setGuardando(false); }
  }
  return (
    <form className="mc-inv-nombre-form" onSubmit={guardar}>
      <label>Nombre y apellido
        <input autoFocus value={valor} maxLength={80} autoComplete="off" onChange={(e) => setValor(e.target.value)} placeholder="Ej.: Juan Pérez" />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="mc-inv-item-acc">
        <button className="primario chico" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="secundario chico" onClick={() => setEditando(false)}>Cancelar</button>
      </div>
    </form>
  );
}

// Acompañantes de una invitación: se pueden cambiar después (eran 4 y ahora son 5).
// Su enlace y su QR siguen iguales: la credencial muestra el número nuevo.
function AcompanantesCorregibles({ ruta, valor, alGuardar }) {
  const actual = Number(valor) || 0;
  const [editando, setEditando] = useState(false);
  const [n, setN] = useState(actual);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [listo, setListo] = useState(null);
  const texto = (k) => `${k} acompañante${k === 1 ? '' : 's'}`;
  if (!editando) {
    return (
      <>
        {actual > 0 && <span className="badge azul">+{texto(actual)}</span>}
        <button type="button" className="mc-inv-editar" title="Cambiar los acompañantes"
          aria-label={actual > 0 ? `Cambiar los ${texto(actual)}` : 'Agregar acompañantes'}
          onClick={() => { setN(actual); setError(null); setListo(null); setEditando(true); }}>
          {actual > 0 ? '✏️' : '👥 Agregar acompañantes'}
        </button>
        {listo && <span className="mc-inv-listo">{listo}</span>}
      </>
    );
  }
  async function guardar(e) {
    e.preventDefault(); setGuardando(true); setError(null);
    try {
      await api.put(ruta, { acompanantes: n });
      setEditando(false);
      setListo(n > 0 ? `✓ Ahora puede venir con ${texto(n)}. No hay que enviarle nada.` : '✓ Ahora viene solo.');
      alGuardar?.();
    } catch (err) { setError(err.message); }
    finally { setGuardando(false); }
  }
  return (
    <form className="mc-inv-acomp-form" onSubmit={guardar}>
      <span>¿Cuántos acompañantes?</span>
      <div className="mc-inv-contador">
        <button type="button" className="secundario" aria-label="Uno menos" disabled={n <= 0} onClick={() => setN((x) => Math.max(0, x - 1))}>−</button>
        <input type="number" inputMode="numeric" min="0" max={MAX_ACOMPANANTES} aria-label="Cantidad de acompañantes" value={n}
          onFocus={(e) => e.target.select()} onChange={(e) => setN(acotarAcompanantes(e.target.value))} />
        <button type="button" className="secundario" aria-label="Uno más" disabled={n >= MAX_ACOMPANANTES} onClick={() => setN((x) => Math.min(MAX_ACOMPANANTES, x + 1))}>+</button>
      </div>
      {n >= MAX_ACOMPANANTES && <p className="aviso-limite">ℹ️ {AVISO_MAXIMO}</p>}
      {error && <p className="error">{error}</p>}
      <div className="mc-inv-item-acc">
        <button className="primario chico" disabled={guardando || n === actual}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="secundario chico" onClick={() => setEditando(false)}>Cancelar</button>
      </div>
    </form>
  );
}

function AutorizarInvitado() {
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState({ nombre: '', documento: '', documento_tipo: '', telefono: '', placa_vehiculo: '', acompanantes: '', fecha_visita: hoyRD(), fecha_hasta: '' });
  const [nuevo, setNuevo] = useState(null);
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const [compartido, setCompartido] = useState(null); // aviso del contacto compartido
  const [envio, setEnvio] = useState(null); // aviso de cómo terminó el envío por WhatsApp
  const [telEditando, setTelEditando] = useState(null); // invitado cuyo WhatsApp se edita
  const [pista, setPista] = useState(null); // { id, texto }: cómo buscar en WhatsApp a quién se mandó
  const [viendo, setViendo] = useState(null); // { codigo, titulo } de la credencial abierta en el portal
  const [verGrupos, setVerGrupos] = useState(0); // recarga la lista de enlaces para varios
  const [formAbierto, setFormAbierto] = useState(false); // cuadro «Escribir yo sus datos»
  const cargar = () => api.get('/mi-cuenta/invitados').then(setLista).catch(() => {});
  useEffect(() => {
    cargar();
    // ¿Llegó un contacto desde la app Contactos («Compartir» → «Lomas Lindas»)?
    tomarContactoCompartido().then((c) => {
      if (!c) return;
      const tel = c.telefonos.find((t) => numeroWhatsApp(t)) || c.telefonos[0] || '';
      if (!c.nombre && !tel) { setCompartido({ ok: false, texto: 'Llegó el contacto compartido, pero sin nombre ni teléfono: escríbelos a mano.' }); return; }
      setForm((f) => ({ ...f, nombre: c.nombre || f.nombre, telefono: tel ? formatoTelefono(tel) : f.telefono }));
      setFormAbierto(true);
      setCompartido(tel
        ? { ok: true, texto: `✓ Se trajo ${c.nombre ? 'el nombre y ' : ''}el teléfono del contacto compartido. Completa lo demás y genera la credencial.` }
        : { ok: false, texto: 'Se trajo el nombre, pero el contacto no tiene teléfono: escríbelo a mano.' });
    });
  }, []);

  const credUrl = (codigo) => `${window.location.origin}/credencial/${codigo}`;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function crear(e) {
    e.preventDefault();
    if (!form.nombre.trim()) { setError('Escribe el nombre del invitado.'); return; }
    setEnviando(true); setError(null);
    try {
      const r = await api.post('/mi-cuenta/invitados', form);
      setNuevo({ nombre: form.nombre.trim(), codigo: r.codigo, acompanantes: r.acompanantes || 0, faltanDatos: !form.documento.trim() || !form.placa_vehiculo.trim(), telefono: form.telefono, fecha: r.fecha_visita || form.fecha_visita, hasta: r.fecha_hasta || null });
      setForm({ nombre: '', documento: '', documento_tipo: '', telefono: '', placa_vehiculo: '', acompanantes: '', fecha_visita: hoyRD(), fecha_hasta: '' });
      setFormAbierto(false);
      cargar();
    } catch (err) { setError(err.message); }
    finally { setEnviando(false); }
  }
  async function eliminar(id, nombre) {
    const quien = nombre ? `de ${nombre}` : 'de esta invitación (aún sin nombre)';
    if (!confirm(`¿Quitar la autorización ${quien}? Ya no podrá entrar con esa credencial.`)) return;
    try { await api.del(`/mi-cuenta/invitados/${id}`); cargar(); } catch (e) { setError(e.message); alert(e.message); }
  }
  // En el celular se usa el menú «Compartir» (al enviar vuelve al portal); en la
  // computadora, wa.me (con teléfono abre directo el chat de esa persona).
  async function enviar(texto, telefono = '', que = 'la credencial') {
    setEnvio(null);
    setEnvio(avisoEnvio(await enviarPorWhatsApp(texto, { telefono: numeroWhatsApp(telefono) || '', alVolver: cargar }), que));
  }
  function compartir(nombre, codigo, acompanantes = 0, faltanDatos = false, telefono = '', fecha = null, hasta = null) {
    const n = Number(acompanantes) || 0;
    const con = n > 0 ? ` Puedes venir con ${n} acompañante${n === 1 ? '' : 's'}.` : '';
    // Si falta la cédula o la placa, el invitado puede completarlas en el enlace.
    // Sin esos datos el enlace no muestra el código (v149): primero los escribe.
    const completa = faltanDatos ? ' Antes de venir, abre el enlace, escribe tu cédula y la placa del vehículo (o marca «Vengo a pie») y toca «Guardar»: ahí aparece tu código para entrar.' : '';
    const dia = fecha ? (ultimoDia(fecha, hasta) !== String(fecha).slice(0, 10) ? ` Vale ${textoDias(fecha, hasta)}.` : ` Vale solo el ${fechaLarga(fecha)}.`) : '';
    const texto = `Hola ${nombre}, aquí está tu credencial de acceso al Centro de Retiro Lomas Lindas.${dia}${con}${completa} Abre el enlace: ${COMO_GUARDAR} ${credUrl(codigo)}`;
    enviar(texto, telefono);
  }
  function copiar(codigo) {
    try { navigator.clipboard.writeText(credUrl(codigo)); } catch (_) { /* ignore */ }
  }

  // Secciones para no mezclar a quien ya puede entrar con quien todavía no ha
  // completado sus datos: dentro ahora, ya salieron hoy, listos para entrar,
  // esperando sus datos (primero los que tienen nombre, al final las
  // invitaciones sin abrir) y, plegadas, las visitas de días pasados.
  const hoyInv = hoyRD();
  const sinAbrir = (v) => Number(v.nombre_pendiente) === 1;
  const pasada = (v) => !!v.fecha_visita && ultimoDia(v.fecha_visita, v.fecha_hasta) < hoyInv;
  const completo = (v) => !sinAbrir(v) && !!v.documento && (!!v.placa_vehiculo || !!v.datos_invitado_en);
  const porNombre = (a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');
  const porDia = (a, b) => String(a.fecha_visita || '9999').localeCompare(String(b.fecha_visita || '9999')) || porNombre(a, b);
  // Entró y ya salió hoy (por el Portón o por la garita).
  const salioHoy = (v) => !v.dentro && !!v.ultima_salida && diaRDde(v.ultima_salida) === hoyInv;
  const secciones = [
    {
      clave: 'dentro', titulo: '🟢 Dentro ahora', items: lista.filter((v) => v.dentro).sort(porNombre),
      // Cuadra con el recuadro de arriba: invitados + sus acompañantes = personas.
      cuenta: (items) => {
        const ac = items.reduce((t, v) => t + (Number(v.acompanantes_dentro) || 0), 0);
        return ac > 0 ? `${items.length} ${items.length === 1 ? 'invitado' : 'invitados'} + ${ac} ${ac === 1 ? 'acompañante' : 'acompañantes'} = ${items.length + ac} personas` : items.length;
      },
    },
    {
      clave: 'salieron', titulo: '👋 Ya salieron hoy',
      items: lista.filter((v) => salioHoy(v) && !pasada(v)).sort((a, b) => fechaGuardada(b.ultima_salida) - fechaGuardada(a.ultima_salida)),
    },
    { clave: 'listos', titulo: '✅ Listos para entrar', items: lista.filter((v) => !v.dentro && !salioHoy(v) && !pasada(v) && completo(v)).sort(porDia) },
    {
      clave: 'espera', titulo: '⏳ Esperando sus datos', clase: 'espera',
      ayuda: 'Todavía no pueden entrar: su enlace no muestra el código hasta que escriban su nombre, cédula y placa. Recuérdales abrirlo (botón WhatsApp), o escribe tú sus datos en «Ver».',
      items: [
        ...lista.filter((v) => !v.dentro && !salioHoy(v) && !pasada(v) && !sinAbrir(v) && !completo(v)).sort(porNombre),
        // Invitaciones sin abrir: la más reciente primero (se distinguen por la hora).
        ...lista.filter((v) => !v.dentro && !pasada(v) && sinAbrir(v)).sort((a, b) => String(b.creado_en || '').localeCompare(String(a.creado_en || '')) || Number(b.id) - Number(a.id)),
      ],
    },
    { clave: 'pasadas', titulo: '🕓 Días pasados', plegada: true, items: lista.filter((v) => !v.dentro && pasada(v)).sort((a, b) => porDia(b, a)) },
  ];
  // Agregar o cambiar el WhatsApp del invitado: ventana con «Elegir de mis contactos».
  const cambiarTelefono = (v) => setTelEditando(v);
  // Copia el código de la invitación para buscarlo en WhatsApp: sale el chat
  // al que se mandó (el código va dentro del enlace del mensaje).
  async function buscarEnWhatsApp(v) {
    const codigo = String(v.codigo || '').replace(/^LL-/, '');
    let copiado = false;
    try { await navigator.clipboard.writeText(codigo); copiado = true; } catch { /* sin portapapeles */ }
    setPista({ id: v.id, texto: `${copiado ? `✓ Copié el código ${codigo}.` : `El código es ${codigo}.`} Abre WhatsApp, toca 🔍 (Buscar) arriba, ${copiado ? 'mantén apretado y toca «Pegar»' : 'escríbelo'}: te sale el chat al que mandaste esta invitación. Si no sale, busca «te invito al Centro». Luego vuelve aquí y toca «✏️ Anotar a quién se la mandaste».` });
  }
  // Cada invitado: tarjeta con sus datos y botones.
  const pintar = (v) => (
    <div key={v.id} className="mc-inv-item">
      <div className="mc-inv-datos">
        {Number(v.nombre_pendiente) === 1
          ? <strong className="mc-inv-pendiente">{v.para_quien ? `📲 Para ${v.para_quien}` : v.nombre_borrador ? `📲 ${v.nombre_borrador}` : '📲 Invitación enviada'} · esperando sus datos</strong>
          : <NombreCorregible ruta={`/mi-cuenta/invitados/${v.id}/nombre`} nombre={v.nombre} alGuardar={cargar} />}
        {/* ¿Abrió el enlace? ¿Empezó a escribir? Así sabe si llamarle. */}
        {sinAbrir(v) && (
          <span className="mc-inv-abierto">
            {v.nombre_borrador
              ? `✍️ Empezó a llenar sus datos y no terminó${v.para_quien && v.para_quien !== v.nombre_borrador ? ` (escribió «${v.nombre_borrador}»)` : ''}`
              : v.abierto_en ? `👀 Abrió el enlace ${cuandoFue(v.abierto_en)}, pero no ha escrito nada` : '📭 Todavía no abre el enlace'}
          </span>
        )}
        {/* Cuándo se envió: distingue invitaciones iguales (la más nueva va primero). */}
        {sinAbrir(v) && v.creado_en && <span className="mc-inv-abierto">🕓 Enviada {cuandoFue(v.creado_en)}</span>}
        {/* Las etiquetas van en su propia línea, separadas del nombre. */}
        <div className="mc-inv-etiquetas">
            <AcompanantesCorregibles ruta={`/mi-cuenta/invitados/${v.id}/acompanantes`} valor={v.acompanantes} alGuardar={cargar} />
            <DiaCorregible ruta={`/mi-cuenta/invitados/${v.id}/fecha`} valor={v.fecha_visita} valorHasta={v.fecha_hasta} alGuardar={cargar} />
            {v.grupo_id && <span className="badge azul">👥 {v.grupo_titulo || 'Invitación para varios'}</span>}
            {v.datos_invitado_en && !v.dentro && <span className="badge verde">✓ Completó sus datos</span>}
            {/* Sin cédula o sin vehículo su enlace aún no tiene código (v149). */}
            {Number(v.nombre_pendiente) !== 1 && !v.dentro && !v.ya_entro && !(v.fecha_visita && ultimoDia(v.fecha_visita, v.fecha_hasta) < hoyRD()) && !(v.documento && (v.placa_vehiculo || v.datos_invitado_en)) && (
              <span className="badge amarillo" title="Su enlace no muestra el código hasta que escriba su cédula y la placa. Recuérdale abrirlo, o escríbelos tú en «Ver».">⏳ Falta su cédula o placa</span>
            )}
            {v.dentro && <span className="badge verde">Dentro ahora{Number(v.acompanantes_dentro) > 0 ? ` (+${v.acompanantes_dentro})` : ''}</span>}
            {/* Entraron más acompañantes de los que autorizó: que lo sepa y lo corrija. */}
            {v.dentro && Number(v.acompanantes_dentro) > (Number(v.acompanantes) || 0) && (
              <span className="badge amarillo" title="La garita dejó pasar más acompañantes de los que autorizaste. Si está bien, toca «Agregar acompañantes» y pon el número real; si no, avisa a la garita.">⚠️ Autorizaste {Number(v.acompanantes) || 0}, entraron {v.acompanantes_dentro}</span>
            )}
        </div>
        {/* Cuándo entró y cuándo salió (la última vez). */}
        {v.dentro && (v.dentro_desde || v.ultima_entrada) && (
          <span className="mc-inv-movs">🟢 Entró {cuandoFue(v.dentro_desde || v.ultima_entrada)}{v.entro_con ? ` en el carro de ${v.entro_con}` : ''}{Number(v.acompanantes_dentro) > 0
            ? ` · dentro con ${v.acompanantes_dentro} ${Number(v.acompanantes_dentro) === 1 ? 'acompañante' : 'acompañantes'} (${1 + Number(v.acompanantes_dentro)} personas)`
            : ' · sigue dentro (solo)'}</span>
        )}
        {!v.dentro && v.ultima_entrada && (
          <span className="mc-inv-movs">🕓 Entró {cuandoFue(v.ultima_entrada)}{v.entro_con ? ` en el carro de ${v.entro_con}` : ''}{v.ultima_salida ? ` · 👋 Salió ${cuandoFue(v.ultima_salida)}` : ' · ya no está dentro'}</span>
        )}
        <span className="mc-inv-sub">{v.documento ? `${iconoDocumento(v.documento)} ${v.documento} · ` : ''}{v.placa_vehiculo ? `🚗 ${v.placa_vehiculo} · ` : ''}{v.codigo}</span>
        {/* Su WhatsApp: para llamarle o escribirle (p. ej., recordarle sus datos). */}
        <div className="mc-inv-tel">
          {v.telefono ? (
            <>
              <span>📱 {v.telefono}</span>
              <a className="boton-llamar" href={`tel:${String(v.telefono).startsWith('+') ? v.telefono : '+' + (numeroWhatsApp(v.telefono) || String(v.telefono).replace(/\D/g, ''))}`}>📞 Llamar</a>
              <button type="button" className="enlace" onClick={() => cambiarTelefono(v)} aria-label="Cambiar su WhatsApp">✏️</button>
            </>
          ) : sinAbrir(v) && !v.para_quien && !v.nombre_borrador ? (
            <button type="button" className="enlace" onClick={() => cambiarTelefono(v)}>✏️ Anotar a quién se la mandaste</button>
          ) : (
            <button type="button" className="enlace" onClick={() => cambiarTelefono(v)}>➕ Agregar su WhatsApp</button>
          )}
          {sinAbrir(v) && (v.para_quien || v.nombre_borrador) && !v.telefono && (
            <button type="button" className="enlace" onClick={() => cambiarTelefono(v)} aria-label="Cambiar a quién se la mandaste">✏️ Cambiar nombre</button>
          )}
          {/* ¿No recuerda a quién se la mandó? El código va en el enlace del mensaje. */}
          {sinAbrir(v) && !v.para_quien && !v.nombre_borrador && (
            <button type="button" className="enlace" onClick={() => buscarEnWhatsApp(v)}>🔍 ¿No recuerdas a quién? Búscala en WhatsApp</button>
          )}
        </div>
        {pista?.id === v.id && sinAbrir(v) && !v.para_quien && <p className="tel-contacto-ok mc-inv-pista" role="status">{pista.texto}</p>}
      </div>
      <div className="mc-inv-item-acc">
        <button className="wa chico" onClick={() => (Number(v.nombre_pendiente) === 1
          ? enviar(mensajeInvitacion(v.codigo, v.acompanantes, v.fecha_visita, v.fecha_hasta), v.telefono || '', 'la invitación')
          : compartir(v.nombre, v.codigo, v.acompanantes, !v.documento || !v.placa_vehiculo, v.telefono, v.fecha_visita, v.fecha_hasta))}>WhatsApp</button>
        <button type="button" className="secundario chico"
          onClick={() => setViendo({ codigo: v.codigo, titulo: Number(v.nombre_pendiente) === 1 ? 'Invitación (esperando sus datos)' : `Credencial de ${v.nombre}` })}>Ver</button>
        <button className="peligro chico" aria-label={`Quitar a ${Number(v.nombre_pendiente) === 1 ? 'esta invitación' : v.nombre}`}
          onClick={() => eliminar(v.id, Number(v.nombre_pendiente) === 1 ? '' : v.nombre)}>Quitar</button>
      </div>
    </div>
  );

  // Días + tablero de números (al inicio, con 0 si no hay) y la lista (abajo).
  const vistaDia = useMisVisitasDia({ lista, pintar, todas: <>
    <ResumenInvitados lista={lista} />
    {secciones.map((sec) => sec.items.length > 0 && (
      sec.plegada ? (
        <details key={sec.clave} className="mc-inv-seccion-plegada">
          <summary className={`mc-inv-seccion ${sec.clase || ''}`}>{sec.titulo} ({sec.cuenta ? sec.cuenta(sec.items) : sec.items.length})</summary>
          {sec.items.map(pintar)}
        </details>
      ) : (
        <section key={sec.clave}>
          <h4 className={`mc-inv-seccion ${sec.clase || ''}`}>{sec.titulo} ({sec.cuenta ? sec.cuenta(sec.items) : sec.items.length})</h4>
          {sec.ayuda && <p className="mc-inv-seccion-ayuda">{sec.ayuda}</p>}
          {sec.items.map(pintar)}
        </section>
      )
    ))}
  </> });

  return (
    <div className="card mc-inv">
      {vistaDia.cabecera}
      <p className="descripcion">Autoriza a tus invitados: crea su credencial y compártela. La presentan en el portón para entrar.</p>
      <InvitarWhatsApp alCrear={cargar} />
      <InvitarGrupo alCrear={() => { cargar(); setVerGrupos((n) => n + 1); }} />
      {/* Invitación individual escribiendo tú sus datos: en un cuadro, como los otros dos. */}
      {!formAbierto ? (
        <button type="button" className="inv-grupo-btn" onClick={() => setFormAbierto(true)}>
          <span aria-hidden="true">✍️</span>
          <span><strong>Escribir yo los datos del invitado</strong><small>Si ya tienes su nombre, cédula o placa: le creas la credencial al momento</small></span>
        </button>
      ) : (
      <div className="card inv-wa-panel mc-inv-form-panel">
      <p className="inv-wa-tit">✍️ Escribir los datos del invitado</p>
      {compartido && <p className={compartido.ok ? 'tel-contacto-ok' : 'tel-contacto-aviso'} role="status">{compartido.texto}</p>}
      <form className="mc-inv-form" onSubmit={crear}>
        <div className="fila">
          <div className="campo"><label htmlFor="inv-nombre">Nombre del invitado *</label>
            <NombreConContacto id="inv-nombre" value={form.nombre} onChange={(n) => set('nombre', n)} required
              onContacto={({ nombre, telefono }) => setForm((f) => ({ ...f, nombre: nombre || f.nombre, telefono: telefono || f.telefono }))} /></div>
          <div className="campo"><label>Documento (opcional)</label><input value={form.documento} onChange={(e) => set('documento', e.target.value)} placeholder={form.documento_tipo === 'pasaporte' ? 'Pasaporte' : 'Cédula'} />
            <label className="mc-check-pasaporte"><input type="checkbox" checked={form.documento_tipo === 'pasaporte'} onChange={(e) => set('documento_tipo', e.target.checked ? 'pasaporte' : '')} /> 🛂 Es pasaporte (extranjero)</label></div>
        </div>
        <div className="fila">
          <div className="campo"><label htmlFor="inv-tel">Teléfono (opcional)</label><CampoTelefono id="inv-tel" value={form.telefono} onChange={(t) => set('telefono', t)} /></div>
          <div className="campo"><label>Placa del vehículo (opcional)</label><input value={form.placa_vehiculo} onChange={(e) => set('placa_vehiculo', e.target.value)} placeholder="Placa" /></div>
        </div>
        <ElegirDia valor={form.fecha_visita} onChange={(f) => set('fecha_visita', f)} hasta={form.fecha_hasta} onHasta={(f) => set('fecha_hasta', f)} />
        <div className="campo">
          <label>¿Cuántas personas vienen con él o ella? (sin contarlo)</label>
          <input type="number" inputMode="numeric" min="0" max={MAX_ACOMPANANTES} value={form.acompanantes} onChange={(e) => set('acompanantes', e.target.value)} placeholder="0 = viene solo" />
        </div>
        {error && <p className="error">{error}</p>}
        <div className="mc-inv-form-acc">
          <button className="primario" disabled={enviando}>{enviando ? 'Generando...' : 'Generar credencial'}</button>
          <button type="button" className="secundario" onClick={() => { setFormAbierto(false); setError(null); }}>Cancelar</button>
        </div>
      </form>
      </div>
      )}

      {nuevo && (
        <div className="mc-inv-ok">
          <strong>✓ Credencial lista para {nuevo.nombre}{nuevo.acompanantes > 0 ? ` + ${nuevo.acompanantes} acompañante${nuevo.acompanantes === 1 ? '' : 's'}` : ''}</strong>
          <p className="descripcion">Compártela con tu invitado. La presenta en la entrada.</p>
          {nuevo.faltanDatos && (
            <p className="aviso-limite">⚠️ Envíale el <strong>enlace</strong>, no una foto: su código aparece cuando tu invitado escriba su cédula y la placa del vehículo. Si ya los sabes, puedes escribirlos tú en «Ver credencial».</p>
          )}
          <div className="mc-inv-acc">
            <button className="wa" onClick={() => compartir(nuevo.nombre, nuevo.codigo, nuevo.acompanantes, nuevo.faltanDatos, nuevo.telefono, nuevo.fecha, nuevo.hasta)}>Compartir por WhatsApp</button>
            <button className="secundario" onClick={() => copiar(nuevo.codigo)}>Copiar enlace</button>
            <button type="button" className="secundario" onClick={() => setViendo({ codigo: nuevo.codigo, titulo: `Credencial de ${nuevo.nombre}` })}>Ver credencial</button>
          </div>
        </div>
      )}

      {envio && <p className={envio.ok ? 'tel-contacto-ok' : 'tel-contacto-aviso'} role="status">{envio.texto}</p>}
      {viendo && <VisorCredencial codigo={viendo.codigo} titulo={viendo.titulo} alCerrar={() => { setViendo(null); cargar(); }} />}
      {telEditando && <TelefonoInvitado invitado={telEditando} onCerrar={() => setTelEditando(null)}
        onGuardado={(texto) => { setTelEditando(null); setEnvio({ ok: true, texto }); cargar(); }} />}

      <MisEnlacesGrupo version={verGrupos} alCambiar={cargar} />

      {lista.length > 0 && (
        <div className="mc-inv-lista">
          {vistaDia.cuerpo && <h3>Invitados autorizados</h3>}
          {vistaDia.cuerpo}
        </div>
      )}
    </div>
  );
}

// Núcleo familiar: cónyuge e hijos del residente, cada uno con su credencial
// de acceso (QR) para entrar al proyecto.
const PARENTESCOS = [
  { v: 'conyuge', t: 'Cónyuge' }, { v: 'hijo', t: 'Hijo' }, { v: 'hija', t: 'Hija' },
  { v: 'padre', t: 'Padre' }, { v: 'madre', t: 'Madre' }, { v: 'otro', t: 'Otro familiar' },
];
const etiquetaParentesco = (v) => PARENTESCOS.find((p) => p.v === v)?.t || v || '';

function NucleoFamiliar() {
  const [lista, setLista] = useState([]);
  const [form, setForm] = useState({ nombre: '', parentesco: 'conyuge', documento: '', telefono: '' });
  const [nuevo, setNuevo] = useState(null);
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  const [envio, setEnvio] = useState(null); // aviso de cómo terminó el envío por WhatsApp
  const [viendo, setViendo] = useState(null); // { codigo, titulo } de la credencial abierta en el portal
  const cargar = () => api.get('/mi-cuenta/familia').then(setLista).catch(() => {});
  useEffect(() => { cargar(); }, []);
  const credUrl = (codigo) => `${window.location.origin}/credencial/${codigo}`;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function crear(e) {
    e.preventDefault();
    if (!form.nombre.trim()) { setError('Escribe el nombre del familiar.'); return; }
    setEnviando(true); setError(null);
    try {
      const r = await api.post('/mi-cuenta/familia', form);
      setNuevo({ nombre: form.nombre.trim(), codigo: r.codigo, telefono: form.telefono });
      setForm({ nombre: '', parentesco: 'conyuge', documento: '', telefono: '' });
      cargar();
    } catch (err) { setError(err.message); }
    finally { setEnviando(false); }
  }
  async function eliminar(id, nombre) {
    if (!confirm(`¿Quitar a ${nombre || 'este familiar'}? Perderá su credencial de acceso.`)) return;
    try { await api.del(`/mi-cuenta/familia/${id}`); cargar(); } catch (e) { setError(e.message); alert(e.message); }
  }
  function compartir(nombre, codigo, telefono = '') {
    const texto = `Hola ${nombre}, aquí está tu credencial de acceso al Centro de Retiro Lomas Lindas. Preséntala en la entrada: ${credUrl(codigo)}`;
    setEnvio(null);
    enviarPorWhatsApp(texto, { telefono: numeroWhatsApp(telefono) || '' }).then((r) => setEnvio(avisoEnvio(r)));
  }

  return (
    <div className="card mc-inv">
      <p className="descripcion">Registra a tu cónyuge, hijos u otros familiares que viven contigo. Cada uno recibe su credencial de acceso al proyecto.</p>
      <form className="mc-inv-form" onSubmit={crear}>
        <div className="fila">
          <div className="campo"><label htmlFor="fam-nombre">Nombre del familiar *</label>
            <NombreConContacto id="fam-nombre" value={form.nombre} onChange={(n) => set('nombre', n)} required
              onContacto={({ nombre, telefono }) => setForm((f) => ({ ...f, nombre: nombre || f.nombre, telefono: telefono || f.telefono }))} /></div>
          <div className="campo"><label>Parentesco</label>
            <select value={form.parentesco} onChange={(e) => set('parentesco', e.target.value)}>
              {PARENTESCOS.map((p) => <option key={p.v} value={p.v}>{p.t}</option>)}
            </select>
          </div>
        </div>
        <div className="fila">
          <div className="campo"><label>Documento (opcional)</label><input value={form.documento} onChange={(e) => set('documento', e.target.value)} placeholder="Cédula / ID" /></div>
          <div className="campo"><label htmlFor="fam-tel">Teléfono (opcional)</label><CampoTelefono id="fam-tel" value={form.telefono} onChange={(t) => set('telefono', t)} /></div>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="primario" style={{ marginTop: 10 }} disabled={enviando}>{enviando ? 'Guardando...' : 'Agregar familiar'}</button>
      </form>

      {nuevo && (
        <div className="mc-inv-ok">
          <strong>✓ Credencial lista para {nuevo.nombre}</strong>
          <p className="descripcion">Compártela para que entre al proyecto.</p>
          <div className="mc-inv-acc">
            <button className="wa" onClick={() => compartir(nuevo.nombre, nuevo.codigo, nuevo.telefono)}>Compartir por WhatsApp</button>
            <button type="button" className="secundario" onClick={() => setViendo({ codigo: nuevo.codigo, titulo: `Credencial de ${nuevo.nombre}` })}>Ver credencial</button>
          </div>
        </div>
      )}

      {envio && <p className={envio.ok ? 'tel-contacto-ok' : 'tel-contacto-aviso'} role="status">{envio.texto}</p>}
      {viendo && <VisorCredencial codigo={viendo.codigo} titulo={viendo.titulo} alCerrar={() => setViendo(null)} />}

      {lista.length > 0 && (
        <div className="mc-inv-lista">
          <h3>Mi familia</h3>
          {lista.map((f) => (
            <div key={f.id} className="mc-inv-item">
              <div className="mc-inv-datos">
                <NombreCorregible ruta={`/mi-cuenta/familia/${f.id}/nombre`} nombre={f.nombre} alGuardar={cargar} />
                <span className="mc-inv-sub">{etiquetaParentesco(f.parentesco)}{f.documento ? ` · ${iconoDocumento(f.documento)} ${f.documento}` : ''}</span>
              </div>
              <div className="mc-inv-item-acc">
                <button className="wa chico" onClick={() => compartir(f.nombre, f.codigo, f.telefono)}>WhatsApp</button>
                <button type="button" className="secundario chico" onClick={() => setViendo({ codigo: f.codigo, titulo: `Credencial de ${f.nombre}` })}>Ver</button>
                <button className="peligro chico" aria-label={`Quitar a ${f.nombre}`} onClick={() => eliminar(f.id, f.nombre)}>Quitar</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Mensaje de sección vacía.
function Vacio({ texto }) {
  return <div className="card"><p className="descripcion" style={{ margin: 0 }}>{texto}</p></div>;
}

// «7 de diciembre de 2026» (fecha AAAA-MM-DD) y «diciembre de 2027» (mes AAAA-MM).
const diaLargo = (f) => {
  const d = new Date(`${String(f).slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? String(f) : d.toLocaleDateString('es-DO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};
const mesLargo = (ym) => {
  const d = new Date(`${ym}-15T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? String(ym) : d.toLocaleDateString('es-DO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

// Tarjeta de saldo de cuotas de mantenimiento. Debajo (7-dic-2026): la fecha
// del balance, el último pago registrado y, si no debe nada, hasta qué mes
// están pagadas sus cuotas (si es un mes futuro, pagó por adelantado).
function TarjetaSaldo({ datos }) {
  const hasta = datos.pagado_hasta;
  const adelantado = hasta && hasta > hoyRD().slice(0, 7);
  return (
    <div className="mc-saldo card">
      <div className="etiqueta">Saldo pendiente de cuotas de mantenimiento</div>
      <div className={`mc-monto ${datos.saldo > 0 ? 'rojo' : 'verde'}`}>{dinero(datos.saldo)}</div>
      <div className="mc-nota">
        {datos.saldo > 0 ? `Tienes ${datos.pendientes} cuota(s) por pagar.` : 'Estás al día. ¡Gracias!'}
        {' · '}Total pagado: {dinero(datos.pagado)}
      </div>
      {hasta && (
        <div className={`mc-pagado-hasta${adelantado ? ' adelantado' : ''}`}>
          ✅ {adelantado ? 'Pagado por adelantado hasta' : 'Cuotas pagadas hasta'} <strong>{mesLargo(hasta)}</strong>
        </div>
      )}
      {datos.fecha_balance && (
        <div className="mc-fecha-balance">
          Balance al {diaLargo(datos.fecha_balance)}
          {datos.ultimo_pago ? ` · Último pago registrado: ${diaLargo(datos.ultimo_pago)}` : ''}
          {datos.saldo > 0 && <><br />¿Pagaste y no aparece? Envía el comprobante a la oficina desde «Estado de cuenta» → «Cómo pagar tu cuota».</>}
        </div>
      )}
    </div>
  );
}

// Inicio del portal: los recuadros que la persona ancló (o los de su rol), con
// el mismo comportamiento que el portal del personal (lib/inicio.jsx).
// Las ventanitas (garita, energía…) se abren aquí; el estado vive en MiCuenta
// para que también se abran desde el menú ☰.
function InicioResumen({ datos, ir, esInq, ventana, setVentana }) {
  const { usuario } = useAuth();
  const [guia, setGuia] = useState(null); // { src, titulo } de la guía abierta dentro del portal
  const [editando, setEditando] = useState(false);

  // La garita: llamar y WhatsApp (con un mensaje ya iniciado: quién reporta y de qué propiedad).
  const garita = datos.garita;
  const wa = garita ? numeroWhatsApp(garita) : null;
  const propiedad = datos.propietario?.propiedad;
  const textoGarita = `Hola, garita. Soy ${usuario?.nombre || ''}${propiedad ? ` (${propiedad})` : ''}. Quiero reportar: `;

  const tocar = (m) => (m.tipo === 'ventana' ? setVentana(m.clave) : ir(m.clave));

  const titulos = { garita: '🚨 Reportar a la garita', energia: '⚡ Energía', clima: '🌤️ Clima', directiva: '🏛️ Junta Directiva', recordatorios: '🔔 Recordatorios', guia: '📘 Aprende a usar tu portal' };

  return (
    <>
      {/* Instalar la app: visible en el Inicio hasta que la instale. */}
      {!editando && <TarjetaInstalar />}
      {/* Si hay una elección abierta, la votación va primero (solo propietarios). */}
      {!editando && !esInq && <VotacionDirectiva />}
      <InicioRecuadros tocar={tocar} alEditar={setEditando} textoRestablecer="Restablecer inicio original" />

      {ventana && (
        <div className="modal-fondo ph-fondo" role="dialog" aria-modal="true" onClick={() => setVentana(null)}>
          <div className="modal ph-modal mc-ventana" onClick={(e) => e.stopPropagation()}>
            <div className="mc-ventana-cab">
              <h3>{titulos[ventana]}</h3>
              <button type="button" className="secundario chico" onClick={() => setVentana(null)}>Cerrar</button>
            </div>
            {ventana === 'garita' && (
              <>
                <p className="descripcion">Incidentes, ruidos, personas sospechosas o cualquier novedad · {garita}</p>
                <div className="mc-garita-btns">
                  <a className="mc-garita-llamar" href={`tel:${numeroParaMarcar(garita)}`}>📞 Llamar</a>
                  {wa && <a className="mc-garita-wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(textoGarita)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
                </div>
                <button type="button" className="av-link mc-garita-den" onClick={() => { setVentana(null); ir('denuncias'); }}>📣 ¿No es urgente? Haz una denuncia con fotos y seguimiento →</button>
              </>
            )}
            {ventana === 'energia' && <Energia residente />}
            {ventana === 'clima' && <Clima />}
            {ventana === 'directiva' && <DirectivaInicio directiva={datos.directiva} />}
            {ventana === 'recordatorios' && (
              <>
                <p className="descripcion">{esInq ? 'Te avisamos de las actividades de la asociación y del pago de tus servicios.' : 'Te avisamos de tus cuotas, las actividades de la asociación y el pago de tus servicios.'}</p>
                <ActivarNotificaciones />
                <VincularTelegram />
              </>
            )}
            {ventana === 'guia' && (
              <>
                <p className="descripcion">La guía breve tiene lo esencial: invitar por WhatsApp, tu pase, avisar a la garita{esInq ? '' : ' y tus cuotas'}. La guía con fotos explica todo el portal.</p>
                <div className="mc-cap-botones">
                  <button type="button" className="primario-link" onClick={() => { setVentana(null); setGuia({ src: esInq ? '/guia-inquilino.html' : '/guia-propietario.html', titulo: 'Guía con fotos' }); }}>📘 Guía con fotos</button>
                  <button type="button" className="secundario-link" onClick={() => { setVentana(null); setGuia({ src: esInq ? '/guia-breve.html?inquilino' : '/guia-breve.html', titulo: 'Guía breve' }); }}>Guía breve</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {guia && <VisorCredencial src={guia.src} titulo={guia.titulo} alCerrar={() => setGuia(null)} />}
    </>
  );
}

// Directiva vigente en el Inicio del portal: foto, nombre, cargo y profesión.
function DirectivaInicio({ directiva }) {
  const miembros = directiva?.miembros || [];
  if (!miembros.length) return null;
  const iniciales = (n) => String(n || '?').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <section className="card mc-directiva">
      <div className="mc-directiva-cab">
        <span className="mc-directiva-etq">Junta Directiva</span>
        <h3>Directiva {directiva.periodo || '2026–2028'}</h3>
      </div>
      <div className="mc-directiva-lista">
        {miembros.map((m) => (
          <div key={`${m.cargo}-${m.nombre}`} className="mc-directiva-m">
            {m.foto
              ? <img src={m.foto} alt={m.nombre} loading="lazy" />
              : <div className="mc-directiva-ini" aria-hidden="true">{iniciales(m.nombre)}</div>}
            <strong>{m.nombre}</strong>
            <span className="mc-directiva-cargo">{m.cargo}</span>
            {m.profesion && <span className="mc-directiva-prof">{m.profesion}</span>}
          </div>
        ))}
      </div>
      {miembros.length > 3 && <div className="mc-directiva-pista">Desliza para ver a todos →</div>}
    </section>
  );
}

// Mi perfil: datos personales, foto del carnet/frente y datos de acceso.
function MiPerfil({ datos, usuario }) {
  const p = datos.propietario || {};
  const TIPOS = { solar: 'Solar', edificado: 'Edificado' };
  const foto = p.fotos?.[0];
  const fila = (etq, val) => val ? <div className="mc-perfil-fila"><span>{etq}</span><strong>{val}</strong></div> : null;
  // El inquilino ve sus propios datos y los de la propiedad que ocupa.
  if (datos.es_inquilino) {
    return (
      <div className="mc-perfil">
        <div className="card mc-perfil-cab">
          <div className="mc-perfil-foto mc-perfil-foto-vacia">{(usuario.nombre || '?').slice(0, 1)}</div>
          <div>
            <h3 style={{ margin: '0 0 2px' }}>{usuario.nombre}</h3>
            <div className="mc-perfil-carnet">Inquilino</div>
          </div>
        </div>
        <div className="card">
          <h4 className="mc-perfil-tit">Propiedad que ocupas</h4>
          {fila('Propiedad', p.propiedad)}
          {fila('Tipo', TIPOS[p.tipo_propiedad] || p.tipo_propiedad)}
          {fila('Propietario', p.nombre)}
        </div>
        <div className="card">
          <h4 className="mc-perfil-tit">Datos de acceso</h4>
          {fila('Usuario', usuario.email)}
          <p className="descripcion">Tu pase de acceso (QR) es personal y está en «Mi pase de acceso». Se renueva solo; no lo compartas.</p>
          <p className="descripcion">🔒 La app anota la fecha y el tiempo de cada vez que entras. Solo la administración lo ve.</p>
        </div>
        <PreferenciasTemas />
      </div>
    );
  }
  return (
    <div className="mc-perfil">
      <div className="card mc-perfil-cab">
        {foto
          ? <img className="mc-perfil-foto" src={foto} alt="Foto de la propiedad/carnet" />
          : <div className="mc-perfil-foto mc-perfil-foto-vacia">{(p.nombre || '?').slice(0, 1)}</div>}
        <div>
          <h3 style={{ margin: '0 0 2px' }}>{p.nombre}</h3>
          {p.carnet && <div className="mc-perfil-carnet">Carnet N.º {p.carnet}</div>}
        </div>
      </div>
      <div className="card">
        <h4 className="mc-perfil-tit">Datos personales</h4>
        {fila('Cédula', p.documento)}
        {fila('Propiedad', p.propiedad)}
        {fila('Tipo', TIPOS[p.tipo_propiedad] || p.tipo_propiedad)}
        {fila('Teléfono', p.telefono && <Telefono numero={p.telefono} />)}
        {fila('Móvil', p.movil && <Telefono numero={p.movil} />)}
        {fila('Correo', p.email)}
        {fila('Dirección', p.direccion)}
        {!p.documento && !p.telefono && !p.email && <p className="descripcion">Tu administración puede completar tus datos. Si algo está incorrecto, comunícate con la oficina.</p>}
      </div>
      <div className="card">
        <h4 className="mc-perfil-tit">Datos de acceso</h4>
        {fila('Usuario', usuario.email)}
        <p className="descripcion">Tu pase de acceso (QR) está en la sección «Mi pase de acceso». Se renueva solo; no lo compartas.</p>
        <p className="descripcion">🔒 La app anota la fecha y el tiempo de cada vez que entras. Solo la administración lo ve.</p>
      </div>
      <PreferenciasTemas />
    </div>
  );
}

// Cómo pagar la cuota: cuentas bancarias + instrucciones (configurables por el admin).
function ComoPagar({ pago }) {
  if (!pago) return null;
  const { cuentas = [], titular, instrucciones, whatsapp, correo } = pago;
  if (cuentas.length === 0 && !instrucciones) return null;
  const TIPO = { ahorros: 'Ahorros', corriente: 'Corriente' };
  const waLink = whatsapp ? `https://wa.me/${String(whatsapp).replace(/[^\d]/g, '')}` : null;
  const copiar = (t) => { try { navigator.clipboard.writeText(t); } catch { /* */ } };
  return (
    <div className="card mc-pagar">
      <h4 className="mc-perfil-tit">Cómo pagar tu cuota</h4>
      {cuentas.length > 0 && (
        <div className="mc-cuentas">
          {cuentas.map((c, i) => (
            <div key={i} className="mc-cuenta">
              <div className="mc-cuenta-banco">{c.nombre}{c.tipo_cuenta ? ` · ${TIPO[c.tipo_cuenta] || c.tipo_cuenta}` : ''}</div>
              <div className="mc-cuenta-num">
                <strong>{c.numero || '—'}</strong>
                {c.numero && <button type="button" className="secundario chico" onClick={() => copiar(c.numero)}>Copiar</button>}
              </div>
              {(c.titular || titular) && <div className="mc-cuenta-titular">A nombre de: {c.titular || titular}</div>}
            </div>
          ))}
        </div>
      )}
      {instrucciones && <p className="descripcion mc-pagar-inst">{instrucciones}</p>}
      {(waLink || correo) && (
        <div className="mc-pagar-contacto">
          {waLink && <a className="wa" href={waLink} target="_blank" rel="noreferrer">Enviar comprobante por WhatsApp</a>}
          {correo && <a className="secundario-link" href={`mailto:${correo}?subject=${encodeURIComponent('Comprobante de pago de cuota')}`}>Enviar por correo</a>}
        </div>
      )}
    </div>
  );
}

// Estado de cuenta: saldo + cómo pagar + detalle de cuotas (pendientes y pagados).
function EstadoCuenta({ datos }) {
  const pendientes = (datos.facturas || []).filter((f) => f.estado === 'pendiente' || f.estado === 'vencida');
  return (
    <div className="mc-estado">
      <TarjetaSaldo datos={datos} />
      <ComoPagar pago={datos.pago} />
      {pendientes.length > 0 && (
        <div className="card mc-pend">
          <h4 className="mc-perfil-tit">Meses / cuotas pendientes</h4>
          <ul className="mc-pend-lista">
            {pendientes.map((f) => (
              <li key={f.id}>
                <span>{f.concepto}{f.fecha_vencimiento ? ` · vence ${fecha(f.fecha_vencimiento)}` : ''}</span>
                <strong>{dinero(f.monto)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
      <h4 className="mc-perfil-tit">Historial de cuotas</h4>
      <div className="tabla-wrap">
        {(!datos.facturas || datos.facturas.length === 0) ? (
          <div className="vacio">Aún no hay cuotas registradas.</div>
        ) : (
          <table className="tabla-resp">
            <thead>
              <tr><th>Concepto</th><th>Emisión</th><th>Vence</th><th>Monto</th><th>Estado</th></tr>
            </thead>
            <tbody>
              {datos.facturas.map((f) => (
                <tr key={f.id}>
                  <td>{f.concepto}</td>
                  <td>{fecha(f.fecha_emision)}</td>
                  <td>{fecha(f.fecha_vencimiento)}</td>
                  <td style={{ fontWeight: 600 }}>{dinero(f.monto)}</td>
                  <td><Badge estado={f.estado} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="mc-pie">Para registrar un pago o aclarar un cargo, comunícate con la administración del centro.</p>
    </div>
  );
}

// Lista de empleados del propietario.
function EmpleadosLista({ empleados }) {
  const [viendo, setViendo] = useState(null); // credencial abierta dentro del portal
  // Tarjetas (no tabla): se leen bien en el celular.
  return (
    <div className="mc-empleados">
      {viendo && <VisorCredencial codigo={viendo.codigo} titulo={viendo.titulo} alCerrar={() => setViendo(null)} />}
      {empleados.map((e) => (
        <article key={e.id} className="card mc-empleado">
          <div className="mc-empleado-cab">
            {e.foto
              ? <img src={e.foto} alt="" className="mc-empleado-foto" />
              : <span className="mc-empleado-foto mc-empleado-sin">👷</span>}
            <div>
              <strong>{e.nombre}</strong>
              <div className="mc-empleado-sub">
                {[PUESTO[e.puesto] || e.puesto, e.carnet ? `Carné ${e.carnet}` : null].filter(Boolean).join(' · ') || 'Empleado'}
              </div>
            </div>
          </div>
          {e.dependientes?.length > 0 && (
            <div className="mc-empleado-dep">Puede entrar con: {e.dependientes.map((d) => d.nombre + (d.parentesco ? ` (${d.parentesco})` : '')).join(', ')}</div>
          )}
          <div className="mc-empleado-acc">
            {e.telefono && <Telefono numero={e.telefono} />}
            {e.codigo && <button type="button" className="mc-doc-link mc-link-boton" onClick={() => setViendo({ codigo: e.codigo, titulo: `Credencial de ${e.nombre}` })}>Ver credencial</button>}
          </div>
        </article>
      ))}
    </div>
  );
}

// Normativas: documentos agrupados por categoría (estatutos, convivencia, etc.).
function NormativasVista({ docs, fundamentos }) {
  return (
    <>
      <p className="descripcion">Estatutos, reglamentos, normas de convivencia y de medio ambiente, y resoluciones de la Directiva y de las asambleas. Presiona una categoría para ver sus documentos.</p>
      <div className="mc-cats">
        {agruparDocumentos(docs).map(([cat, lista]) => (
          <GrupoCategoria key={cat} categoria={cat} docs={lista} fundamento={fundamentos?.[cat]} estatutoHref={estatutoHref(docs)} />
        ))}
      </div>
    </>
  );
}

// Contenido editorial (Historia / Actividades / Contactos) basado en documentos
// de una categoría. El administrador los publica desde «Normas y reglamentos».
function ContenidoCategoria({ docs, vacioTexto, lineas = false }) {
  if (!docs || docs.length === 0) return <Vacio texto={vacioTexto} />;
  const ordenados = [...docs].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (Number(a.orden) - Number(b.orden)));
  // Fotos subidas desde la Agenda (mismo actividad_id): una sola tarjeta con
  // todas sus fotos, no una tarjeta por foto.
  const lista = [];
  const grupo = new Map();
  for (const d of ordenados) {
    const k = d.actividad_id ? Number(d.actividad_id) : null;
    if (k && grupo.has(k)) { grupo.get(k).extras.push(d); continue; }
    const item = { ...d, extras: [] };
    if (k) grupo.set(k, item);
    lista.push(item);
  }
  const esImg = (x) => /\.(jpe?g|png|webp|gif)$/i.test(x?.archivo || '');
  return (
    <div className="mc-contenido">
      {lista.map((d) => {
        // Si el archivo es una imagen (foto de una actividad), se muestra directamente.
        const esImagen = esImg(d);
        const destino = esImagen ? d.enlace : (d.archivo || d.enlace);
        return (
          <article key={d.id} className="card mc-articulo">
            {d.titulo && <h3 style={{ marginTop: 0 }}>{d.titulo}</h3>}
            {d.fecha && <div className="mc-doc-fecha">{fecha(d.fecha)}</div>}
            {esImagen && (
              <EnlaceVisor href={d.archivo} titulo={d.titulo || 'Foto'}>
                <img className="mc-articulo-img" src={d.archivo} alt={d.titulo || 'Foto'} loading="lazy" />
              </EnlaceVisor>
            )}
            {d.extras.filter(esImg).map((x) => (
              <EnlaceVisor key={x.id} href={x.archivo} titulo={x.titulo || d.titulo || 'Foto'}>
                <img className="mc-articulo-img" src={x.archivo} alt={x.titulo || d.titulo || 'Foto'} loading="lazy" />
              </EnlaceVisor>
            ))}
            {d.descripcion && (lineas
              // Contactos: cada dato («Tel. …», «WhatsApp: …», «Correo: …») en su línea.
              ? <div className="mc-contacto-lineas">{String(d.descripcion).split(/\s+·\s+/).map((l, k) => <div key={k}><TextoConTelefonos texto={l} /></div>)}</div>
              : <p className="descripcion"><TextoConTelefonos texto={d.descripcion} /></p>)}
            {d.contenido && <div className="mc-doc-texto"><TextoConTelefonos texto={d.contenido} /></div>}
            {destino && <EnlaceVisor className="mc-doc-link" href={destino} titulo={d.titulo}>Ver documento</EnlaceVisor>}
          </article>
        );
      })}
    </div>
  );
}

// «Actividades realizadas» con el mismo filtro y calendario de la Agenda:
// Todas, Hoy, Esta semana, Este mes, un día tocado o un periodo marcado.
function ActividadesRealizadas({ docs }) {
  const hoy = aISO(new Date());
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [periodo, setPeriodo] = useState(null);
  const [eligiendo, setEligiendo] = useState(null);
  if (!docs || docs.length === 0) return <ContenidoCategoria docs={docs} vacioTexto="Aún no hay actividades realizadas publicadas. Las próximas están en la Agenda." />;
  function elegir(k) {
    if (k === 'periodo') { setEligiendo(eligiendo ? null : { desde: null }); return; }
    setEligiendo(null);
    setMes(hoy.slice(0, 7));
    setPeriodo(k === 'todas' ? null : rangoRapido(k));
  }
  const activo = eligiendo ? 'periodo' : periodo ? (periodo.clave === 'dia' ? null : periodo.clave) : 'todas';
  // Puntitos del calendario: una por actividad (las fotos de una misma actividad cuentan una vez).
  const puntosDe = (c) => {
    const vistas = new Set();
    return docs.filter((d) => d.fecha === c).filter((d) => { const k = d.actividad_id ? `a${d.actividad_id}` : `d${d.id}`; if (vistas.has(k)) return false; vistas.add(k); return true; })
      .map((d) => ({ id: d.id }));
  };
  const lista = docs.filter((d) => enPeriodo(d.fecha, periodo));
  const titulo = !periodo ? 'Todas las actividades realizadas'
    : periodo.clave === 'hoy' ? `Hoy, ${textoPeriodo(periodo)}`
      : periodo.clave === 'semana' ? `Esta semana (${textoPeriodo(periodo).replace(/^Del /, 'del ')})`
        : periodo.clave === 'mes' ? `Este mes (${textoPeriodo(periodo).replace(/^Del /, 'del ')})`
          : textoPeriodo(periodo);
  return (
    <div className="agenda">
      <FiltroPeriodo activo={activo} onElegir={elegir} conTodas />
      <CalendarioPeriodo mes={mes} onMes={setMes} marca={periodo} eligiendo={eligiendo} onCancelar={() => setEligiendo(null)}
        onTocarDia={(c) => tocarDiaPeriodo(c, { eligiendo, setEligiendo, periodo, setPeriodo })} puntosDe={puntosDe} />
      <div className="ag-lista-cab">
        <h3>{titulo}</h3>
        {periodo && <button type="button" className="av-link" onClick={() => setPeriodo(null)}>✕ Quitar filtro</button>}
      </div>
      <ContenidoCategoria docs={lista} vacioTexto={periodo?.clave === 'dia'
        ? 'No hay fotos de actividades este día. Toca un día con puntito en el calendario o «Todas» para verlas todas.'
        : 'No hay actividades realizadas en estas fechas. Toca «Todas» para verlas todas o «📅 Elegir periodo» para buscar en otras fechas.'} />
    </div>
  );
}

// Categorías que son contenido editorial (van en su propia sección, no en Normativas).
const CATS_CONTENIDO = ['historia', 'actividades', 'contactos', 'informes'];

// Portal del propietario: navegación con menú hamburguesa y vistas.
export default function MiCuenta() {
  return <InicioProvider><MiCuentaInterno /></InicioProvider>;
}

function MiCuentaInterno() {
  const { usuario, logout } = useAuth();
  const ini = useInicio();
  const [ventana, setVentana] = useState(null); // ventanita del Inicio (garita, energía…)
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  // Abre directo una sección si viene en el enlace (p. ej. desde una notificación: /?vista=agenda).
  const [vista, setVista] = useState(() => {
    const v = new URLSearchParams(window.location.search).get('vista');
    if (v) { try { window.history.replaceState(null, '', '/'); } catch { /* */ } }
    return v || 'inicio';
  });
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [sinRed, setSinRed] = useState(false); // abierto sin internet (p. ej. en el portón)

  useEffect(() => {
    const cargarDatos = () => api.get('/mi-cuenta')
      .then((d) => { setDatos(d); setError(null); setSinRed(false); prepararPaseSinInternet(usuario?.id); })
      .catch((e) => { if (e.sinConexion) setSinRed(true); else setError(e.message); });
    cargarDatos();
    // Cuando vuelve la señal, se carga lo que faltaba.
    window.addEventListener('online', cargarDatos);
    return () => window.removeEventListener('online', cargarDatos);
  }, []);

  // «Atrás» del celular: de una sección vuelve al Inicio (antes cerraba la app).
  // Cada sección que se abre desde el Inicio queda en el historial.
  useEffect(() => {
    if (vista !== 'inicio' && !window.history.state?.vistaPortal) {
      try { window.history.pushState({ vistaPortal: vista }, ''); } catch { /* */ }
    }
    const alAtras = (e) => { setVista(e.state?.vistaPortal || 'inicio'); setMenuAbierto(false); };
    window.addEventListener('popstate', alAtras);
    return () => window.removeEventListener('popstate', alAtras);
  }, []);

  const docs = datos?.documentos || [];
  const docsNormativas = docs.filter((d) => !CATS_CONTENIDO.includes(d.categoria));
  const docsCat = (c) => docs.filter((d) => d.categoria === c);
  const esInq = datos?.es_inquilino;

  // El menú ☰ es «todos los programas»: sale del catálogo que da el servidor
  // (según sea propietario o inquilino) y cada opción se puede anclar al Inicio.
  const abrirDesdeMenu = (m) => {
    if (m.tipo === 'ventana') { ir('inicio'); setVentana(m.clave); } else ir(m.clave);
  };

  const ir = (clave) => {
    setMenuAbierto(false);
    try {
      const enSeccion = !!window.history.state?.vistaPortal;
      if (clave === 'inicio') {
        if (enSeccion) window.history.back(); // el «popstate» pone el Inicio
        else setVista('inicio');
      } else if (clave !== vista) {
        // De sección a sección se reemplaza: «Atrás» siempre lleva al Inicio.
        if (enSeccion) window.history.replaceState({ vistaPortal: clave }, '');
        else window.history.pushState({ vistaPortal: clave }, '');
        setVista(clave);
      }
    } catch { setVista(clave); }
    try { window.scrollTo(0, 0); } catch { /* */ }
  };
  const tituloVista = ini.porClave.get(vista)?.t || '';

  return (
    <div className="micuenta portal">
      <header className="mc-top">
        <div className="mc-top-izq">
          <button className="mc-ham" onClick={() => setMenuAbierto((v) => !v)} aria-label="Abrir menú">☰</button>
          <div className="mc-marca">
            <img src="/emblema.png" alt="Lomas Lindas" />
            <div>
              <strong>Lomas Lindas</strong>
              <span>{usuario.rol === 'inquilino' ? 'Portal del inquilino' : 'Portal del propietario'}</span>
            </div>
          </div>
        </div>
        <div className="mc-top-centro">
          <strong>Lomas Lindas</strong>
          <span>{usuario.rol === 'inquilino' ? 'Portal del inquilino' : 'Portal del propietario'}</span>
        </div>
        <div className="mc-user">
          <Avisos irVista={ir} />
          <span className="mc-user-nom">{usuario.nombre}</span>
          <button className="secundario mc-salir" onClick={() => confirmarSalida() && logout()}>Salir</button>
        </div>
      </header>

      {menuAbierto && <div className="mc-overlay" onClick={() => setMenuAbierto(false)} />}
      <aside className={`mc-drawer ${menuAbierto ? 'abierto' : ''}`}>
        {/* Instalar la app en el celular (icono en la pantalla de inicio).
            Solo aparece mientras no está instalada. */}
        <div className="mc-drawer-pie"><InstalarApp /></div>
        <nav>
          <button className={vista === 'inicio' ? 'activo' : ''} onClick={() => ir('inicio')}>
            <span className="mc-drawer-ic" aria-hidden="true">🏠</span>
            <span>Inicio</span>
          </button>
          {!ini.cargado && (
            <p className="mc-menu-aviso">
              {ini.errorCarga ? <>No se pudo cargar el menú. Revisa tu internet y toca <button type="button" className="av-link" onClick={ini.cargar}>Reintentar</button>.</> : 'Cargando el menú…'}
            </p>
          )}
          {ini.grupos.map((g) => (
            <div key={g.grupo} className="mc-menu-grupo">
              <h4>{g.i} {g.grupo}</h4>
              {ini.catalogo.filter((m) => m.grupo === g.grupo).map((m) => {
                const anclado = ini.anclado(m.clave);
                return (
                  <div key={m.clave} className="mc-menu-fila">
                    <button className={vista === m.clave ? 'activo' : ''} onClick={() => abrirDesdeMenu(m)}>
                      <span className="mc-drawer-ic" aria-hidden="true"><IconoModulo i={m.i} /></span>
                      <span>{m.t}</span>
                    </button>
                    <button type="button" className={`mc-anclar ${anclado ? 'anclado' : ''}`}
                      onClick={() => (anclado ? ini.quitar(m.clave) : ini.anclar(m.clave))}
                      aria-label={anclado ? `Quitar «${m.t}» del inicio` : `Anclar «${m.t}» al inicio`}
                      title={anclado ? 'Quitar del inicio' : 'Anclar al inicio'}>
                      {anclado ? '📌 Quitar' : '📌 Anclar'}
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="mc-version">Versión {VERSION}</div>
      </aside>

      <main className="mc-main">
        {error && <p className="error">{error}</p>}
        <p className="mc-version-pie">Versión {VERSION}</p>
        {!datos && sinRed ? (
          // Sin internet: el pase de acceso funciona igual (lo crea el celular).
          vista === 'pase' ? (
            <>
              <div className="mc-vista-cab">
                <button type="button" className="mc-volver" onClick={() => ir('inicio')} aria-label="Volver al inicio">← Inicio</button>
                <h2 className="mc-vista-tit">Mi pase de acceso</h2>
              </div>
              <PaseAcceso />
            </>
          ) : (
            <div className="card mc-sin-red">
              <strong>📶 Estás sin internet</strong>
              <p className="descripcion">Tu pase de acceso funciona igual, sin señal. Lo demás del portal aparecerá cuando vuelva el internet.</p>
              <button type="button" className="primario" onClick={() => ir('pase')}>🎫 Abrir mi pase de acceso</button>
            </div>
          )
        ) : !datos ? (
          <div className="cargando">Cargando...</div>
        ) : (
          <>
            {vista !== 'inicio' && (
              <div className="mc-vista-cab">
                <button type="button" className="mc-volver" onClick={() => ir('inicio')} aria-label="Volver al inicio">← Inicio</button>
                <h2 className="mc-vista-tit">{tituloVista}</h2>
              </div>
            )}
            {vista === 'inicio' && <InicioResumen datos={datos} ir={ir} esInq={esInq} ventana={ventana} setVentana={setVentana} />}
            {vista === 'perfil' && <MiPerfil datos={datos} usuario={usuario} />}
            {vista === 'pase' && <PaseAcceso />}
            {vista === 'cuenta' && !esInq && <EstadoCuenta datos={datos} />}
            {vista === 'familia' && <NucleoFamiliar />}
            {/* Si la actividad ya pasó, la agenda abre sus detalles con las fotos de ese día. */}
            {vista === 'agenda' && <Agenda fotosDe={(f) => docsCat('actividades').filter((d) => d.fecha === f)} verRealizadas={() => ir('actividades')} irPreferencias={() => ir('perfil')} />}
            {vista === 'actividades' && <ActividadesRealizadas docs={docsCat('actividades')} />}
            {vista === 'servicios' && <MisServicios />}
            {vista === 'proveedores' && <DirectorioProveedores propiedad={datos.propietario?.propiedad} />}
            {vista === 'basura' && <AvisoBasura />}
            {vista === 'denuncias' && <Denuncias irA={ir} />}
            {vista === 'avisos-seguridad' && <AvisosSeguridad />}
            {vista === 'invitados' && <AutorizarInvitado />}
            {vista === 'empleados' && <EmpleadosLista empleados={datos.empleados} />}
            {vista === 'normativas' && (docsNormativas.length
              ? <NormativasVista docs={docsNormativas} fundamentos={datos.fundamentos} />
              : <Vacio texto="Aún no hay normativas publicadas." />)}
            {vista === 'comentarios' && <RegistroComentarios />}
            {vista === 'informes' && <ContenidoCategoria docs={docsCat('informes')} vacioTexto="Aún no hay informes publicados. Aquí aparecerán la rendición de cuentas y los estados de ingresos y gastos de la asociación." />}
            {vista === 'historia' && <ContenidoCategoria docs={docsCat('historia')} vacioTexto="El administrador aún no ha publicado la historia y evolución del proyecto." />}
            {vista === 'contactos' && <ContenidoCategoria lineas docs={docsCat('contactos')} vacioTexto="Aún no hay contactos de interés publicados." />}
          </>
        )}
      </main>
    </div>
  );
}
