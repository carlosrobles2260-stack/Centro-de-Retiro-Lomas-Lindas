import { useEffect, useRef, useState, useCallback } from 'react';
import { coincide, palabrasBusqueda } from '../lib/buscarTexto.js';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fechaHora } from '../lib/format.jsx';
import { Telefono } from '../lib/telefonos.jsx';
import { usePedirHora } from './PedirHora.jsx';
import YaDentro from './YaDentro.jsx';
import { avisarCambioVisitas, useRecargaVisitas } from '../lib/visitasAviso.js';
import { avisarBarrera } from '../lib/barrera.js';
import VisitasOtroDia, { hoyRD, sumarDias, conArticulo } from './VisitasOtroDia.jsx';

// Visitas de hoy en UNA sola vista (13-dic-2026): una tarjeta por propietario
// (o institución) con su total y su estado —🟢 dentro, ⏳ aún no llegan,
// 👋 ya salieron—. Al tocarla se ven sus invitados con los botones de la
// garita (Marcar salida, Salieron acompañantes, Marcar que ya entró).
// Reemplaza a «Aún no llegan hoy», «Personas dentro ahora» y «Visitas de hoy»,
// que repetían a las mismas personas.

const UN_DIA = 24 * 60 * 60 * 1000;
const ICONO = { invitado: '🎟️', familiar: '👪', servicio: '🛠️', empleado: '🧹' };
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Milisegundos de una fecha del servidor (sin zona = UTC).
function ms(f) {
  if (!f) return 0;
  const s = String(f).replace(' ', 'T');
  const t = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  return Number.isNaN(t) ? 0 : t;
}
const hora = (f) => (ms(f) ? new Date(ms(f)).toLocaleTimeString('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit' }) : '—');
const masDeUnDia = (f) => ms(f) > 0 && Date.now() - ms(f) > UN_DIA;

const claveDe = (propietario, institucion) => (institucion && !propietario ? `i:${institucion}` : propietario ? `p:${propietario}` : 'sin');

// Junta las tres fuentes (dentro ahora, esperados hoy, salieron hoy) por propietario.
function agrupar(dentro, esperados, dia) {
  const mapa = new Map();
  const grupo = (clave, base) => {
    if (!mapa.has(clave)) {
      mapa.set(clave, {
        clave, nombre: base.nombre || null, institucion: base.institucion || null, propiedad: base.propiedad || null,
        dentro: [], espera: [], sinNombre: [], salio: [], vehiculos: 0, acompDentro: 0, acompEspera: 0,
      });
    }
    const g = mapa.get(clave);
    if (!g.propiedad && base.propiedad) g.propiedad = base.propiedad;
    return g;
  };
  const idsDentro = new Set();
  for (const gd of dentro?.grupos || []) {
    const inst = gd.institucion || null;
    const g = grupo(claveDe(gd.propietario_nombre, inst), { nombre: gd.propietario_nombre, institucion: inst, propiedad: gd.propiedad });
    g.vehiculos += Number(gd.vehiculos) || 0;
    for (const p of gd.personas || []) {
      g.dentro.push(p);
      if (p.tipo === 'sueltos') g.acompDentro += Number(p.cantidad) || 0;
      else { g.acompDentro += Number(p.extra) || 0; if (p.visitante_id) idsDentro.add(Number(p.visitante_id)); }
    }
  }
  for (const p of esperados?.personas || []) {
    const inst = p.institucion || null;
    const prop = inst ? null : p.propietario_nombre;
    const g = grupo(claveDe(prop, inst), { nombre: prop, institucion: inst, propiedad: p.propiedad });
    (p.nombre ? g.espera : g.sinNombre).push(p);
    g.acompEspera += Number(p.acompanantes) || 0;
  }
  for (const p of dia?.salieron_lista || []) {
    if (idsDentro.has(Number(p.visitante_id))) continue; // volvió a entrar
    const g = grupo(claveDe(p.propietario, p.institucion), { nombre: p.propietario, institucion: p.institucion, propiedad: p.propiedad });
    g.salio.push(p);
  }
  return [...mapa.values()].map((g) => {
    const nDentro = g.dentro.filter((p) => p.tipo !== 'sueltos').length;
    const nEspera = g.espera.length + g.sinNombre.length;
    return { ...g, nDentro, nEspera, nSalio: g.salio.length, total: nDentro + nEspera + g.salio.length, viejo: g.dentro.some((p) => masDeUnDia(p.desde)) };
  }).sort((a, b) => (b.nDentro + b.nEspera > 0) - (a.nDentro + a.nEspera > 0) || b.total - a.total
    || String(a.nombre || a.institucion || 'zz').localeCompare(String(b.nombre || b.institucion || 'zz')));
}

