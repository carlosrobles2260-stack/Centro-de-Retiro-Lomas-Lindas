// Invitación de grupo desde la OFICINA (13-dic-2026): la administración crea un
// enlace a nombre de una institución (iglesia, escuela, junta de vecinos…), sin
// propietario. Cada persona del grupo lo abre, pone sus datos y recibe su QR.
// Ver server/src/grupoOficina.js.
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { enviarPorWhatsApp } from '../lib/compartir.js';
import { ElegirDia, fechaLarga, hoyRD } from './DiaVisita.jsx';
import { COMO_GUARDAR } from './InvitarWhatsApp.jsx';
import { enlaceGrupo } from './InvitarGrupo.jsx';
import { useRecargaVisitas } from '../lib/visitasAviso.js';

export const MAX_CUPOS_OFICINA = 300;
const acotar = (v) => Math.max(1, Math.min(MAX_CUPOS_OFICINA, Math.trunc(Number(v) || 1)));

export function mensajeGrupoOficina(g) {
  const para = g.titulo ? ` para «${g.titulo}»` : '';
  return `Hola 👋. El Centro de Retiro Lomas Lindas autorizó la visita de ${g.anfitrion}${para} el ${fechaLarga(g.fecha_visita)}. `
    + 'Cada persona que vaya debe abrir este enlace, escribir su nombre, su cédula y la placa del vehículo en que viene (o marcar «Vengo a pie») y tocar «Guardar»: ahí aparece su código para entrar por el portón. '
    + 'Si vienen varios en un mismo vehículo (por ejemplo, una guagua), basta con que lo llene una persona y ponga cuántos vienen con ella. '
    + `${COMO_GUARDAR} ${enlaceGrupo(g.token)}`;
}

function copiar(t) {
  try { navigator.clipboard.writeText(t); return true; } catch { return false; }
}

const ESTADO_PERSONA = {
  dentro: ['verde', '🟢 Dentro'],
  salio: ['gris', '👋 Ya salió'],
  no_ha_llegado: ['amarillo', '⏳ No ha llegado'],
};

