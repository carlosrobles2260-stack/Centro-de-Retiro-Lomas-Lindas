import { useEffect, useState, useCallback } from 'react';
import ElegirArchivo from '../components/ElegirArchivo.jsx';
import DatosAcceso from '../components/DatosAcceso.jsx';
import EnvioAccesos from '../components/EnvioAccesos.jsx';
import ImportarBalance from '../components/ImportarBalance.jsx';
import Paginacion from '../components/Paginacion.jsx';
import { api } from '../lib/api.js';
import { dinero } from '../lib/format.jsx';
import { exportarExcel, exportarPDF } from '../lib/exportar.js';
import { useAuth } from '../lib/auth.jsx';
import { Telefono } from '../lib/telefonos.jsx';

const soloCifras = (t) => String(t || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
import { archivoAImagenBase64 } from '../lib/imagen.js';

const TIPOS = [
  { valor: 'solar', label: 'Solar' },
  { valor: 'edificado', label: 'Edificado' },
];
const etiquetaTipo = (v) => TIPOS.find((t) => t.valor === v)?.label || v;

const POR_PAGINA = 10;

export default function Propietarios() {
  // Seguridad solo consulta: sin altas/edición/accesos ni datos financieros.
  const { puede, veFinanzas, usuario } = useAuth();
  // Enviar el acceso a varios: solo la oficina (la ruta del servidor también lo exige).
  const enviaAccesos = ['admin', 'administracion'].includes(usuario?.rol);
  const [envioVarios, setEnvioVarios] = useState(false);
  const [importando, setImportando] = useState(false); // «📤 Importar balance» (Excel de la oficina)
  const escribe = puede('propietarios', 'escribir');
  const finanzas = veFinanzas();
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [modal, setModal] = useState(null); // null | {} nuevo | fila editar
  const [acceso, setAcceso] = useState(null); // resultado de crear/restablecer acceso
  const [q, setQ] = useState('');          // texto de búsqueda (lo que se escribe)
  const [busqueda, setBusqueda] = useState(''); // búsqueda aplicada (con retardo)
  const [filtroLoc, setFiltroLoc] = useState(''); // '' todos | '1' localizables | '0' no
  const [filtroDeuda, setFiltroDeuda] = useState(''); // '' | 'con' | 'sin'
  const [conTel, setConTel] = useState(false);
  const [conCorreo, setConCorreo] = useState(''); // '' todos · '1' con correo · '0' sin correo
  const [orden, setOrden] = useState('nombre'); // nombre | carnet | saldo | cedula
  const [dir, setDir] = useState('asc');
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(1);
  const [total, setTotal] = useState(0);

  // Los filtros y el orden de la pantalla (los usa la lista y el Excel).
  const paramsFiltros = () => {
    const params = new URLSearchParams();
    if (busqueda) params.set('q', busqueda);
    if (filtroLoc) params.set('localizable', filtroLoc);
    if (filtroDeuda) params.set('deuda', filtroDeuda);
    if (conTel) params.set('con_tel', '1');
    if (conCorreo) params.set('con_correo', conCorreo);
    params.set('orden', orden);
    params.set('dir', dir);
    return params;
  };

  const cargar = useCallback(async () => {
    setCargando(true);
    const params = paramsFiltros();
    params.set('pagina', String(pagina));
    params.set('limite', String(POR_PAGINA));
    const r = await api.get(`/propietarios?${params.toString()}`);
    setFilas(r.datos || []);
    setPaginas(r.paginas || 1);
    setTotal(r.total || 0);
    setCargando(false);
    // Si quedamos en una página que ya no existe (p. ej. al eliminar), retrocede.
    if (pagina > (r.paginas || 1)) setPagina(r.paginas || 1);
  }, [pagina, busqueda, filtroLoc, filtroDeuda, conTel, conCorreo, orden, dir]);

  // Excel de TODOS los que cumplen el filtro (no solo la página que se ve).
  const [exportando, setExportando] = useState(false);
  const [errorExcel, setErrorExcel] = useState('');
  // Lo que dicen los filtros elegidos, para el título del reporte y el nombre del archivo.
  const filtrosElegidos = () => {
    const t = [];
    if (filtroLoc === '1') t.push(['localizables', 'localizables']);
    if (filtroLoc === '0') t.push(['no localizables', 'no-localizables']);
    if (filtroDeuda === 'con') t.push(['con deuda', 'con-deuda']);
    if (filtroDeuda === 'sin') t.push(['al día', 'al-dia']);
    if (conCorreo === '1') t.push(['con correo', 'con-correo']);
    if (conCorreo === '0') t.push(['sin correo', 'sin-correo']);
    if (conTel) t.push(['con teléfono', 'con-telefono']);
    return t;
  };
  const unirConY = (l) => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}`);
  const ORDEN_TXT = { nombre: 'nombre', carnet: 'carnet', saldo: 'saldo pendiente', cedula: 'cédula' };

  // Columnas del reporte: no se repite lo que ya dice el filtro (p. ej. «Localizable»
  // cuando solo salen los localizables) y la deuda va como moneda.
  function columnasReporte(pdf) {
    const sino = (v) => (Number(v ?? 1) ? 'Sí' : 'No');
    const telefonos = (_, f) => [...new Set([f.movil, f.telefono].map((x) => String(x || '').trim()).filter(Boolean))].join(' / ');
    const app = (_, f) => (Number(f.cuentas_usando) > 0 ? 'Sí, entra' : Number(f.cuentas_acceso) > 0 ? 'Aún no entra' : 'No');
    const cols = [
      { key: 'carnet', label: 'Carnet', ancho: 8, anchoPdf: 14, alinear: 'center' },
      { key: 'nombre', label: 'Propietario', ancho: 32, negrita: true },
      { key: 'propiedad', label: 'Propiedad', ancho: 20, fmt: (v, f) => [v, f.tipo_propiedad ? etiquetaTipo(f.tipo_propiedad) : ''].filter(Boolean).join(' · ') },
      { key: 'documento', label: 'Cédula', ancho: 15, anchoPdf: 26 },
      { key: 'movil', label: 'Teléfono', ancho: 26, fmt: telefonos },
    ];
    if (conCorreo !== '0') cols.push({ key: 'email', label: 'Correo', ancho: 32 });
    if (!filtroLoc) cols.push({ key: 'localizable', label: 'Localizable', ancho: 11, anchoPdf: 18, alinear: 'center', fmt: sino });
    cols.push({ key: 'cuentas_usando', label: 'Usa la app', ancho: 16, anchoPdf: 24, fmt: app });
    if (finanzas && filtroDeuda !== 'sin') {
      cols.push(pdf
        ? { key: 'saldo', label: 'Saldo pendiente', alinear: 'right', anchoPdf: 28, fmt: (v) => dinero(v) }
        : { key: 'saldo', label: 'Saldo pendiente (RD$)', ancho: 18, fmt: (v) => Number(v) || 0, formato: '#,##0.00' });
    }
    return cols;
  }

  // Excel o PDF de TODOS los que cumplen el filtro (no solo la página que se ve).
  async function exportar(tipo) {
    setExportando(tipo);
    setErrorExcel('');
    try {
      const r = await api.get(`/propietarios?${paramsFiltros().toString()}`);
      const lista = Array.isArray(r) ? r : (r.datos || []);
      const filtros = filtrosElegidos();
      const titulo = filtros.length ? `Propietarios ${unirConY(filtros.map((f) => f[0]))}` : 'Todos los propietarios';
      const hoy = new Date().toLocaleDateString('es-DO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Santo_Domingo' });
      const subtitulo = [
        `${lista.length} ${lista.length === 1 ? 'propietario' : 'propietarios'}`,
        busqueda ? `búsqueda «${busqueda}»` : null,
        `ordenados por ${ORDEN_TXT[orden] || orden}${orden === 'saldo' ? (dir === 'desc' ? ' (mayor a menor)' : ' (menor a mayor)') : ''}`,
        hoy,
      ].filter(Boolean).join(' · ');
      const totalSaldo = lista.reduce((s, f) => s + (Number(f.saldo) || 0), 0);
      const pie = finanzas && filtroDeuda !== 'sin' ? `Total pendiente: ${dinero(totalSaldo)}` : null;
      // El nombre del archivo dice qué filtro se usó.
      const nombre = ['propietarios', ...filtros.map((f) => f[1]), busqueda ? 'busqueda' : null,
        new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' })].filter(Boolean).join('-');
      if (tipo === 'pdf') {
        await exportarPDF({ titulo, subtitulo, nombre, columnas: columnasReporte(true), filas: lista, pie, orientacion: 'landscape' });
      } else {
        await exportarExcel({ nombre, hoja: 'Propietarios', columnas: columnasReporte(false), filas: lista, titulo, subtitulo: pie ? `${subtitulo} · ${pie}` : subtitulo });
      }
    } catch (e) {
      setErrorExcel(`No se pudo crear el ${tipo === 'pdf' ? 'PDF' : 'Excel'} (${e.message}). Revisa tu conexión a internet y vuelve a intentarlo.`);
    } finally {
      setExportando(false);
    }
  }

  // Al cambiar un filtro u orden, vuelve a la primera página.
  const alFiltrar = (fn) => (v) => { fn(v); setPagina(1); };

  useEffect(() => { cargar(); }, [cargar]);

  // Aplica la búsqueda con un pequeño retardo y vuelve a la primera página.
  useEffect(() => {
    const t = setTimeout(() => { setBusqueda(q.trim()); setPagina(1); }, 350);
    return () => clearTimeout(t);
  }, [q]);

  function verCuenta(p) {
    window.open(`/cuenta/${p.token_cuenta}`, '_blank');
  }

  async function copiarEnlace(p) {
    const url = `${window.location.origin}/cuenta/${p.token_cuenta}`;
    try { await navigator.clipboard.writeText(url); alert('Enlace copiado:\n' + url); }
    catch { prompt('Copia el enlace del estado de cuenta:', url); }
  }

  async function crearAcceso(p) {
    // Sin correo en la ficha ni cuenta previa: se pide aquí (será su usuario y
    // queda guardado en la ficha), en lugar de dar un error.
    let email = '';
    if (!p.email && !p.acceso_email) {
      const escrito = prompt(`${p.nombre} no tiene correo registrado.\n\nEscribe su correo electrónico (será su usuario para entrar):`, '');
      if (escrito === null) return;
      email = escrito.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { alert('Ese correo no parece válido. Revísalo e inténtalo de nuevo.'); return; }
    } else {
      const verbo = p.acceso_email ? 'restablecer la contraseña del' : 'crear el';
      if (!confirm(`¿Deseas ${verbo} acceso con contraseña para ${p.nombre}?`)) return;
    }
    const mostrar = (r) => {
      setAcceso({ nombre: p.nombre, telefono: p.movil || p.telefono, subtitulo: p.carnet ? `Propietario · Carnet ${p.carnet}` : 'Propietario', ...r });
      cargar();
    };
    try {
      mostrar(await api.post(`/propietarios/${p.id}/acceso`, email ? { email } : {}));
    } catch (e) {
      // El correo ya es de una cuenta con otro rol: el admin puede convertirla
      // aquí mismo en cuenta de propietario de esta ficha.
      if (e.datos?.codigo === 'correo_en_otra_cuenta' && e.datos.puede_convertir) {
        const ok = confirm(`${e.message}\n\n¿Convertirla en cuenta de PROPIETARIO ligada a la ficha de ${p.nombre}?\n\n`
          + 'Dejará de tener los permisos de ese rol y verá su portal de propietario. Se le crea una clave temporal y su tarjeta de acceso.');
        if (!ok) return;
        try { mostrar(await api.post(`/propietarios/${p.id}/acceso`, { ...(email ? { email } : {}), convertir: true })); }
        catch (e2) { alert('Error: ' + e2.message); }
        return;
      }
      alert('Error: ' + e.message);
    }
  }

  return (
    <div>
      <div className="barra">
        <div>
          <h2>Propietarios</h2>
          <p className="descripcion">Registro de propietarios, su número de carnet y el solar o edificado asociado con fotos del frente.</p>
        </div>
        <div className="barra-botones">
          {enviaAccesos && finanzas && <button className="secundario" onClick={() => setImportando(true)} title="Sube el «LISTADO PARA COBRO» de la oficina y pon al día la deuda de cada propietario">📤 Importar balance</button>}
          {enviaAccesos && <button className="secundario" onClick={() => setEnvioVarios(true)}>📨 Enviar accesos a varios</button>}
          {escribe && <button onClick={() => setModal({})}>+ Nuevo propietario</button>}
        </div>
      </div>

      <div className="filtros">
        <input
          className="filtros-buscar"
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre, propiedad, carnet, documento o correo…"
          aria-label="Buscar propietario"
        />
        <div className="filtros-controles">
          {finanzas && <select value={filtroDeuda} onChange={(e) => alFiltrar(setFiltroDeuda)(e.target.value)} aria-label="Filtrar por deuda" title="Filtrar por deuda">
            <option value="">Deuda: todos</option>
            <option value="con">Con deuda</option>
            <option value="sin">Al día</option>
          </select>}
          <select value={filtroLoc} onChange={(e) => alFiltrar(setFiltroLoc)(e.target.value)} aria-label="Filtrar por localizable" title="Filtrar por si se puede contactar">
            <option value="">Contacto: todos</option>
            <option value="1">Localizables</option>
            <option value="0">No localizables</option>
          </select>
          <label className="chip-filtro" title="Solo con teléfono">
            <input type="checkbox" checked={conTel} onChange={(e) => alFiltrar(setConTel)(e.target.checked)} /> Con teléfono
          </label>
          {/* «Sin correo» (7-dic-2026): para saber a quién pedirle el correo. */}
          <select value={conCorreo} onChange={(e) => alFiltrar(setConCorreo)(e.target.value)} aria-label="Filtrar por correo" title="Filtrar por si tiene correo">
            <option value="">Correo: todos</option>
            <option value="1">Con correo</option>
            <option value="0">📭 Sin correo</option>
          </select>
          <div className="filtros-orden">
            <select value={orden} onChange={(e) => alFiltrar(setOrden)(e.target.value)} aria-label="Ordenar por" title="Ordenar (indexar) la lista">
              <option value="nombre">Ordenar: Nombre</option>
              <option value="carnet">Ordenar: Carnet</option>
              {finanzas && <option value="saldo">Ordenar: Saldo</option>}
              <option value="cedula">Ordenar: Cédula</option>
            </select>
            <button
              type="button"
              className="secundario filtros-dir"
              onClick={() => alFiltrar(setDir)(dir === 'asc' ? 'desc' : 'asc')}
              title={dir === 'asc' ? 'Ascendente (A→Z, menor→mayor)' : 'Descendente (Z→A, mayor→menor)'}
              aria-label="Cambiar dirección del orden"
            >
              {dir === 'asc' ? '↑' : '↓'}
            </button>
          </div>
          {!cargando && (
            <span className="filtros-conteo">{total} propietario{total === 1 ? '' : 's'}</span>
          )}
          <button type="button" className="secundario" onClick={() => exportar('excel')} disabled={!!exportando || cargando || !total} title="Descarga en Excel todos los propietarios de este filtro">
            {exportando === 'excel' ? 'Preparando…' : '📥 Excel'}
          </button>
          <button type="button" className="secundario" onClick={() => exportar('pdf')} disabled={!!exportando || cargando || !total} title="PDF listo para imprimir o enviar: cada propietario en una línea">
            {exportando === 'pdf' ? 'Preparando…' : '📄 PDF'}
          </button>
        </div>
      </div>
      {errorExcel && <p className="error">{errorExcel}</p>}

      <div>
        {cargando ? (
          <div className="cargando">Cargando...</div>
        ) : filas.length === 0 ? (
          <div className="vacio">{busqueda ? `No se encontraron propietarios para "${busqueda}".` : 'No hay propietarios registrados.'}</div>
        ) : (
          <div className="inc-lista">
            {filas.map((p) => {
              const debe = Number(p.saldo) > 0;
              return (
                <article key={p.id} className="card inc-card">
                  <div className="inc-cab">
                    <span className="inc-tipo">{p.nombre}</span>
                    {p.carnet && <span className="tarj-chip">Carnet {p.carnet}</span>}
                  </div>
                  <div className="inc-suave">
                    {p.propiedad || 'Sin propiedad'}{p.tipo_propiedad ? ` · ${etiquetaTipo(p.tipo_propiedad)}` : ''}
                  </div>
                  {(!Number(p.localizable ?? 1) || !p.activo) && (
                    <div className="prop-tags">
                      {!Number(p.localizable ?? 1) && <span className="prop-tag alerta">No localizable</span>}
                      {!p.activo && <span className="prop-tag gris">Inactivo</span>}
                    </div>
                  )}
                  <div className="inc-meta">
                    {/* Teléfono y móvil: el móvil se muestra si es distinto (o si no hay teléfono). */}
                    {p.telefono || p.movil ? <>
                      {p.telefono && <span><Telefono numero={p.telefono} sinWhatsApp={!!p.movil && soloCifras(p.movil) !== soloCifras(p.telefono)} /></span>}
                      {p.movil && soloCifras(p.movil) !== soloCifras(p.telefono) && <span>Móvil: <Telefono numero={p.movil} /></span>}
                    </> : <span>📞 Sin teléfono</span>}
                    {p.email ? <span>✉ {p.email}</span> : <span className="sin-dato">✉ Sin correo</span>}
                    {p.documento && <span>🪪 Céd. {p.documento}</span>}
                    {p.acceso_email && <span style={{ color: 'var(--verde)' }}>🔑 Acceso: {p.acceso_email}</span>}
                    {Number(p.cuentas_acceso) > (p.acceso_email ? 1 : 0) && escribe && (
                      <button type="button" className="enlace-cuentas" onClick={() => setModal(p)} title="Ver quiénes entran al portal con esta propiedad">
                        👥 {p.cuentas_acceso} {Number(p.cuentas_acceso) === 1 ? 'cuenta' : 'cuentas'} con acceso
                      </button>
                    )}
                  </div>
                  {finanzas && <div className={debe ? 'tarj-saldo debe' : 'tarj-saldo'}>
                    {debe ? <>Saldo pendiente: <strong>{dinero(p.saldo)}</strong></> : 'Al día'}
                  </div>}
                  {(finanzas || escribe) && <div className="tarj-botones">
                    {finanzas && <button className="secundario chico" onClick={() => verCuenta(p)} title="Abrir el estado de cuenta">Cuenta</button>}
                    {finanzas && <button className="secundario chico" onClick={() => copiarEnlace(p)} title="Copiar el enlace privado">Enlace</button>}
                    {escribe && <button className="secundario chico acc-acceso" onClick={() => crearAcceso(p)} title="Crear o restablecer el acceso con contraseña">{p.acceso_email ? 'Restablecer' : 'Acceso'}</button>}
                    {/* «Eliminar» está dentro de Editar, al final: solo para fichas creadas por error. */}
                    {escribe && <button className="secundario chico" onClick={() => setModal(p)}>Editar</button>}
                  </div>}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {!cargando && <Paginacion pagina={pagina} paginas={paginas} total={total} onCambio={setPagina} etiqueta="propietario" />}

      {modal && (
        <ModalPropietario
          key={modal.id || 'nuevo'}
          propietario={modal}
          onCerrar={() => setModal(null)}
          onGuardado={() => { setModal(null); cargar(); }}
          onAbrirOtra={async (id) => { try { setModal(await api.get(`/propietarios/${id}`)); } catch (e) { alert(e.message); } }}
        />
      )}

      {envioVarios && <EnvioAccesos onCerrar={() => { setEnvioVarios(false); cargar(); }} />}
      {importando && <ImportarBalance onCerrar={() => { setImportando(false); cargar(); }} />}

      {acceso && (
        <DatosAcceso
          titulo="Acceso del propietario"
          nombre={acceso.nombre}
          email={acceso.email}
          enlace={acceso.enlace}
          clave={acceso.password}
          telefono={acceso.telefono}
          subtitulo={acceso.subtitulo}
          esPropietario
          onCerrar={() => setAcceso(null)}
        />
      )}
    </div>
  );
}

function ModalPropietario({ propietario, onCerrar, onGuardado, onAbrirOtra }) {
  const esNuevo = !propietario.id;
  const [datos, setDatos] = useState({
    nombre: propietario.nombre || '',
    carnet: propietario.carnet || '',
    tipo_propiedad: propietario.tipo_propiedad || '',
    propiedad: propietario.propiedad || '',
    tipo_documento: propietario.tipo_documento || 'cedula',
    documento: propietario.documento || '',
    fecha_nacimiento: propietario.fecha_nacimiento || '',
    nacionalidad: propietario.nacionalidad || '',
    telefono: propietario.telefono || '',
    movil: propietario.movil || '',
    email: propietario.email || '',
    direccion: propietario.direccion || '',
    vive_fuera: propietario.vive_fuera ?? 0,
    pais_residencia: propietario.pais_residencia || '',
    representante: propietario.representante || '',
    representante_telefono: propietario.representante_telefono || '',
    representante_documento: propietario.representante_documento || '',
    nic_edesur: propietario.nic_edesur || '',
    localizable: propietario.localizable ?? 1,
    activo: propietario.activo ?? 1,
  });
  const [fotos, setFotos] = useState(propietario.fotos || []); // URLs ya guardadas
  const [nuevas, setNuevas] = useState([]); // base64 por subir
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const set = (k, v) => setDatos((d) => ({ ...d, [k]: v }));

  // Aviso de ficha repetida: mientras se escribe el nombre, el carnet o la
  // cédula de una ficha NUEVA, se buscan las parecidas (medio segundo después).
  const [parecidas, setParecidas] = useState([]);
  useEffect(() => {
    if (!esNuevo) return undefined;
    const t = setTimeout(() => {
      const q = new URLSearchParams({ nombre: datos.nombre, carnet: datos.carnet, documento: datos.documento });
      api.get(`/propietarios/parecidos?${q.toString()}`).then(setParecidas).catch(() => setParecidas([]));
    }, 500);
    return () => clearTimeout(t);
  }, [esNuevo, datos.nombre, datos.carnet, datos.documento]);
  const nombreEsNumero = /^[\d\s.,#-]+$/.test(datos.nombre.trim());
  const carnetRepetido = parecidas.some((f) => f.motivo === 'carnet');

  async function agregarFotos(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    try {
      for (const file of files) {
        const b64 = await archivoAImagenBase64(file);
        setNuevas((n) => [...n, b64]);
      }
    } catch (err) { setError(err.message); }
  }

  async function enviar(ev) {
    ev.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const payload = { ...datos, activo: Number(datos.activo) ? 1 : 0, localizable: Number(datos.localizable) ? 1 : 0, fotos, fotos_base64: nuevas };
      if (esNuevo) await api.post('/propietarios', payload);
      else await api.put(`/propietarios/${propietario.id}`, payload);
      onGuardado();
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  }

  // Solo fichas sin datos: el servidor lo comprueba y explica qué tiene si no se puede.
  async function eliminarFicha() {
    if (!confirm(`¿Eliminar la ficha de ${propietario.nombre}?\n\n`
      + 'Solo se puede eliminar una ficha creada por error y sin datos (facturas, pagos, cuenta de acceso, empleados, visitas). '
      + 'No se puede deshacer.')) return;
    setError(null);
    setGuardando(true);
    try {
      await api.del(`/propietarios/${propietario.id}`);
      onGuardado();
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h3>{esNuevo ? 'Nuevo propietario' : 'Editar propietario'}</h3>
        {!esNuevo && <CuentasConAcceso propietario={propietario} />}

        <div className="campo">
          <label>Nombre completo *</label>
          <input value={datos.nombre} required onChange={(e) => set('nombre', e.target.value)} />
          {nombreEsNumero && (
            <p className="aviso-duplicado">✋ El nombre no puede ser solo números. Si es el carnet, escríbelo abajo en «Número de carnet» y pon aquí el nombre del dueño.</p>
          )}
        </div>

        {esNuevo && parecidas.length > 0 && (
          <div className="aviso-duplicado">
            <strong>{carnetRepetido ? '✋ Ese carnet ya tiene ficha' : '⚠️ ¿Ya existe esta ficha?'}</strong>
            <ul>
              {parecidas.map((f) => (
                <li key={f.id}>
                  <span>
                    <b>{f.nombre}</b>
                    {f.carnet ? ` · Carnet ${f.carnet}` : ''}{f.propiedad ? ` · ${f.propiedad}` : ''}
                    {!Number(f.activo ?? 1) ? ' · inactiva' : ''}
                    <small> ({f.motivo === 'carnet' ? 'mismo carnet' : f.motivo === 'cedula' ? 'misma cédula' : 'nombre parecido'})</small>
                  </span>
                  {onAbrirOtra && <button type="button" className="secundario chico" onClick={() => onAbrirOtra(f.id)}>Abrir ficha</button>}
                </li>
              ))}
            </ul>
            <p>
              Si es la misma propiedad, <b>no la crees otra vez</b>: ábrela y edítala.
              Para darle acceso a <b>otra persona</b> en esa propiedad (copropietario, familiar), ve a <b>Usuarios → «+ Nuevo»</b> y búscala por el carnet.
              {!carnetRepetido && ' Si es otra propiedad del mismo dueño, sigue y guarda con su propio carnet.'}
            </p>
          </div>
        )}

        <div className="fila">
          <div className="campo">
            <label>Número de carnet</label>
            <input value={datos.carnet} onChange={(e) => set('carnet', e.target.value)} placeholder="N.º de carnet del propietario" />
          </div>
          <div className="campo">
            <label>Fecha de nacimiento</label>
            <input type="date" value={datos.fecha_nacimiento} onChange={(e) => set('fecha_nacimiento', e.target.value)} />
          </div>
        </div>

        <div className="fila">
          <div className="campo">
            <label>Tipo de documento</label>
            <select value={datos.tipo_documento} onChange={(e) => set('tipo_documento', e.target.value)}>
              <option value="cedula">Cédula</option>
              <option value="pasaporte">Pasaporte</option>
            </select>
          </div>
          <div className="campo">
            <label>N.º de {datos.tipo_documento === 'pasaporte' ? 'pasaporte' : 'cédula'}</label>
            <input value={datos.documento} onChange={(e) => set('documento', e.target.value)} placeholder={datos.tipo_documento === 'pasaporte' ? 'N.º de pasaporte' : '000-0000000-0'} />
          </div>
        </div>

        <div className="campo">
          <label>Nacionalidad</label>
          <input value={datos.nacionalidad} onChange={(e) => set('nacionalidad', e.target.value)} placeholder="Ej: Dominicana" />
        </div>

        <div className="fila">
          <div className="campo">
            <label>Tipo de propiedad *</label>
            <select value={datos.tipo_propiedad} required onChange={(e) => set('tipo_propiedad', e.target.value)}>
              <option value="" disabled>Selecciona: solar o edificado</option>
              {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.label}</option>)}
            </select>
          </div>
          <div className="campo">
            <label>Solar / edificado (lote, casa o unidad)</label>
            <input value={datos.propiedad} onChange={(e) => set('propiedad', e.target.value)} placeholder="Ej: Solar 12, Residencia B-4" />
          </div>
        </div>

        <div className="fila">
          <div className="campo">
            <label>Teléfono (fijo)</label>
            <input value={datos.telefono} onChange={(e) => set('telefono', e.target.value)} />
          </div>
          <div className="campo">
            <label>Móvil (celular)</label>
            <input value={datos.movil} onChange={(e) => set('movil', e.target.value)} placeholder="Para WhatsApp" />
          </div>
        </div>

        <div className="campo">
          <label>Correo electrónico</label>
          <input type="email" value={datos.email} onChange={(e) => set('email', e.target.value)} />
        </div>

        <div className="campo">
          <label>Dirección de residencia (dónde vive)</label>
          <input value={datos.direccion} onChange={(e) => set('direccion', e.target.value)} placeholder="Calle, número, sector, ciudad" />
        </div>

        <div className="campo">
          <label className="sync-check">
            <input type="checkbox" checked={!!Number(datos.vive_fuera)} onChange={(e) => set('vive_fuera', e.target.checked ? 1 : 0)} />
            Reside fuera del país
          </label>
        </div>

        {!!Number(datos.vive_fuera) && (
          <div className="campo">
            <label>País de residencia</label>
            <input value={datos.pais_residencia} onChange={(e) => set('pais_residencia', e.target.value)} placeholder="Ej: Estados Unidos" />
          </div>
        )}

        <div className="fila">
          <div className="campo">
            <label>Representante autorizado{!!Number(datos.vive_fuera) && ' *'}</label>
            <input value={datos.representante} onChange={(e) => set('representante', e.target.value)} placeholder="Nombre de quien lo representa" />
          </div>
          <div className="campo">
            <label>Teléfono del representante</label>
            <input value={datos.representante_telefono} onChange={(e) => set('representante_telefono', e.target.value)} />
          </div>
        </div>

        <div className="campo">
          <label>Documento del representante</label>
          <input value={datos.representante_documento} onChange={(e) => set('representante_documento', e.target.value)} placeholder="Cédula / pasaporte del representante" />
        </div>
        <div className="campo">
          <label>Contrato de Edesur (NIC)</label>
          <input inputMode="numeric" value={datos.nic_edesur} onChange={(e) => set('nic_edesur', e.target.value)} placeholder="Número de contrato de la luz (opcional)" />
        </div>

        <div className="campo">
          <label>Fotos del frente de la propiedad</label>
          <ElegirArchivo multiple capture="environment" onChange={agregarFotos} />
          {(fotos.length > 0 || nuevas.length > 0) && (
            <div className="galeria-fotos">
              {fotos.map((f, i) => (
                <div key={`u${i}`} className="foto-item">
                  <img src={f} alt="propiedad" />
                  <button type="button" onClick={() => setFotos((a) => a.filter((_, j) => j !== i))}>✕</button>
                </div>
              ))}
              {nuevas.map((f, i) => (
                <div key={`n${i}`} className="foto-item">
                  <img src={f} alt="nueva" />
                  <button type="button" onClick={() => setNuevas((a) => a.filter((_, j) => j !== i))}>✕</button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="campo">
          <label className="sync-check">
            <input type="checkbox" checked={!!Number(datos.localizable)} onChange={(e) => set('localizable', e.target.checked ? 1 : 0)} />
            Se puede localizar / contactar (para el cobro)
          </label>
        </div>

        <div className="campo">
          <label className="sync-check">
            <input type="checkbox" checked={!!Number(datos.activo)} onChange={(e) => set('activo', e.target.checked ? 1 : 0)} />
            Propietario activo
          </label>
        </div>

        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit" disabled={guardando || (esNuevo && (carnetRepetido || nombreEsNumero))}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>

        {!esNuevo && (
          <div className="prop-eliminar">
            <p>Para quien ya no es propietario, desmarca <strong>«Propietario activo»</strong> y guarda: se conserva su historial.</p>
            <button type="button" className="peligro chico" onClick={eliminarFicha} disabled={guardando}>
              🗑️ Eliminar ficha (solo si se creó por error)
            </button>
          </div>
        )}
      </form>
    </div>
  );
}

// Quiénes entran al portal con esta propiedad (titular, cónyuge, hijos,
// apoderado, inquilino) y botón para quitarle el acceso a alguien.
function CuentasConAcceso({ propietario }) {
  const { usuario } = useAuth();
  const puedeQuitar = ['admin', 'administracion'].includes(usuario?.rol);
  const [cuentas, setCuentas] = useState(null);
  const [aviso, setAviso] = useState(null);

  const cargar = useCallback(() => {
    api.get(`/propietarios/${propietario.id}/cuentas`).then(setCuentas).catch(() => setCuentas([]));
  }, [propietario.id]);
  useEffect(() => { cargar(); }, [cargar]);

  async function quitar(c) {
    if (!confirm(`¿Quitarle el acceso a ${c.nombre} (${c.relacion})?\n\n`
      + 'Deja de entrar al portal de inmediato. Su historial se conserva y, si fue un error, '
      + 'se puede activar otra vez en «Usuarios».')) return;
    try {
      const r = await api.post(`/propietarios/${propietario.id}/cuentas/${c.id}/quitar`, {});
      setAviso(r.mensaje);
      cargar();
    } catch (e) { setAviso('No se pudo: ' + e.message); }
  }

  if (!cuentas) return null;
  const activas = cuentas.filter((c) => Number(c.activo) === 1);
  return (
    <details className="cuentas-acceso" open={activas.length > 1}>
      <summary>🔑 Cuentas con acceso a esta propiedad: <b>{activas.length}</b></summary>
      {cuentas.length === 0 ? (
        <p className="nota-chica">Nadie entra todavía al portal con esta propiedad. Para darle acceso al dueño usa el botón «Acceso» de la tarjeta.</p>
      ) : (
        <ul>
          {cuentas.map((c) => (
            <li key={c.id} className={Number(c.activo) === 1 ? '' : 'inactiva'}>
              <span>
                <b>{c.nombre}</b> · {c.relacion}
                {c.relacion === 'Sin indicar' && <span className="badge amarillo" style={{ marginLeft: 6 }} title="Edítala en «Usuarios» y escoge su relación con el titular">Falta la relación</span>}
                {Number(c.activo) !== 1 && <span className="badge gris" style={{ marginLeft: 6 }}>Sin acceso</span>}
                {Number(c.activo) === 1 && Number(c.debe_cambiar) === 1 && <span className="badge amarillo" style={{ marginLeft: 6 }}>Falta su primer acceso</span>}
                <small>{c.email}</small>
              </span>
              {puedeQuitar && Number(c.activo) === 1 && (
                <button type="button" className="peligro chico" onClick={() => quitar(c)}>Quitar acceso</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {aviso && <p className="ok-msg">{aviso}</p>}
      <p className="nota-chica">Todas estas cuentas ven lo mismo: cuotas, pagos, invitados y núcleo familiar. Para dar acceso a otra persona (cónyuge, hijo, apoderado), créala en «Usuarios» con su relación: al titular le llega un aviso.</p>
    </details>
  );
}
