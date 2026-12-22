import { Fragment, useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fechaHora, Badge, edad } from '../lib/format.jsx';
import EscanerQR from '../components/EscanerQR.jsx';
import Paginacion from '../components/Paginacion.jsx';
import VisitasHoy from '../components/VisitasHoy.jsx';
import { avisarBarrera } from '../lib/barrera.js';
import GruposOficina from '../components/GruposOficina.jsx';
import { avisarCambioVisitas, useRecargaVisitas } from '../lib/visitasAviso.js';
import { usePedirHora, horaAhoraRD, horaRDaISO } from '../components/PedirHora.jsx';
import ElegirVisitante from '../components/ElegirVisitante.jsx';
import { useSearchParams } from 'react-router-dom';
import { revisarDocumento } from '../lib/documento.js';
import ElegirPropietario from '../components/ElegirPropietario.jsx';

// Día en República Dominicana de una fecha del servidor, y su nombre corto.
const diaDe = (f) => {
  if (!f) return '';
  const t = new Date(/Z$|[+-]\d\d:?\d\d$/.test(String(f)) ? f : String(f).replace(' ', 'T') + 'Z');
  return Number.isNaN(t.getTime()) ? String(f).slice(0, 10) : t.toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
};
const etiquetaDia = (dia) => {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
  const ayer = new Date(Date.now() - 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
  if (dia === hoy) return '📅 Hoy';
  if (dia === ayer) return '📅 Ayer';
  const d = new Date(`${dia}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '📅 —' : '📅 ' + d.toLocaleDateString('es-DO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
};

// Documento ya guardado: la cédula va como 000-0000000-0; lo demás es pasaporte.
const tipoDe = (doc) => (doc && !/^\d{3}-\d{7}-\d$/.test(String(doc).trim()) ? 'pasaporte' : '');

const ESTADOS = [
  { valor: 'pendiente', label: 'Pendiente' },
  { valor: 'autorizada', label: 'Autorizada' },
  { valor: 'dentro', label: 'Dentro' },
  { valor: 'finalizada', label: 'Finalizada' },
  { valor: 'rechazada', label: 'Rechazada' },
];

// Etiqueta legible del tipo de quien entra.
const TIPO_LABEL = {
  invitado: 'Invitado',
  familiar: 'Familiar',
  servicio: 'Servicio / institución',
};

// Empresas e instituciones frecuentes (se puede escribir otra).
const EMPRESAS_COMUNES = [
  'Edesur', 'EdeEste', 'EdeNorte',
  'Claro', 'Altice', 'Codetel', 'Viva', 'Wind Telecom',
  'Ayuntamiento de Pedro Brand', 'CAASD', 'Medio Ambiente',
  'Recolección de basura', 'Mensajería / Delivery', 'Mantenimiento', 'Otro',
];

// Aviso del resultado de la barrera del portón. Solo molesta al usuario si pasó
// algo que deba saber; si no hay relé configurado no muestra nada.
// Acciones disponibles según el estado actual de la visita.
const ACCIONES = {
  pendiente: [
    // Ya está en el portón y tiene su invitación: se registra su entrada directo.
    { estado: 'dentro', texto: 'Registrar entrada' },
    { estado: 'autorizada', texto: 'Autorizar' },
    { estado: 'rechazada', texto: 'Rechazar', clase: 'peligro' },
  ],
  autorizada: [
    { estado: 'dentro', texto: 'Registrar entrada' },
    { estado: 'rechazada', texto: 'Rechazar', clase: 'peligro' },
  ],
  dentro: [{ estado: 'finalizada', texto: 'Registrar salida' }],
  finalizada: [],
  rechazada: [],
};

export default function Visitas() {
  const [params] = useSearchParams();
  const verEsperados = params.get('ver') === 'esperados';
  // Corregir = eliminar una visita registrada por error (y registrarla de nuevo).
  // Solo el Jefe de garita y la oficina; el guardia no borra registros.
  const { usuario, puede } = useAuth();
  // Las visitas registradas por error las borra el supervisor o la oficina.
  const puedeEliminar = ['admin', 'administracion', 'supervisor'].includes(usuario?.rol);
  // Solo consulta (p. ej. Presidencia): sin botones de registrar ni de cambiar estados.
  const escribe = puede('visitas', 'escribir');
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [modal, setModal] = useState(false);
  const [visitantePre, setVisitantePre] = useState(null); // visitante preseleccionado por QR
  const [empleadoAcceso, setEmpleadoAcceso] = useState(null); // empleado del propietario escaneado
  const [escaneando, setEscaneando] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState('');
  const [filtroTipo, setFiltroTipo] = useState('');
  const [buscar, setBuscar] = useState('');
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(1);
  const [total, setTotal] = useState(0);
  const [registroAbierto, setRegistroAbierto] = useState(false);
  const [autorizadas, setAutorizadas] = useState([]);
  const [pedirHora, ventanaHora] = usePedirHora();

  // `silencioso`: recarga de fondo (sin «Cargando…» ni parpadeo).
  const cargar = useCallback(async (silencioso = false) => {
    if (silencioso !== true) setCargando(true);
    const qs = new URLSearchParams();
    if (filtroEstado) qs.set('estado', filtroEstado);
    if (filtroTipo) qs.set('tipo', filtroTipo);
    if (buscar) qs.set('buscar', buscar);
    qs.set('pagina', String(pagina));
    qs.set('limite', '30');
    let r;
    try { r = await api.get('/visitas?' + qs.toString()); }
    catch (e) { setCargando(false); if (silencioso !== true) alert(e.message); return; }
    const lista = Array.isArray(r) ? r : (r.datos || []);
    setFilas(lista);
    setPaginas(Array.isArray(r) ? 1 : (r.paginas || 1));
    setTotal(Array.isArray(r) ? lista.length : (r.total || 0));
    setCargando(false);
  }, [filtroEstado, filtroTipo, buscar, pagina]);
  // Las autorizadas que aún no entran se ven aunque el registro esté cerrado.
  const cargarAutorizadas = useCallback(() => {
    api.get('/visitas?estado=autorizada&limite=30')
      .then((r) => setAutorizadas(Array.isArray(r) ? r : (r.datos || [])))
      .catch(() => {});
  }, []);

  // La lista grande solo se pide cuando se abre el registro.
  useEffect(() => { if (registroAbierto) cargar(); }, [cargar, registroAbierto]);
  useEffect(() => { cargarAutorizadas(); }, [cargarAutorizadas]);
  // La lista también se pone al día sola: cada 30 s, al volver a la pantalla y
  // cuando se registra una salida o entrada arriba («Personas dentro», «Aún no
  // llegan») o en otro equipo. Así no queda «dentro» alguien que ya salió.
  useRecargaVisitas(() => { cargarAutorizadas(); if (registroAbierto) cargar(true); });
  // Secciones: cada día, agrupado por propietario (así viene del servidor).
  const claveDe = (v) => `${diaDe(v.creado_en)}|${v.propietario_nombre || v.institucion || ''}`;
  const seccion = (i) => {
    const v = filas[i];
    if (i > 0 && claveDe(filas[i - 1]) === claveDe(v)) return null;
    let n = 0;
    for (let j = i; j < filas.length && claveDe(filas[j]) === claveDe(v); j++) n++;
    const quien = v.propietario_nombre ? `🏠 ${v.propietario_nombre}${v.propiedad ? ` · ${v.propiedad}` : ''}`
      : v.institucion ? `🏛️ ${v.institucion}` : 'Sin propietario (servicios)';
    return `${etiquetaDia(diaDe(v.creado_en))} — ${quien} (${n})`;
  };
  useEffect(() => { setPagina(1); }, [filtroEstado, filtroTipo, buscar]);

  async function alEscanear(leido) {
    setEscaneando(false);
    // El QR en vivo trae un pase firmado (no el código fijo): el servidor
    // comprueba que sea auténtico y vigente y dice de quién es (sin gastarlo).
    let codigo = leido;
    // Formatos: JWT (anterior), LL1… (cambia solo, sin internet) y LLD… (fijo de un día).
    if (/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(String(leido || '').trim()) || /^LL[1D]\./.test(String(leido || '').trim())) {
      try {
        const r = await api.post('/acceso/resolver', { token: String(leido).trim() });
        if (r.tipo === 'propietario' || r.tipo === 'inquilino') {
          alert('Es el pase de un residente: su entrada se registra en «Portón (escanear QR)».');
          return;
        }
        codigo = r.codigo;
      } catch (e) { alert(e.message); return; }
    }
    // 1) ¿Es un visitante?
    try {
      const visitante = await api.get(`/visitantes/codigo/${encodeURIComponent(codigo)}`);
      setVisitantePre(visitante);
      setModal(true);
      return;
    } catch { /* intentar con empleado del propietario */ }
    // 2) ¿Es un empleado del propietario?
    try {
      const empleado = await api.get(`/empleados-propietario/codigo/${encodeURIComponent(codigo)}`);
      setEmpleadoAcceso(empleado);
      return;
    } catch { /* no encontrado */ }
    alert(`No se encontró ninguna credencial con el código "${codigo}".`);
  }

  // «Eliminar» solo corrige errores del mismo día y nunca con la persona dentro
  // (el servidor aplica la misma regla y explica el motivo).
  const eliminable = (v) => puedeEliminar && v.estado !== 'dentro'
    && diaDe(v.creado_en) === new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });

  async function eliminarVisita(v) {
    if (!confirm(`¿Eliminar la visita de ${v.visitante_nombre || 'este visitante'}? Úsalo solo si se registró por error.`)) return;
    try { await api.del(`/visitas/${v.id}`); }
    catch (e) { alert(e.message); }
    avisarCambioVisitas();
  }

  // Visita por el Portón (QR): se fue sin escanear la salida. Se marca a mano,
  // igual que «Marcar salida» en «Personas dentro» (sin abrir la barrera).
  async function salidaPorton(v) {
    const hora = await pedirHora({
      titulo: `Salida de ${v.visitante_nombre}`, que: 'salida', boton: 'Registrar salida',
      texto: `Se registra su salida${Number(v.acompanantes_dentro) > 0 ? ` y la de sus ${v.acompanantes_dentro} acompañantes` : ''} sin abrir la barrera. Úsalo si se fue sin escanear el QR.`,
    });
    if (hora === undefined) return;
    try { await api.post(`/acceso/visitante/${v.visitante_id}/salida-manual`, { hora }); }
    catch (e) { alert(`${e.message}\n\nLa lista ya se actualizó.`); }
    avisarCambioVisitas();
  }

  async function cambiarEstado(visita, estado) {
    let autorizado_por = visita.autorizado_por;
    if (estado === 'autorizada' && !autorizado_por) {
      autorizado_por = prompt('¿Quién autoriza la visita? (propietario)') || '';
    }
    // Entrada o salida: se pregunta la hora REAL (por si se anota después).
    let hora = null;
    if (estado === 'dentro' || estado === 'finalizada') {
      hora = await pedirHora({
        titulo: `${estado === 'dentro' ? 'Entrada' : 'Salida'} de ${visita.visitante_nombre}`,
        que: estado === 'dentro' ? 'entrada' : 'salida',
        boton: estado === 'dentro' ? 'Registrar entrada' : 'Registrar salida',
        texto: 'Si lo anotas ahora mismo, déjala como está. Si pasó antes (p. ej., estuviste sin sistema), pon la hora real.',
      });
      if (hora === undefined) return;
    }
    try {
      const r = await api.patch(`/visitas/${visita.id}/estado`, { estado, autorizado_por, hora });
      avisarBarrera(r?.barrera);
    } catch (e) { alert(`${e.message}\n\nLa lista ya se actualizó.`); }
    avisarCambioVisitas();
  }

  const tarjeta = (v) => (
    <article className="card inc-card">
      <div className="inc-cab">
        <span className="inc-tipo">{v.visitante_nombre}</span>
        <span className="inc-badges">
          {v.origen === 'porton' && <span className="badge azul" title="Entró con su código QR en el Portón">📲 Portón (QR)</span>}
          <Badge estado={v.estado} />
        </span>
      </div>
      <div className="inc-suave">
        {TIPO_LABEL[v.visitante_tipo] || v.visitante_tipo}
        {v.placa_vehiculo && <> · 🚗 {v.placa_vehiculo}</>}
      </div>
      <div className="inc-meta">
        {v.institucion && !v.propietario_nombre
          ? <span>🏛️ {v.institucion} (invitación de grupo de la oficina)</span>
          : <span>🏠 {v.propietario_nombre
            ? <>{v.propietario_nombre}{v.propiedad ? ` · ${v.propiedad}` : ''}</>
            : (v.visitante_tipo === 'servicio' ? 'Áreas comunes / Administración' : 'Sin propietario')}</span>}
        {v.motivo && <span>📝 {v.motivo}</span>}
        {v.entro_con_nombre && <span>🚗 Entró en el carro de {v.entro_con_nombre}</span>}
        {v.origen === 'porton' && v.entrada_manual && !v.entro_con_nombre && <span>✍️ Entrada anotada a mano (no escaneó)</span>}
        {v.origen === 'porton' && Number(v.acompanantes) > 0 && (
          <span>👥 Entró con {v.acompanantes} {Number(v.acompanantes) === 1 ? 'acompañante' : 'acompañantes'}{v.estado === 'dentro' && Number(v.acompanantes_dentro) !== Number(v.acompanantes) ? ` (siguen dentro ${v.acompanantes_dentro})` : ''}</span>
        )}
        {v.origen === 'porton' && v.estado === 'finalizada' && !v.fecha_salida && (
          <span>⬆️ Salida: no se escaneó (salió por la garita o volvió a entrar)</span>
        )}
        {(v.fecha_entrada || v.fecha_salida) && (
          <span>⬇️ Entrada: {v.fecha_entrada ? fechaHora(v.fecha_entrada) : '—'} · ⬆️ Salida: {v.fecha_salida ? fechaHora(v.fecha_salida) : '—'}</span>
        )}
      </div>
      {v.origen === 'porton' ? (escribe && v.estado === 'dentro' && (
        <div className="inc-acc">
          <button onClick={() => salidaPorton(v)}>Registrar salida</button>
        </div>
      )) : ((escribe && (ACCIONES[v.estado] || []).length > 0) || eliminable(v)) && (
        <div className="inc-acc">
          {escribe && (ACCIONES[v.estado] || []).map((a) => (
            <button key={a.estado} className={a.clase || ''} onClick={() => cambiarEstado(v, a.estado)}>
              {a.texto}
            </button>
          ))}
          {eliminable(v) && (
            <button className="secundario" style={{ color: 'var(--rojo)', borderColor: 'var(--rojo)' }} onClick={() => eliminarVisita(v)} title="Eliminar una visita registrada por error">Eliminar</button>
          )}
        </div>
      )}
    </article>
  );

  return (
    <div>
      <div className="barra">
        <div>
          <h2>Registro de visitas</h2>
          <p className="descripcion">Control de acceso de invitados y familiares de los propietarios, y de empresas de servicio o instituciones (Edesur, Claro, ayuntamiento, etc.).</p>
        </div>
        <div className="filtros">
          {escribe && <button className="secundario" onClick={() => setEscaneando(true)}>📷 Escanear QR</button>}
          {escribe && <button onClick={() => { setVisitantePre(null); setModal(true); }}>+ Registrar visita</button>}
        </div>
      </div>

      {puedeEliminar && <GruposOficina />}
      <VisitasHoy enfocar={verEsperados} />

      {/* Autorizadas en la garita que aún no entran: a la vista, con su botón. */}
      {autorizadas.length > 0 && (
        <section className="card vh-autorizadas">
          <h3>✅ Autorizadas, aún no entran ({autorizadas.length})</h3>
          <div className="inc-lista">{autorizadas.map((v) => <Fragment key={v.id}>{tarjeta(v)}</Fragment>)}</div>
        </section>
      )}

      {/* El registro completo: para buscar y ver días anteriores. Cerrado por defecto. */}
      <details className="card vh-registro" open={registroAbierto} onToggle={(e) => setRegistroAbierto(e.currentTarget.open)}>
        <summary><strong>📚 Registro completo</strong> <span className="dentro-suave">· buscar y ver días anteriores</span></summary>
      {registroAbierto && <>
      <div className="barra">
        <div className="filtros">
          <input placeholder="Buscar visitante o propietario..." value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}>
            <option value="">Tipo: todos</option>
            <option value="invitado">Invitados</option>
            <option value="familiar">Familiares</option>
            <option value="servicio">Servicio / institución</option>
          </select>
          <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
            <option value="">Estado: todos</option>
            {ESTADOS.map((e) => <option key={e.valor} value={e.valor}>{e.label}</option>)}
          </select>
        </div>
      </div>

      <div>
        {cargando ? (
          <div className="cargando">Cargando...</div>
        ) : filas.length === 0 ? (
          <div className="vacio">
            {filtroEstado === 'dentro' ? 'No hay nadie dentro ahora (ni por el Portón con QR ni anotado en la garita).'
              : filtroEstado === 'finalizada' ? 'Todavía no hay visitas con salida en los últimos meses. Las salidas por el Portón (QR) y las que la garita marca con «Registrar salida» salen aquí.'
              : 'No hay visitas con estos filtros. Cambia el estado o el tipo, o borra la búsqueda.'}
          </div>
        ) : (
          <div className="inc-lista">
            {filas.map((v, i) => (
              <Fragment key={v.id}>
              {seccion(i) && <div className="crud-grupo-tit">{seccion(i)}</div>}
              {tarjeta(v)}
              </Fragment>
            ))}
          </div>
        )}
      </div>

      {!cargando && <Paginacion pagina={pagina} paginas={paginas} total={total} etiqueta="visita" onCambio={setPagina} />}
      </>}
      </details>

      {escaneando && <EscanerQR onDetectado={alEscanear} onCerrar={() => setEscaneando(false)} />}
      {ventanaHora}
      {empleadoAcceso && (
        <ModalAccesoEmpleado
          empleado={empleadoAcceso}
          onCerrar={() => setEmpleadoAcceso(null)}
        />
      )}
      {modal && (
        <ModalVisita
          visitantePre={visitantePre}
          onCerrar={() => { setModal(false); setVisitantePre(null); }}
          onGuardado={() => { setModal(false); setVisitantePre(null); avisarCambioVisitas(); }}
        />
      )}
    </div>
  );
}

// Trabajador o dependiente adulto sin cédula ni pasaporte: la garita lo anota
// en el momento si lo trae. Desde la fecha del bloqueo, sin documento no entra.
function AnotarDocumento({ ruta, quien, bloqueo, chico = false, onListo }) {
  const [texto, setTexto] = useState('');
  const [pasaporte, setPasaporte] = useState(false);
  const [estado, setEstado] = useState(null); // null | 'guardando' | { error } | { aviso }
  const rev = revisarDocumento(texto, { pasaporte });
  async function guardar() {
    if (rev.vacio || rev.error) { setEstado({ error: rev.error || 'Escribe la cédula o el pasaporte tal como sale en el documento.' }); return; }
    setEstado('guardando');
    try {
      const r = await api.post(ruta, { documento: texto, pasaporte });
      if (r.aviso) window.alert(r.aviso);
      onListo();
    } catch (e) { setEstado({ error: e.message }); }
  }
  return (
    <div className="anotar-doc" style={chico ? { marginLeft: 34 } : undefined}>
      <p className="esperados-falta" style={{ margin: '8px 0 6px' }}>
        {bloqueo
          ? `⛔ ${quien} no tiene cédula ni pasaporte registrado: sin documento no puede entrar. Si lo trae, anótalo aquí.`
          : `⚠ ${quien} no tiene cédula ni pasaporte registrado. Desde el sábado 20 de diciembre no podrá entrar sin documento. Si lo trae, anótalo aquí.`}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={texto} onChange={(e) => { setTexto(e.target.value); setEstado(null); }} placeholder={pasaporte ? 'Pasaporte' : '000-0000000-0'}
          autoComplete="off" maxLength={20} style={{ flex: '1 1 160px', minWidth: 0 }} aria-label={`Cédula o pasaporte de ${quien}`} />
        <button type="button" className="chico" disabled={estado === 'guardando' || !texto.trim()} onClick={guardar}>
          {estado === 'guardando' ? 'Guardando…' : 'Guardar documento'}
        </button>
      </div>
      <label className="mc-check-pasaporte"><input type="checkbox" checked={pasaporte} onChange={(e) => setPasaporte(e.target.checked)} /> Es pasaporte</label>
      {(estado?.error || (!rev.vacio && (rev.error || rev.aviso))) && <p className="esperados-falta" style={{ margin: '4px 0 0', fontSize: 13 }}>{estado?.error || rev.error || rev.aviso}</p>}
    </div>
  );
}

const PUESTO = { domestica: 'Empleada doméstica', encargado: 'Encargado', jardinero: 'Jardinero', cuidador: 'Cuidador', motorista: 'Motorista', otro: 'Otro' };

// Registro de entrada/salida de un empleado del propietario escaneado.
function ModalAccesoEmpleado({ empleado, onCerrar }) {
  const [guardando, setGuardando] = useState(null); // 'entrada' | 'salida'
  const [acompanan, setAcompanan] = useState([]); // ids de dependientes que vienen con él
  const deps = empleado.dependientes || [];
  const marcar = (id) => setAcompanan((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const [resultado, setResultado] = useState(null);
  const [barrera, setBarrera] = useState(null);
  const [error, setError] = useState(null);
  // Cédula que la garita anota en el momento (trabajador o dependiente adulto sin documento).
  const [faltaEmp, setFaltaEmp] = useState(!!empleado.sin_documento);
  const [anotados, setAnotados] = useState([]); // ids de dependientes ya completados
  const faltaDep = (d) => d.sin_documento && !anotados.includes(d.id);

  async function registrar(tipo) {
    setGuardando(tipo);
    setError(null);
    try {
      const r = await api.post('/empleados-propietario/acceso', { codigo: empleado.codigo, tipo, acompanantes: acompanan });
      setResultado(r.tipo);
      setBarrera(r.barrera);
      avisarBarrera(r.barrera);
    } catch (e) {
      setError(e.message);
      setGuardando(null);
    }
  }

  const sugerido = empleado.sugerido || 'entrada';

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Acceso de empleado</h3>
        <div className="card" style={{ background: 'var(--verde-muy-claro)', borderColor: 'var(--verde-claro)', marginBottom: 14, padding: 12 }}>
          {empleado.foto && (
            <img src={empleado.foto} alt={`Foto de ${empleado.nombre}`}
              style={{ display: 'block', width: 120, height: 120, objectFit: 'cover', borderRadius: '50%', margin: '0 auto 10px', border: '3px solid #fff' }} />
          )}
          👷 <strong>{empleado.nombre}</strong> · {PUESTO[empleado.puesto] || empleado.puesto || 'Empleado'}
          <div style={{ fontSize: 15, color: 'var(--texto-suave)', marginTop: 4 }}>
            {empleado.propietario_nombre ? `Propietario: ${empleado.propietario_nombre}` : ''}
            {empleado.propiedad ? ` · ${empleado.propiedad}` : ''}
            {empleado.carnet ? ` · Carné ${empleado.carnet}` : ''}
          </div>
          {faltaEmp && (
            <AnotarDocumento ruta={`/empleados-propietario/${empleado.id}/documento`} quien={empleado.nombre}
              bloqueo={empleado.bloqueo_documento} onListo={() => setFaltaEmp(false)} />
          )}
        </div>

        {resultado ? (
          <>
            <p className="ok-msg">✓ {resultado === 'entrada' ? 'Entrada' : 'Salida'} registrada para {empleado.nombre}{acompanan.length ? ` y ${deps.filter((d) => acompanan.includes(d.id)).map((d) => d.nombre).join(', ')}` : ''}.</p>
            {barrera === 'abierta' && <p className="ok-msg">🚧 Brazo del portón abierto.</p>}
            <div className="pie-modal"><button onClick={onCerrar}>Cerrar</button></div>
          </>
        ) : (
          <>
            {deps.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <p className="descripcion" style={{ margin: '0 0 8px' }}>¿Viene acompañado? Marca a sus dependientes:</p>
                <div style={{ display: 'grid', gap: 8 }}>
                  {deps.map((d) => (
                    <div key={d.id}>
                    <label className="card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 10, cursor: 'pointer', borderColor: acompanan.includes(d.id) ? 'var(--verde)' : undefined }}>
                      <input type="checkbox" checked={acompanan.includes(d.id)} onChange={() => marcar(d.id)} style={{ width: 22, height: 22 }} />
                      {d.foto ? <img src={d.foto} alt="" style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: '50%' }} />
                        : <span style={{ fontSize: 26 }}>🧒</span>}
                      <span><strong>{d.nombre}</strong>
                        <span style={{ display: 'block', fontSize: 14, color: 'var(--texto-suave)' }}>
                          {[d.parentesco, edad(d.fecha_nacimiento) != null ? `${edad(d.fecha_nacimiento)} años` : null].filter(Boolean).join(' · ')}
                        </span></span>
                    </label>
                    {faltaDep(d) && (
                      <AnotarDocumento ruta={`/empleados-propietario/dependientes/${d.id}/documento`} quien={d.nombre} chico
                        bloqueo={empleado.bloqueo_documento} onListo={() => setAnotados((l) => [...l, d.id])} />
                    )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            <p className="descripcion">¿Qué movimiento registras?</p>
            {error && <p className="error">{error}</p>}
            <div className="acciones" style={{ gap: 10 }}>
              <button onClick={() => registrar('entrada')} disabled={!!guardando}>
                {guardando === 'entrada' ? 'Registrando...' : `⬇️ Entrada${sugerido === 'entrada' ? ' (sugerido)' : ''}`}
              </button>
              <button className="secundario" onClick={() => registrar('salida')} disabled={!!guardando}>
                {guardando === 'salida' ? 'Registrando...' : `⬆️ Salida${sugerido === 'salida' ? ' (sugerido)' : ''}`}
              </button>
              <button className="secundario" onClick={onCerrar}>Cancelar</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ModalVisita({ visitantePre, onCerrar, onGuardado }) {
  // Si viene de un QR escaneado, es visita a un propietario (invitado/familiar).
  const [modo, setModo] = useState('propietario'); // 'propietario' | 'servicio'
  const [visitantes, setVisitantes] = useState([]);
  const [propietarios, setPropietarios] = useState([]);
  const [datos, setDatos] = useState({
    visitante_id: visitantePre?.id || '',
    propietario_id: visitantePre?.propietario_id || '',
    motivo: '',
    autorizado_por: visitantePre?.propietario_nombre || '',
    estado: 'dentro', // la invitación del propietario ya es su autorización
    placa: visitantePre?.placa_vehiculo || '',
    documento: visitantePre?.documento || '',
    documento_tipo: tipoDe(visitantePre?.documento),
  });
  const revDoc = revisarDocumento(datos.documento, { pasaporte: datos.documento_tipo === 'pasaporte' });
  const [serv, setServ] = useState({ empresa: '', persona: '', documento: '', documento_tipo: '', placa: '', motivo: '', estado: 'dentro' });
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  // Hora REAL de la entrada (si se anota después, p. ej., sin sistema).
  // null = ahora (sigue el reloj aunque el formulario quede abierto).
  const [horaEntrada, setHoraEntrada] = useState(null);
  const horaParaEnviar = () => (!horaEntrada || horaEntrada === horaAhoraRD() ? null : horaRDaISO(horaEntrada));

  useEffect(() => {
    api.get('/visitantes').then(setVisitantes).catch(() => {});
    api.get('/propietarios').then(setPropietarios).catch(() => {});
  }, []);

  function elegirVisitante(id) {
    const v = visitantes.find((x) => String(x.id) === String(id));
    setDatos((d) => ({ ...d, visitante_id: id, propietario_id: v?.propietario_id || d.propietario_id, placa: v?.placa_vehiculo || '', documento: v?.documento || '', documento_tipo: tipoDe(v?.documento) }));
  }
  const setS = (k, v) => setServ((s) => ({ ...s, [k]: v }));

  async function enviar(e) {
    e.preventDefault();
    setError(null);
    try {
      let r;
      if (modo === 'servicio') {
        if (!serv.empresa.trim()) { setError('Indica la empresa o institución.'); return; }
        setGuardando(true);
        r = await api.post('/visitas', {
          servicio: { empresa: serv.empresa.trim(), persona: serv.persona.trim(), documento: serv.documento.trim(), documento_tipo: serv.documento_tipo, placa: serv.placa.trim(), motivo: serv.motivo.trim() },
          motivo: serv.motivo.trim(),
          estado: serv.estado,
          hora: serv.estado === 'dentro' ? horaParaEnviar() : null,
        });
      } else {
        if (!datos.visitante_id) { setError('Selecciona el visitante.'); return; }
        if (!revDoc.vacio && revDoc.error) { setError(revDoc.error); return; }
        setGuardando(true);
        r = await api.post('/visitas', { ...datos, propietario_id: datos.propietario_id || null, hora: datos.estado === 'dentro' ? horaParaEnviar() : null });
      }
      avisarBarrera(r?.barrera);
      onGuardado();
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h3>Registrar visita</h3>

        {/* Selector de tipo (oculto si se llegó por escaneo de QR) */}
        {!visitantePre && (
          <div className="campo">
            <label>¿Qué tipo de acceso es?</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className={modo === 'propietario' ? '' : 'secundario'} style={{ flex: 1 }} onClick={() => setModo('propietario')}>Visita a un propietario</button>
              <button type="button" className={modo === 'servicio' ? '' : 'secundario'} style={{ flex: 1 }} onClick={() => setModo('servicio')}>Empresa de servicio / institución</button>
            </div>
          </div>
        )}

        {visitantePre && (
          <div className="card" style={{ background: 'var(--verde-muy-claro)', borderColor: 'var(--verde-claro)', marginBottom: 14, padding: 12 }}>
            ✅ Credencial escaneada: <strong>{visitantePre.nombre}</strong> ({visitantePre.codigo})
            {Number(visitantePre.acompanantes) > 0 && <> · <strong>+ {visitantePre.acompanantes} acompañante{Number(visitantePre.acompanantes) === 1 ? '' : 's'} autorizado{Number(visitantePre.acompanantes) === 1 ? '' : 's'}</strong></>}
          </div>
        )}

        {modo === 'propietario' ? (
          <>
            <div className="campo">
              <label>Visitante *</label>
              {visitantePre && String(datos.visitante_id) === String(visitantePre.id) && !visitantes.length
                ? <div className="elegir-elegido"><strong>✓ {visitantePre.nombre}</strong></div>
                : <ElegirVisitante visitantes={visitantes} valor={datos.visitante_id} onElegir={elegirVisitante} />}
              {!datos.visitante_id && (
                <p style={{ fontSize: 14, color: 'var(--texto-suave)', margin: '6px 0 0' }}>
                  ¿No está en la lista? Llama al propietario que lo invita: solo él puede enviarle la invitación (o cambiarle el día) desde su cuenta. Si es un proveedor o contratista, regístralo en Visitantes como «Proveedor».
                </p>
              )}
            </div>
            <div className="campo">
              <label>Propietario que recibe</label>
              <ElegirPropietario propietarios={propietarios} valor={datos.propietario_id} vacio="Sin propietario (servicio o áreas comunes)"
                onElegir={(v) => setDatos((d) => ({ ...d, propietario_id: v }))} />
            </div>
            <div className="campo">
              <label>Cédula o pasaporte (recomendado)</label>
              <input value={datos.documento} placeholder="000-0000000-0" autoComplete="off" maxLength={20}
                onChange={(e) => setDatos((d) => ({ ...d, documento: e.target.value }))} />
              <label className="mc-check-pasaporte"><input type="checkbox" checked={datos.documento_tipo === 'pasaporte'}
                onChange={(e) => setDatos((d) => ({ ...d, documento_tipo: e.target.checked ? 'pasaporte' : '' }))} /> 🛂 Es pasaporte (extranjero)</label>
              {!revDoc.vacio && (revDoc.error || revDoc.aviso) && <p style={{ fontSize: 13, color: '#b45309', margin: '4px 0 0' }}>⚠ {revDoc.error || revDoc.aviso}</p>}
            </div>
            <div className="campo">
              <label>Placa del vehículo (si llegó en vehículo)</label>
              <input value={datos.placa} placeholder="Ej.: A123456 · vacío = a pie" autoCapitalize="characters" maxLength={12}
                onChange={(e) => setDatos((d) => ({ ...d, placa: e.target.value.toUpperCase() }))} />
            </div>
            <div className="campo">
              <label>Motivo de la visita</label>
              <input value={datos.motivo} onChange={(e) => setDatos((d) => ({ ...d, motivo: e.target.value }))} />
            </div>
            <div className="campo">
              <label>Autorizado por</label>
              <input value={datos.autorizado_por} placeholder="Nombre de quien autoriza" onChange={(e) => setDatos((d) => ({ ...d, autorizado_por: e.target.value }))} />
            </div>
            <div className="campo">
              <label>Estado inicial</label>
              <select value={datos.estado} onChange={(e) => setDatos((d) => ({ ...d, estado: e.target.value }))}>
                {ESTADOS.map((e) => <option key={e.valor} value={e.valor}>{e.label}</option>)}
              </select>
              <p className={datos.estado === 'dentro' ? 'descripcion' : 'esperados-falta'} style={{ margin: '4px 0 0', fontSize: 13 }}>
                {datos.estado === 'dentro'
                  ? '«Dentro» registra su ENTRADA ahora y abre la barrera.'
                  : 'Con este estado NO se registra su entrada: queda en espera. Si ya está entrando, elige «Dentro».'}
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="campo">
              <label>Empresa o institución *</label>
              <input list="empresas-comunes" value={serv.empresa} placeholder="Ej.: Edesur, Claro, Ayuntamiento…" onChange={(e) => setS('empresa', e.target.value)} />
              <datalist id="empresas-comunes">
                {EMPRESAS_COMUNES.map((x) => <option key={x} value={x} />)}
              </datalist>
            </div>
            <div className="campo">
              <label>Persona / técnico (opcional)</label>
              <input value={serv.persona} placeholder="Nombre de quien llega" onChange={(e) => setS('persona', e.target.value)} />
            </div>
            <div className="fila">
              <div className="campo"><label>Cédula o pasaporte (opcional)</label><input value={serv.documento} onChange={(e) => setS('documento', e.target.value)} />
                <label className="mc-check-pasaporte"><input type="checkbox" checked={serv.documento_tipo === 'pasaporte'} onChange={(e) => setS('documento_tipo', e.target.checked ? 'pasaporte' : '')} /> 🛂 Es pasaporte</label></div>
              <div className="campo"><label>Placa del vehículo (opcional)</label><input value={serv.placa} onChange={(e) => setS('placa', e.target.value)} /></div>
            </div>
            <div className="campo">
              <label>Motivo</label>
              <input value={serv.motivo} placeholder="Ej.: lectura de medidor, reparación, inspección…" onChange={(e) => setS('motivo', e.target.value)} />
            </div>
            <div className="campo">
              <label>Estado inicial</label>
              <select value={serv.estado} onChange={(e) => setS('estado', e.target.value)}>
                {ESTADOS.map((e) => <option key={e.valor} value={e.valor}>{e.label}</option>)}
              </select>
              <p style={{ fontSize: 14, color: 'var(--texto-suave)', margin: '6px 0 0' }}>«Dentro» registra la entrada y abre el brazo de una vez.</p>
            </div>
          </>
        )}

        {(modo === 'servicio' ? serv.estado : datos.estado) === 'dentro' && (
          <div className="campo">
            <label htmlFor="vis-hora">Hora de entrada</label>
            <div className="ph-fila">
              <input id="vis-hora" type="time" value={horaEntrada || horaAhoraRD()} onChange={(e) => setHoraEntrada(e.target.value || null)} />
              {horaEntrada && <button type="button" className="secundario" onClick={() => setHoraEntrada(null)}>Ahora</button>}
            </div>
            <p style={{ fontSize: 14, color: 'var(--texto-suave)', margin: '6px 0 0' }}>
              {!horaEntrada || horaEntrada === horaAhoraRD() ? 'Entra ahora. Si entró antes (p. ej., estuviste sin sistema), pon la hora real: así no se abre el brazo.' : 'Se anota con esa hora y no se abre el brazo (ya entró).'}
            </p>
          </div>
        )}

        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit" disabled={guardando}>{guardando ? 'Guardando...' : (modo === 'servicio' ? serv.estado : datos.estado) === 'dentro' ? 'Registrar entrada' : 'Registrar en espera'}</button>
        </div>
      </form>
    </div>
  );
}