function NuevoGrupo({ alCrear, alCancelar }) {
  const [anfitrion, setAnfitrion] = useState('');
  const [titulo, setTitulo] = useState('');
  const [dia, setDia] = useState(hoyRD);
  const [cupos, setCupos] = useState(20);
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  async function crear(e) {
    e.preventDefault();
    setError(null); setEnviando(true);
    try {
      const r = await api.post('/visitas/grupos', { anfitrion, titulo, fecha_visita: dia, cupos });
      alCrear(r);
    } catch (err) { setError(err.message); } finally { setEnviando(false); }
  }

  return (
    <form className="go-form" onSubmit={crear}>
      <div className="campo">
        <label htmlFor="go-anfitrion">Institución o responsable *</label>
        <input id="go-anfitrion" value={anfitrion} maxLength={80} onChange={(e) => setAnfitrion(e.target.value)}
          placeholder="Ej.: Ministerio Trastornadores de Almas" autoFocus />
      </div>
      <div className="campo">
        <label htmlFor="go-titulo">Actividad (opcional)</label>
        <input id="go-titulo" value={titulo} maxLength={60} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej.: Bautizo en el río" />
      </div>
      <ElegirDia valor={dia} onChange={setDia} titulo="¿Qué día vienen?" />
      <div className="campo">
        <label htmlFor="go-cupos">¿Cuántas personas en total? (contando acompañantes)</label>
        <div className="inv-wa-contador">
          <button type="button" aria-label="Menos" onClick={() => setCupos((n) => acotar(n - 1))} disabled={cupos <= 1}>−</button>
          <input id="go-cupos" type="number" inputMode="numeric" min="1" max={MAX_CUPOS_OFICINA} className="inv-wa-numero" value={cupos}
            onFocus={(e) => e.target.select()} onChange={(e) => setCupos(acotar(e.target.value))} />
          <button type="button" aria-label="Más" onClick={() => setCupos((n) => acotar(n + 1))} disabled={cupos >= MAX_CUPOS_OFICINA}>+</button>
        </div>
        <p className="inv-wa-nota">Cada persona cuenta 1, más los que vengan con ella en su vehículo. Si vienen en guagua, una sola persona la registra con todos sus acompañantes.</p>
        {cupos >= MAX_CUPOS_OFICINA && <p className="aviso-limite">ℹ️ Máximo {MAX_CUPOS_OFICINA} por enlace. ¿Son más? Deja {MAX_CUPOS_OFICINA} aquí y crea otro enlace para el resto, con el mismo nombre.</p>}
      </div>
      {error && <p className="error">{error}</p>}
      <div className="go-acciones">
        <button type="submit" disabled={enviando}>{enviando ? 'Creando…' : 'Crear enlace'}</button>
        <button type="button" className="secundario" onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

function TarjetaGrupo({ g, recien, alCambiar }) {
  const [copiado, setCopiado] = useState(null);
  const [editando, setEditando] = useState(null); // { cupos } | { dia } | { anfitrion, titulo }
  const [error, setError] = useState(null);
  const lleno = g.restantes <= 0;
  const estado = g.vencida ? ['gris', 'Ya pasó'] : g.cerrada ? ['gris', 'Cerrado'] : lleno ? ['amarillo', 'Lleno'] : ['verde', 'Abierto'];
  const usable = !g.vencida && !g.cerrada;
  const cuentas = g.personas.reduce((c, p) => {
    const n = 1 + p.acompanantes;
    c[p.estado] = (c[p.estado] || 0) + n;
    return c;
  }, {});

  async function guardar(cambios) {
    setError(null);
    try { await api.put(`/visitas/grupos/${g.id}`, cambios); setEditando(null); alCambiar(); }
    catch (e) { setError(e.message); }
  }

  return (
    <div className={`card go-item${recien ? ' go-recien' : ''}`}>
      <div className="go-cab">
        <strong>🏛️ {g.anfitrion}</strong>
        <span className={`badge ${estado[0]}`}>{estado[1]}</span>
      </div>
      {g.titulo && <div className="go-sub">{g.titulo}</div>}
      <div className="mc-inv-etiquetas">
        <span className="badge gris">📅 {fechaLarga(g.fecha_visita)}</span>
        <span className="badge azul">{g.usados} de {g.cupos} cupos</span>
        {cuentas.dentro > 0 && <span className="badge verde">{cuentas.dentro} dentro</span>}
        {cuentas.salio > 0 && <span className="badge gris">{cuentas.salio} ya salieron</span>}
        {cuentas.no_ha_llegado > 0 && <span className="badge amarillo">{cuentas.no_ha_llegado} sin llegar</span>}
      </div>
      {recien && usable && <p className="go-listo">✓ Enlace listo. Mándaselo al responsable del grupo para que lo reenvíe a los que van.</p>}

      {g.personas.length === 0
        ? <p className="go-sub">Nadie se ha registrado todavía.</p>
        : (
          <details className="go-personas">
            <summary>{g.personas.length} registrado{g.personas.length === 1 ? '' : 's'} ({g.usados} personas con acompañantes)</summary>
            <ul>
              {g.personas.map((p) => (
                <li key={p.id}>
                  <span><strong>{p.nombre}</strong>{p.acompanantes > 0 && ` +${p.acompanantes}`}{p.placa ? ` · 🚗 ${p.placa}` : ' · a pie'}{p.cedula ? ` · 🪪 ${p.cedula}` : ''}</span>
                  <span className={`badge ${ESTADO_PERSONA[p.estado][0]}`}>{ESTADO_PERSONA[p.estado][1]}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

      {editando?.cupos !== undefined && (
        <form className="mc-inv-acomp-form" onSubmit={(e) => { e.preventDefault(); guardar({ cupos: editando.cupos }); }}>
          <span>¿Cuántos cupos en total?</span>
          <div className="mc-inv-contador">
            <button type="button" className="secundario" aria-label="Uno menos" onClick={() => setEditando((x) => ({ cupos: acotar(x.cupos - 1) }))}>−</button>
            <input type="number" inputMode="numeric" min="1" max={MAX_CUPOS_OFICINA} aria-label="Cupos" value={editando.cupos}
              onFocus={(e) => e.target.select()} onChange={(e) => setEditando({ cupos: acotar(e.target.value) })} />
            <button type="button" className="secundario" aria-label="Uno más" onClick={() => setEditando((x) => ({ cupos: acotar(x.cupos + 1) }))}>+</button>
          </div>
          <div className="mc-inv-item-acc">
            <button className="primario chico">Guardar</button>
            <button type="button" className="secundario chico" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
        </form>
      )}
      {editando?.anfitrion !== undefined && (
        <form className="go-form" onSubmit={(e) => { e.preventDefault(); guardar({ anfitrion: editando.anfitrion, titulo: editando.titulo }); }}>
          <div className="campo">
            <label htmlFor={`go-ed-anf-${g.id}`}>Institución o responsable *</label>
            <input id={`go-ed-anf-${g.id}`} value={editando.anfitrion} maxLength={80} onChange={(e) => setEditando((x) => ({ ...x, anfitrion: e.target.value }))} />
          </div>
          <div className="campo">
            <label htmlFor={`go-ed-tit-${g.id}`}>Actividad (opcional)</label>
            <input id={`go-ed-tit-${g.id}`} value={editando.titulo} maxLength={60} onChange={(e) => setEditando((x) => ({ ...x, titulo: e.target.value }))} />
          </div>
          <p className="inv-wa-nota">El enlace no cambia: quien lo abra verá el nombre corregido.</p>
          <div className="mc-inv-item-acc">
            <button className="primario chico">Guardar</button>
            <button type="button" className="secundario chico" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
        </form>
      )}
      {editando?.dia !== undefined && (
        <form className="mc-inv-acomp-form" onSubmit={(e) => { e.preventDefault(); guardar({ fecha_visita: editando.dia }); }}>
          <ElegirDia valor={editando.dia} onChange={(d) => setEditando({ dia: d })} titulo="¿Qué día vienen ahora?" />
          <p className="inv-wa-nota">Los que ya se registraron pasan al día nuevo: su mismo enlace les muestra el código nuevo.</p>
          <div className="mc-inv-item-acc">
            <button className="primario chico">Guardar</button>
            <button type="button" className="secundario chico" onClick={() => setEditando(null)}>Cancelar</button>
          </div>
        </form>
      )}
      {error && <p className="error">{error}</p>}

      <div className="mc-inv-item-acc go-botones">
        {usable && !lleno && <button type="button" className="wa chico" onClick={() => enviarPorWhatsApp(mensajeGrupoOficina(g))}>WhatsApp</button>}
        <button type="button" className="secundario chico" onClick={() => { copiar(mensajeGrupoOficina(g)); setCopiado('msg'); }}>{copiado === 'msg' ? '✓ Mensaje copiado' : 'Copiar mensaje'}</button>
        <button type="button" className="secundario chico" onClick={() => { copiar(enlaceGrupo(g.token)); setCopiado('enlace'); }}>{copiado === 'enlace' ? '✓ Enlace copiado' : 'Copiar enlace'}</button>
        {!g.vencida && <button type="button" className="secundario chico" onClick={() => setEditando({ anfitrion: g.anfitrion || '', titulo: g.titulo || '' })}>Editar nombre</button>}
        {!g.vencida && <button type="button" className="secundario chico" onClick={() => setEditando({ cupos: g.cupos })}>Cupos</button>}
        {!g.vencida && <button type="button" className="secundario chico" onClick={() => setEditando({ dia: g.fecha_visita })}>Cambiar día</button>}
        {!g.vencida && (g.cerrada
          ? <button type="button" className="secundario chico" onClick={() => guardar({ activo: true })}>Abrir de nuevo</button>
          : <button type="button" className="peligro chico" onClick={() => { if (confirm('¿Cerrar este enlace? Nadie más podrá registrarse. Los que ya se registraron siguen con su código.')) guardar({ activo: false }); }}>Cerrar enlace</button>)}
      </div>
    </div>
  );
}

export default function GruposOficina() {
  const [lista, setLista] = useState(null);
  const [nuevo, setNuevo] = useState(false);
  const [recien, setRecien] = useState(null);
  const [abierto, setAbierto] = useState(false);

  const cargar = useCallback(() => { api.get('/visitas/grupos').then(setLista).catch(() => setLista([])); }, []);
  useEffect(() => { cargar(); }, [cargar]);
  useRecargaVisitas(cargar, 60000);

  const hoy = hoyRD();
  const vigentes = (lista || []).filter((g) => g.fecha_visita >= hoy);
  const pasadas = (lista || []).filter((g) => g.fecha_visita < hoy);
  const deHoy = vigentes.filter((g) => g.fecha_visita === hoy).length;

  return (
    <section className="card go-caja">
      <button type="button" className="go-titulo" onClick={() => setAbierto((x) => !x)} aria-expanded={abierto}>
        <span>🏛️ <strong>Invitaciones de grupo</strong> <small>(iglesias, escuelas, instituciones)</small></span>
        <span className="go-resumen">{deHoy > 0 ? `${deHoy} hoy · ` : ''}{vigentes.length} vigente{vigentes.length === 1 ? '' : 's'} {abierto ? '▲' : '▼'}</span>
      </button>
      {abierto && (
        <div className="go-cuerpo">
          <p className="go-sub">Para grupos que pidieron permiso a la oficina y no visitan a ningún propietario. Un solo enlace: cada persona pone sus datos y recibe su código para el portón.</p>
          {nuevo
            ? <NuevoGrupo alCancelar={() => setNuevo(false)} alCrear={(r) => { setNuevo(false); setRecien(r.id); cargar(); }} />
            : <button type="button" onClick={() => setNuevo(true)}>+ Nueva invitación de grupo</button>}
          {lista === null && <p className="go-sub">Cargando…</p>}
          {vigentes.map((g) => <TarjetaGrupo key={g.id} g={g} recien={recien === g.id} alCambiar={cargar} />)}
          {lista && !vigentes.length && !nuevo && <p className="go-sub">No hay invitaciones de grupo para hoy ni para los próximos días.</p>}
          {pasadas.length > 0 && (
            <details className="go-pasadas">
              <summary>Anteriores ({pasadas.length})</summary>
              {pasadas.map((g) => <TarjetaGrupo key={g.id} g={g} alCambiar={cargar} />)}
            </details>
          )}
        </div>
      )}
    </section>
  );
}