export default function VisitasHoy({ enfocar = false }) {
  const [dentro, setDentro] = useState(null);
  const [esperados, setEsperados] = useState(null);
  const [dia, setDia] = useState(null);
  const [error, setError] = useState(null);
  const [buscar, setBuscar] = useState('');
  const [filtro, setFiltro] = useState(enfocar ? 'espera' : ''); // '' | 'dentro' | 'espera' | 'salio'
  const caja = useRef(null);
  const yaEnfoco = useRef(false);
  const { usuario, puede } = useAuth();
  // «Marcar que ya entró»: la garita y la oficina anotan una entrada que no quedó registrada.
  const anota = puede('visitas', 'escribir') && ['admin', 'administracion', 'supervisor', 'jefe_garita', 'seguridad'].includes(usuario?.rol);
  const [yaDentro, setYaDentro] = useState(null);
  const escribe = puede('visitas', 'escribir');
  // Qué día se mira: hoy (con botones), otro día (consulta) o los próximos días.
  const [modo, setModo] = useState('hoy'); // 'hoy' | 'dia' | 'proximos'
  const [fechaSel, setFechaSel] = useState(() => sumarDias(hoyRD(), 1));

  const cargar = useCallback(() => {
    Promise.all([api.get('/acceso/dentro'), api.get('/acceso/esperados'), api.get('/visitas/resumen-dia').catch(() => null)])
      .then(([d, e, r]) => { setDentro(d); setEsperados(e); setDia(r); setError(null); })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => { cargar(); }, [cargar]);
  // Se refresca solo cada 30 s, al volver a la pantalla y cuando otra parte de
  // la página registra una entrada o salida.
  useRecargaVisitas(cargar);

  useEffect(() => {
    if (enfocar && dentro && caja.current && !yaEnfoco.current) {
      yaEnfoco.current = true;
      caja.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [enfocar, dentro]);

  // ----- Acciones de la garita (las mismas de antes) -----
  const [marcando, setMarcando] = useState(null);
  const [pedirHora, ventanaHora] = usePedirHora();
  const [aviso, setAviso] = useState(null);
  const [hecho, setHecho] = useState(null); // { texto, id } tras «Ya no viene», con «Deshacer»
  // «🚫 Ya no viene» (pedido de Carlos, 14-dic-2026): el propietario avisó que
  // su visita se canceló; sale de «sin llegar» sin esperar a que acabe el día.
  async function noViene(p, nombre) {
    if (!window.confirm(`¿${nombre} ya no viene hoy?\n\nSale de «Sin llegar». Si llega de todos modos, su código sigue sirviendo.`)) return;
    setMarcando(`n${p.id}`); setAviso(null); setHecho(null);
    try {
      await api.post(`/acceso/visitante/${p.id}/no-viene`, {});
      setHecho({ texto: `✓ ${nombre} ya no sale en «Sin llegar».`, id: p.id });
    } catch (e) { setAviso(e.message); } finally { setMarcando(null); avisarCambioVisitas(); }
  }
  async function deshacerNoViene() {
    const id = hecho?.id; if (!id) return;
    setHecho(null);
    try { await api.post(`/acceso/visitante/${id}/no-viene`, { deshacer: true }); } catch (e) { setAviso(e.message); } finally { avisarCambioVisitas(); }
  }
  async function marcarSalidaAcomp(visitanteId, cantidad) {
    setMarcando(visitanteId); setAviso(null);
    try { await api.post(`/acceso/visitante/${visitanteId}/salida-acompanantes`, { cantidad }); }
    catch (e) { setAviso(e.message); } finally { setMarcando(null); avisarCambioVisitas(); }
  }
  async function yaSalieron(p) {
    if (!window.confirm(`¿Ya salieron ${p.cantidad === 1 ? 'el acompañante' : `los ${p.cantidad} acompañantes`} de ${p.nombre}?`)) return;
    await marcarSalidaAcomp(p.visitante_id, p.cantidad);
  }
  async function salieronAlgunos(p) {
    const r = window.prompt(`¿Cuántos de los ${p.extra} acompañantes de ${p.nombre} ya salieron? (${p.nombre} sigue dentro)`, String(p.extra));
    if (r == null) return;
    const n = Math.trunc(Number(r));
    if (!Number.isFinite(n) || n < 1 || n > p.extra) { setAviso(`Escribe un número del 1 al ${p.extra}.`); return; }
    await marcarSalidaAcomp(p.visitante_id, n);
  }
  async function salidaManual(p) {
    const con = p.extra > 0 ? (p.extra === 1 ? ' y la de su acompañante' : ` y la de sus ${p.extra} acompañantes`) : '';
    // Se pregunta la hora REAL: si se marca después, no queda con la hora de ahora.
    const h = await pedirHora({
      titulo: `Salida de ${p.nombre}`, que: 'salida', boton: 'Marcar salida',
      texto: `Se registrará su salida${con} sin abrir la barrera. Úsalo si se fue sin escanear.`,
    });
    if (h === undefined) return;
    setMarcando(p.visitante_id); setAviso(null);
    try { await api.post(`/acceso/visitante/${p.visitante_id}/salida-manual`, { hora: h }); }
    catch (e) { setAviso(e.message); } finally { setMarcando(null); avisarCambioVisitas(); }
  }

  // Visita anotada en la garita que sigue pendiente: entra o se rechaza.
  async function garita(p, estado) {
    let h = null;
    if (estado === 'dentro') {
      h = await pedirHora({
        titulo: `Entrada de ${p.nombre}`, que: 'entrada', boton: 'Registrar entrada',
        texto: 'Si lo anotas ahora mismo, déjala como está. Si pasó antes (p. ej., estuviste sin sistema), pon la hora real.',
      });
      if (h === undefined) return;
    } else if (!window.confirm(`¿Rechazar la visita de ${p.nombre}? No podrá entrar con esta visita.`)) return;
    setMarcando(`g${p.visita_id}`); setAviso(null);
    try {
      const r = await api.patch(`/visitas/${p.visita_id}/estado`, { estado, hora: h });
      avisarBarrera(r?.barrera);
    } catch (e) { setAviso(e.message); } finally { setMarcando(null); avisarCambioVisitas(); }
  }

  const selector = (
    <div className="vh-modos">
      <button type="button" className={`vh-modo ${modo === 'hoy' ? 'sel' : ''}`} onClick={() => setModo('hoy')}>📅 Hoy</button>
      <button type="button" className={`vh-modo ${modo === 'dia' ? 'sel' : ''}`} onClick={() => setModo('dia')}>🗓️ Otro día</button>
      <button type="button" className={`vh-modo ${modo === 'proximos' ? 'sel' : ''}`} onClick={() => setModo('proximos')}>🔜 Próximos días</button>
      {modo === 'dia' && (
        <label className="vh-fecha">Día:
          <input type="date" value={fechaSel} onChange={(e) => { if (e.target.value) setFechaSel(e.target.value); }} />
        </label>
      )}
    </div>
  );
  if (modo !== 'hoy') {
    const elDia = modo === 'dia' && fechaSel === hoyRD();
    return (
      <section ref={caja} id="esperados" className="card dentro-card vh-card">
        <div className="dentro-cab">
          <h3>{modo === 'proximos' ? '📋 Próximas visitas' : `📋 Visitas ${['hoy', 'mañana', 'ayer'].includes(conArticulo(fechaSel)) ? 'de' : 'del'} ${conArticulo(fechaSel, '').trim()}`}</h3>
        </div>
        {selector}
        {elDia
          ? <p className="dentro-vacio">Ese día es hoy. <button type="button" className="enlace" onClick={() => setModo('hoy')}>Ver «Hoy»</button>, donde están los botones de entrada y salida.</p>
          : <VisitasOtroDia modo={modo} fecha={fechaSel} />}
      </section>
    );
  }

  if (error) return <p className="error">{error}</p>;
  if (!dentro || !esperados) return null;

  const todos = agrupar(dentro, esperados, dia);
  const palabras = palabrasBusqueda(buscar);
  const grupos = todos
    .filter((g) => !filtro || (filtro === 'dentro' ? g.nDentro > 0 || g.acompDentro > 0 : filtro === 'espera' ? g.nEspera > 0 : g.nSalio > 0))
    .map((g) => {
      if (!palabras.length || coincide(palabras, g.nombre, g.institucion, g.propiedad)) return g;
      const f = (l, ...campos) => l.filter((p) => coincide(palabras, ...campos.map((c) => p[c])));
      const dentroF = f(g.dentro, 'nombre', 'placa', 'puesto', 'telefono');
      const esperaF = f(g.espera, 'nombre', 'placa', 'cedula', 'grupo', 'telefono');
      const salioF = f(g.salio, 'nombre');
      return dentroF.length + esperaF.length + salioF.length ? { ...g, dentro: dentroF, espera: esperaF, salio: salioF, sinNombre: [] } : null;
    })
    .filter(Boolean);
  const faltanDatos = esperados.personas.filter((p) => !p.datos_completos).length;
  const suma = (campo) => todos.reduce((n, g) => n + g[campo], 0);
  const nDentro = suma('nDentro');
  const nEspera = suma('nEspera');
  const salieronHoy = suma('nSalio');
  const totalVisitas = nDentro + nEspera + salieronHoy;
  const acompDentro = suma('acompDentro');
  const acompEspera = suma('acompEspera');
  const elegir = (f) => setFiltro((x) => (x === f ? '' : f));
  // Día de las invitaciones que se esperan (siempre hoy aquí): «lunes 14 de diciembre».
  const diaInvitacion = esperados?.dia
    ? new Date(`${esperados.dia}T12:00:00Z`).toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '')
    : null;
  const nombreGrupo = (g) => (g.institucion && !g.nombre ? `🏛️ ${g.institucion}` : g.nombre || 'Sin propietario (servicio / áreas comunes)');

  return (
    <section ref={caja} id="esperados" className="card dentro-card vh-card">
      <div className="dentro-cab">
        <h3>📋 Visitas de hoy</h3>
        <button type="button" className="secundario chico" onClick={cargar}>Actualizar</button>
      </div>
      {selector}

      {/* Tablero: solo números. Total = dentro + sin llegar + salieron. */}
      <div className="vh-tablero">
        <button type="button" className="vh-cifra" onClick={() => setFiltro('')} title="Propietarios con visitas hoy">
          <span className="vh-num">{todos.length}</span><span className="vh-et">🏠 Propietarios</span>
        </button>
        <button type="button" className={`vh-cifra ${!filtro ? 'sel' : ''}`} onClick={() => setFiltro('')}>
          <span className="vh-num">{totalVisitas}</span><span className="vh-et">👥 Visitas</span>
        </button>
        <button type="button" className={`vh-cifra dentro ${filtro === 'dentro' ? 'sel' : ''}`} onClick={() => elegir('dentro')}>
          <span className="vh-num">{nDentro}</span><span className="vh-et">🟢 Dentro</span>
        </button>
        <button type="button" className={`vh-cifra espera ${filtro === 'espera' ? 'sel' : ''}`} onClick={() => elegir('espera')}>
          <span className="vh-num">{nEspera}</span><span className="vh-et">⏳ Sin llegar</span>
        </button>
        <button type="button" className={`vh-cifra salio ${filtro === 'salio' ? 'sel' : ''}`} onClick={() => elegir('salio')}>
          <span className="vh-num">{salieronHoy}</span><span className="vh-et">👋 Salieron</span>
        </button>
      </div>
      {(acompDentro > 0 || acompEspera > 0 || dentro.vehiculos > 0) && (
        <p className="vh-extra">
          {[acompDentro > 0 && `+${acompDentro} acompañantes dentro`, acompEspera > 0 && `+${acompEspera} acompañantes por llegar`,
            dentro.vehiculos > 0 && `🚗 ${plural(dentro.vehiculos, 'vehículo', 'vehículos')} dentro`].filter(Boolean).join(' · ')}
        </p>
      )}
      {filtro && <p className="rv-nota">Mostrando solo {filtro === 'dentro' ? 'los que están dentro' : filtro === 'espera' ? 'los que aún no llegan' : 'los que ya salieron'}. <button type="button" className="enlace" onClick={() => setFiltro('')}>Ver todos</button></p>}

      {hecho && <p className="ok-msg">{hecho.texto} <button type="button" className="enlace" onClick={deshacerNoViene}>↩️ Deshacer</button></p>}
      {todos.length > 0 && (
        <input type="search" className="lista-buscar" value={buscar} autoComplete="off"
          placeholder="🔍 Nombre, propietario o placa" onChange={(e) => setBuscar(e.target.value)} />
      )}

      {todos.length === 0 ? (
        <p className="dentro-vacio">Hoy todavía no hay visitas: nadie dentro ni invitados por llegar. Cuando un propietario invite a alguien para hoy o alguien entre, aparecerá aquí.</p>
      ) : grupos.length === 0 ? (
        <p className="dentro-vacio">{palabras.length
          ? 'Nadie coincide con esa búsqueda. Revisa cómo lo escribiste; si entró hace poco, toca «Actualizar». Si no está invitado para hoy, llama al propietario.'
          : 'Nadie en este grupo. Toca «Ver todos».'}</p>
      ) : (
        <div className="dentro-lista">
          {grupos.map((g) => (
            <details key={g.clave} className="dentro-grupo vh-grupo" open={grupos.length === 1 || palabras.length > 0}>
              <summary>
                <span className="dentro-prop">
                  <strong>{nombreGrupo(g)}</strong>
                  {g.propiedad && <span className="dentro-suave"> · {g.propiedad}</span>}
                  <span className="rv-prop-estados">
                    {(g.nDentro > 0 || g.acompDentro > 0) && <span className="badge verde">🟢 {g.nDentro} dentro{g.acompDentro > 0 ? ` (+${g.acompDentro})` : ''}</span>}
                    {g.nEspera > 0 && <span className="badge amarillo">⏳ {g.nEspera} sin llegar{g.acompEspera > 0 ? ` (+${g.acompEspera})` : ''}</span>}
                    {g.nSalio > 0 && <span className="badge gris">👋 {g.nSalio} {g.nSalio === 1 ? 'salió' : 'salieron'}</span>}
                    {g.vehiculos > 0 && <span className="dentro-suave">🚗 {g.vehiculos}</span>}
                    {g.viejo && <span className="dentro-viejo">⚠ alguien lleva más de un día dentro</span>}
                  </span>
                  {g.nEspera > 0 && diaInvitacion && <span className="vh-dia-inv">📅 Invitación para hoy, {diaInvitacion}</span>}
                </span>
                <span className="dentro-num" title="Invitados de hoy (sin contar acompañantes)">{g.total}</span>
              </summary>
              <ul>
                {g.dentro.length > 0 && <li className="vh-sub">🟢 Dentro ahora</li>}
                {g.dentro.map((p, i) => p.tipo === 'sueltos' ? (
                  <li key={`s${i}`} className="dentro-sueltos">
                    👥 <strong>{p.cantidad === 1 ? '1 acompañante' : `${p.cantidad} acompañantes`} de {p.nombre}</strong>
                    <span className="dentro-viejo"> · {p.nombre} ya salió y {p.cantidad === 1 ? 'él sigue' : 'ellos siguen'} dentro</span>
                    <span className="dentro-suave"> · desde {p.desde ? fechaHora(p.desde) : '—'}</span>
                    {p.telefono && <span className="vh-tel"><Telefono numero={p.telefono} /></span>}
                    <button type="button" className="secundario chico" style={{ marginLeft: 8 }} disabled={marcando === p.visitante_id} onClick={() => yaSalieron(p)}>
                      {marcando === p.visitante_id ? 'Guardando…' : 'Ya salieron'}
                    </button>
                  </li>
                ) : (
                  <li key={`d${i}`}>
                    {ICONO[p.tipo] || '•'} <strong>{p.nombre}</strong>
                    {p.extra > 0 && <span className="badge azul" style={{ marginLeft: 6 }}>+{p.extra}</span>}
                    {p.puesto && <span className="dentro-suave"> · {p.puesto}</span>}
                    {p.placa && <span className="dentro-placa">🚗 {p.placa}</span>}
                    {p.cedula && <span className="dentro-cedula" title="Cédula verificada en la garita">🪪 ✓</span>}
                    <span className="dentro-suave"> · entró {p.desde ? fechaHora(p.desde) : '—'}</span>
                    {masDeUnDia(p.desde) && <span className="dentro-viejo"> ⚠ más de un día</span>}
                    {p.telefono && <div className="vh-tel"><Telefono numero={p.telefono} /></div>}
                    <div className="vh-acc">
                      {p.extra > 0 && p.via === 'porton' && p.visitante_id && (
                        <button type="button" className="secundario chico" disabled={marcando === p.visitante_id} onClick={() => salieronAlgunos(p)}
                          title="Algunos acompañantes ya se fueron, pero el invitado sigue dentro">
                          {marcando === p.visitante_id ? 'Guardando…' : 'Salieron acompañantes'}
                        </button>
                      )}
                      {p.visitante_id && (
                        <button type="button" className="secundario chico" disabled={marcando === p.visitante_id} onClick={() => salidaManual(p)}
                          title="Se fue sin escanear: registra su salida sin abrir la barrera">
                          {marcando === p.visitante_id ? 'Guardando…' : 'Marcar salida'}
                        </button>
                      )}
                    </div>
                  </li>
                ))}

                {(g.espera.length > 0 || g.sinNombre.length > 0) && <li className="vh-sub">⏳ Aún no llegan</li>}
                {g.espera.map((p) => (
                  <li key={`e-${p.via}-${p.id}`} className="esperados-item">
                    <div>
                      🎟️ <strong>{p.nombre}</strong>
                      {p.acompanantes > 0 && <span className="badge azul" style={{ marginLeft: 6 }}>+{p.acompanantes}</span>}
                      {p.placa && <span className="dentro-placa">🚗 {p.placa}</span>}
                      {p.a_pie && <span className="dentro-suave"> · 🚶 a pie</span>}
                    </div>
                    <div className="dentro-suave esperados-sub">
                      {p.via === 'garita' && 'Registrada en la garita · '}
                      {p.cedula && `🪪 ${p.cedula}`}
                      {p.grupo && `${p.cedula ? ' · ' : ''}👥 ${p.grupo}`}
                      {!p.datos_completos && <span className="esperados-falta">{p.cedula || p.grupo ? ' · ' : ''}⏳ falta su cédula o vehículo</span>}
                    </div>
                    {p.telefono && <div className="vh-tel"><Telefono numero={p.telefono} /></div>}
                    {anota && p.via === 'invitacion' && (
                      <div className="vh-acc">
                        <button type="button" className="secundario yd-boton" onClick={() => setYaDentro(p)}>🚪 Marcar que ya entró</button>
                        <button type="button" className="secundario yd-boton vh-noviene" disabled={marcando === `n${p.id}`} onClick={() => noViene(p, p.nombre)}>
                          {marcando === `n${p.id}` ? 'Guardando…' : '🚫 Ya no viene'}
                        </button>
                      </div>
                    )}
                    {escribe && p.via === 'garita' && p.visita_id && (
                      <div className="vh-acc">
                        <button type="button" className="chico" disabled={marcando === `g${p.visita_id}`} onClick={() => garita(p, 'dentro')}>
                          {marcando === `g${p.visita_id}` ? 'Guardando…' : 'Registrar entrada'}
                        </button>
                        <button type="button" className="secundario chico" style={{ color: 'var(--rojo)', borderColor: 'var(--rojo)' }} disabled={marcando === `g${p.visita_id}`} onClick={() => garita(p, 'rechazada')}>Rechazar</button>
                      </div>
                    )}
                  </li>
                ))}
                {g.sinNombre.length > 0 && (
                  <li className="esperados-item">
                    <div>⏳ <strong>{plural(g.sinNombre.length, 'invitación', 'invitaciones')} sin abrir</strong>
                      <span className="dentro-suave"> · {plural(g.sinNombre.reduce((n, p) => n + 1 + (Number(p.acompanantes) || 0), 0), 'persona', 'personas')}</span></div>
                    <div className="dentro-suave esperados-sub">El invitado aún no ha escrito su nombre ni sus datos en el enlace.</div>
                    {anota && (
                      <div className="vh-acc">
                        {g.sinNombre.map((p) => {
                          const quien = `La invitación sin abrir${p.acompanantes > 0 ? ` (+${p.acompanantes})` : ''} de ${nombreGrupo(g)}`;
                          return (
                            <button key={`n${p.id}`} type="button" className="secundario yd-boton vh-noviene" disabled={marcando === `n${p.id}`} onClick={() => noViene(p, quien)}>
                              {marcando === `n${p.id}` ? 'Guardando…' : `🚫 Ya no viene${g.sinNombre.length > 1 ? ` (${1 + (Number(p.acompanantes) || 0)} pers.)` : ''}`}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </li>
                )}

                {g.salio.length > 0 && <li className="vh-sub">👋 Ya salieron</li>}
                {g.salio.map((p) => (
                  <li key={`x-${p.visitante_id}`}>
                    {ICONO[p.tipo] || '🎟️'} <strong>{p.nombre}</strong>
                    <span className="dentro-suave"> · entró {hora(p.entrada)} · salió {hora(p.salida)}</span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
      {aviso && <p className="error">{aviso}</p>}
      <p className="dentro-nota">
        Toca un propietario para ver a sus invitados. Si un invitado se retrasa o no encuentra la entrada, toca 📞 para llamarlo o «WhatsApp» para escribirle (sale si el propietario anotó su número). Si alguien se fue sin escanear, toca «Marcar salida» y pon la hora en que salió.
        {anota && ' Si alguien ya está dentro pero aparece en «Aún no llegan» (entró en el carro de otro invitado, o sin sistema), toca «🚪 Marcar que ya entró».'}
        {anota && ' Si el propietario avisa que su visita ya no viene, toca «🚫 Ya no viene». Los que no lleguen salen solos de la lista al terminar el día de su invitación.'}
        {faltanDatos > 0 && ` ${plural(faltanDatos, 'invitado no ha', 'invitados no han')} completado sus datos: al llegar, pídele que abra su enlace y los complete, o anótalos con «+ Registrar visita».`}
      </p>
      {ventanaHora}
      {yaDentro && <YaDentro persona={yaDentro} onCerrar={() => setYaDentro(null)} onListo={() => { setYaDentro(null); avisarCambioVisitas(); }} />}
    </section>
  );
}
