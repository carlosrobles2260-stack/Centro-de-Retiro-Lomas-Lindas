import { Fragment, useEffect, useMemo, useState, useCallback } from 'react';
import TextoDictado from './TextoDictado.jsx';
import UbicacionGPS from './UbicacionGPS.jsx';
import ElegirArchivo from './ElegirArchivo.jsx';
import Paginacion from './Paginacion.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { archivoAImagenBase64 } from '../lib/imagen.js';
import { Telefono } from '../lib/telefonos.jsx';
import { exportarExcel } from '../lib/exportar.js';
import ElegirPropietario from './ElegirPropietario.jsx';

// Columnas de teléfono: se muestran como enlace para llamar con un toque.
const ES_TELEFONO = /^(telefono|movil|celular|telefono_emergencia|representante_telefono)$/;
// Texto para buscar: sin tildes ni mayúsculas («Jhon» encuentra «jhon», «Mejia» a «Mejía»).
const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Al buscar «23», la fila con un dato exactamente igual (carnet 23, una
// cédula…) va primero, antes que 123, 230, 231…
const primeroLosExactos = (filas, buscar) => {
  const b = normalizar(String(buscar || '').trim());
  if (!b) return filas;
  const exacta = (f) => Object.values(f).some((v) => v != null && typeof v !== 'object' && normalizar(String(v).trim()) === b);
  return [...filas.filter(exacta), ...filas.filter((f) => !exacta(f))];
};
const textoDeFila = (fila) => normalizar(Object.values(fila).filter((v) => v != null && typeof v !== 'object').join(' '));

const valorCelda = (c, fila) => (c.render ? c.render(fila)
  : ES_TELEFONO.test(c.key) && fila[c.key] ? <Telefono numero={fila[c.key]} /> : (fila[c.key] ?? '—'));

// Correos en las tarjetas del celular: van debajo de la etiqueta, a todo lo
// ancho, y si aun así no caben se parten solo después de la «@» (nunca a mitad
// de palabra, como pasaba con «…@personal.lomaslindas»).
const ES_CORREO = /^(email|correo)/i;
const esCorreo = (c, fila) => !c.render && ES_CORREO.test(c.key) && typeof fila[c.key] === 'string' && fila[c.key].includes('@');
const correoPartible = (t) => { const i = t.indexOf('@'); return <>{t.slice(0, i + 1)}<wbr />{t.slice(i + 1)}</>; };

/**
 * Módulo genérico de gestión (listar / crear / editar / eliminar).
 *
 * Props:
 *  - titulo, descripcion
 *  - endpoint          ej. '/empleados'
 *  - columnas          [{ key, label, render?(fila) }]
 *  - campos            [{ name, label, type, opciones?, fuente?, labelKey?, requerido?, ancho? }]
 *                       sugerencias?: textos que se eligen tocándolos (campos de texto)
 *                      type: text | number | date | textarea | select
 *                      fuente: endpoint para cargar opciones (FK); labelKey: campo a mostrar
 *  - filtros           [{ name, label, opciones:[{valor,label}] }]  (opcional)
 *  - permiteCrear      bool (default true)
 *  - grupos            [{ valor, label, incluye(fila) }]  botones para separar la lista (opcional)
 *  - columnasExcel     [{ key, label, fmt?, ancho? }]  columnas del botón «Excel» (opcional;
 *                      si no se da, usa las columnas de la tabla). sinExcel oculta el botón.
 *  - excelExtra        async (filas) => [{ hoja, columnas, filas }]  pestañas adicionales del Excel
 * Siempre trae un cuadro «Buscar» que filtra la lista en pantalla (nombre,
 * correo, alias…), sin importar tildes ni mayúsculas.
 */
export default function CrudModule({
  titulo,
  descripcion,
  endpoint,
  columnas,
  campos = [],
  filtros = [],
  permiteCrear = true,
  accionesExtra = [], // [{ texto, onClick(fila), clase }]
  onCambio, // callback(filas) tras cada carga (crear/editar/eliminar)
  onCreado, // callback(respuesta) tras crear un registro nuevo
  onGuardado, // callback(respuesta) tras editar un registro existente
  modulo, // clave de permisos; por defecto se deduce del endpoint (/viajes-vertedero -> viajes_vertedero)
  sinEliminar = [], // roles que pueden crear/editar pero no eliminar (p. ej. ['seguridad'])
  encabezado = null, // contenido bajo el título (p. ej. un resumen del día)
  grupos = [], // [{ valor, label, incluye(fila) }]
  agruparPor = null, // (fila) => título del grupo: separa la lista en secciones (p. ej. por propietario)
  cabeceraNuevo = null, // ({ datos, completar }) => contenido arriba del formulario, solo al crear
  columnasExcel = null, // columnas del Excel; por defecto, las de la tabla
  sinExcel = false, // true: sin botón «Excel»
  excelExtra = null, // async (filasExportadas) => [{ hoja, columnas, filas }] pestañas adicionales
}) {
  // Sin permiso de escritura (p. ej. seguridad en Visitantes) no se muestran
  // Nuevo / Editar / Eliminar: el servidor igual lo rechazaría.
  const { puede, usuario } = useAuth();
  const claveModulo = modulo || String(endpoint).replace(/^\//, '').split(/[/?]/)[0].replace(/-/g, '_');
  const escribe = puede(claveModulo, 'escribir');
  const borra = escribe && !sinEliminar.includes(usuario?.rol);
  const hayAcciones = escribe || accionesExtra.length > 0;
  const POR_PAGINA = 10;
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);
  const [modal, setModal] = useState(null); // null | {} (nuevo) | fila (editar)
  const [fuentes, setFuentes] = useState({}); // opciones de FK cargadas
  const [filtroValores, setFiltroValores] = useState({});
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(1);
  const [total, setTotal] = useState(0);
  const [busqueda, setBusqueda] = useState('');
  // Lo que se envía al servidor (?buscar=), medio segundo después de dejar de escribir.
  const [buscarServidor, setBuscarServidor] = useState('');
  useEffect(() => { const t = setTimeout(() => setBuscarServidor(busqueda.trim()), 500); return () => clearTimeout(t); }, [busqueda]);
  const [grupo, setGrupo] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const params = new URLSearchParams(
        Object.entries(filtroValores).filter(([, v]) => v)
      );
      params.set('pagina', String(pagina));
      if (buscarServidor) params.set('buscar', buscarServidor);
      params.set('limite', String(POR_PAGINA));
      const r = await api.get(`${endpoint}?${params.toString()}`);
      const lista = Array.isArray(r) ? r : (r.datos || []);
      setFilas(lista);
      setPaginas(Array.isArray(r) ? 1 : (r.paginas || 1));
      setTotal(Array.isArray(r) ? lista.length : (r.total || 0));
      if (!Array.isArray(r) && pagina > (r.paginas || 1)) setPagina(r.paginas || 1);
      setError(null);
      if (onCambio) onCambio(lista);
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }, [endpoint, filtroValores, pagina, buscarServidor]);

  useEffect(() => { cargar(); }, [cargar]);

  // Al cambiar un filtro, vuelve a la primera página.
  useEffect(() => { setPagina(1); }, [filtroValores, buscarServidor]);

  // Carga las opciones de los campos tipo FK (fuente). Solo hacen falta para
  // el formulario: quien solo consulta no las pide (evita 403, p. ej. la
  // Directiva en Activos no puede ver Empleados).
  useEffect(() => {
    if (!escribe) return;
    campos
      .filter((c) => c.fuente)
      .forEach((c) => {
        api.get(c.fuente).then((datos) => {
          setFuentes((prev) => ({ ...prev, [c.name]: datos }));
        }).catch(() => {});
      });
  }, [endpoint, escribe]); // eslint-disable-line

  // Lista en pantalla según el grupo elegido y lo escrito en «Buscar».
  const grupoSel = grupos.find((g) => g.valor === grupo);
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean);
  const visibles = useMemo(() => {
    const encontradas = filas.filter((f) => (!grupoSel || grupoSel.incluye(f))
      && (palabras.length === 0 || palabras.every((w) => textoDeFila(f).includes(w))));
    return primeroLosExactos(encontradas, busqueda);
  }, [filas, grupo, busqueda]); // eslint-disable-line
  const cuantos = (g) => filas.filter((f) => g.incluye(f)).length;
  // Encabezado de sección cuando cambia el grupo (p. ej. el propietario).
  const tituloGrupo = (i) => {
    if (!agruparPor) return null;
    const actual = agruparPor(visibles[i]);
    if (i > 0 && agruparPor(visibles[i - 1]) === actual) return null;
    let n = 0;
    for (let j = i; j < visibles.length && agruparPor(visibles[j]) === actual; j++) n++;
    return `${actual} (${n})`;
  };

  // Excel con TODOS los registros del filtro y la búsqueda (no solo la página
  // que se ve): pide las páginas de 100 en 100 hasta tenerlas todas.
  const [exportando, setExportando] = useState(false);
  const [errorExcel, setErrorExcel] = useState('');
  async function descargarExcel() {
    setExportando(true);
    setErrorExcel('');
    try {
      const base = new URLSearchParams(Object.entries(filtroValores).filter(([, v]) => v));
      if (buscarServidor) base.set('buscar', buscarServidor);
      base.set('limite', '100');
      let todas = [];
      for (let p = 1; p <= 200; p++) {
        base.set('pagina', String(p));
        const r = await api.get(`${endpoint}?${base.toString()}`);
        if (Array.isArray(r)) { todas = r; break; }
        todas = todas.concat(r.datos || []);
        if (p >= (r.paginas || 1)) break;
      }
      const elegidas = primeroLosExactos(todas.filter((f) => (!grupoSel || grupoSel.incluye(f))
        && (palabras.length === 0 || palabras.every((w) => textoDeFila(f).includes(w)))), busqueda);
      // Sin columnas propias: las de la tabla, con su texto si es texto simple.
      const columnas_ = columnasExcel || columnas.filter((c) => c.label).map((c) => ({
        key: c.key,
        label: c.label,
        fmt: (v, f) => {
          const r = c.render ? c.render(f) : v;
          return typeof r === 'string' || typeof r === 'number' ? r : (v ?? '');
        },
      }));
      const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
      const nombre = `${normalizar(titulo || 'lista').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}${busqueda || grupo || Object.values(filtroValores).some(Boolean) ? '-filtrado' : ''}-${hoy}`;
      const hojasExtra = excelExtra ? await excelExtra(elegidas) : [];
      await exportarExcel({ nombre, hoja: String(titulo || 'Lista'), columnas: columnas_, filas: elegidas, hojasExtra });
    } catch (e) {
      setErrorExcel(`No se pudo crear el Excel (${e.message}). Revisa tu conexión a internet y vuelve a tocar «Excel».`);
    } finally {
      setExportando(false);
    }
  }

  async function guardar(datos) {
    let resp;
    if (modal.id) resp = await api.put(`${endpoint}/${modal.id}`, datos);
    else resp = await api.post(endpoint, datos);
    const creado = !modal.id;
    setModal(null);
    cargar();
    if (creado && onCreado) onCreado(resp);
    if (!creado && onGuardado) onGuardado(resp);
  }

  async function eliminar(fila) {
    if (!confirm('¿Eliminar este registro? Esta acción no se puede deshacer.')) return;
    // Si el servidor no lo permite (p. ej., la persona sigue dentro), se dice por qué.
    try { await api.del(`${endpoint}/${fila.id}`); }
    catch (e) { alert(e.message); }
    cargar();
  }

  return (
    <div>
      <div className="barra">
        <div>
          <h2>{titulo}</h2>
          {descripcion && <p className="descripcion">{descripcion}</p>}
        </div>
        {permiteCrear && escribe && <button onClick={() => setModal({})}>+ Nuevo</button>}
      </div>
      {encabezado}

      {filtros.length > 0 && (
        <div className="barra">
          <div className="filtros">
            {filtros.map((f) => (
              <select
                key={f.name}
                value={filtroValores[f.name] || ''}
                onChange={(e) => setFiltroValores((p) => ({ ...p, [f.name]: e.target.value }))}
              >
                <option value="">{f.label}: todos</option>
                {f.opciones.map((o) => (
                  <option key={o.valor} value={o.valor}>{o.label}</option>
                ))}
              </select>
            ))}
          </div>
        </div>
      )}

      {(filas.length > 0 || busqueda) && (
        <div className="crud-buscar">
          {grupos.length > 0 && (
            <div className="crud-grupos">
              <button type="button" className={grupo === '' ? 'sel' : ''} onClick={() => setGrupo('')}>Todos <b>{filas.length}</b></button>
              {grupos.map((g) => (
                <button type="button" key={g.valor} className={grupo === g.valor ? 'sel' : ''} onClick={() => setGrupo(g.valor)}>{g.label} <b>{cuantos(g)}</b></button>
              ))}
            </div>
          )}
          <div className="crud-buscar-fila">
            <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="🔍 Buscar por nombre, correo…" aria-label="Buscar" />
            {busqueda && <button type="button" className="secundario chico" onClick={() => setBusqueda('')}>Borrar</button>}
            {!sinExcel && (
              <button type="button" className="secundario chico" onClick={descargarExcel} disabled={exportando || cargando || visibles.length === 0} title="Descarga en Excel todo lo que muestra este filtro o búsqueda">
                {exportando ? 'Preparando…' : '📥 Excel'}
              </button>
            )}
          </div>
          {errorExcel && <p className="error">{errorExcel}</p>}
          {!cargando && (busqueda || grupo) && filas.length > 0 && <p className="crud-cuenta">{visibles.length === 0 ? 'No se encontró nada con eso.' : `${paginas > 1 ? total : visibles.length} ${(paginas > 1 ? total : visibles.length) === 1 ? 'encontrado' : 'encontrados'}`}</p>}
        </div>
      )}

      {error && <p className="error">{error}</p>}

      {cargando ? (
        <div className="cargando">Cargando...</div>
      ) : filas.length === 0 ? (
        <div className="vacio">{busqueda ? `No se encontró nada con «${busqueda}».` : 'No hay registros.'}</div>
      ) : (
        <>
          {/* Computadora: tabla. */}
          <div className="tabla-wrap crud-tabla">
            <table>
              <thead>
                <tr>
                  {columnas.map((c) => <th key={c.key}>{c.label}</th>)}
                  {hayAcciones && <th style={{ width: 120 }}>Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {visibles.map((fila, i) => (
                  <Fragment key={fila.id}>
                  {tituloGrupo(i) && (
                    <tr className="crud-grupo-fila"><td colSpan={columnas.length + (hayAcciones ? 1 : 0)}>{tituloGrupo(i)}</td></tr>
                  )}
                  <tr>
                    {columnas.map((c) => (
                      <td key={c.key}>{valorCelda(c, fila)}</td>
                    ))}
                    {hayAcciones && (
                    <td>
                      <div className="acciones">
                        {accionesExtra.map((a) => (
                          <button key={a.texto} className={a.clase || 'secundario'} onClick={() => a.onClick(fila)}>{a.texto}</button>
                        ))}
                        {escribe && <button className="secundario" onClick={() => setModal(fila)}>Editar</button>}
                        {borra && <button className="peligro" onClick={() => eliminar(fila)}>Eliminar</button>}
                      </div>
                    </td>
                    )}
                  </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Celular: una tarjeta por registro (primer dato como título). */}
          <div className="inc-lista crud-tarjetas">
            {visibles.map((fila, i) => {
              const valor = (c) => valorCelda(c, fila);
              const [principal, ...resto] = columnas;
              return (
                <Fragment key={fila.id}>
                {tituloGrupo(i) && <div className="crud-grupo-tit">{tituloGrupo(i)}</div>}
                <article className="card inc-card">
                  {principal && <div className="inc-tipo">{valor(principal)}</div>}
                  <div className="crud-campos">
                    {resto.map((c) => (esCorreo(c, fila) ? (
                      <div key={c.key} className="crud-campo crud-campo-correo">
                        <span className="crud-etq">{c.label}</span>
                        <span className="crud-val">{correoPartible(fila[c.key])}</span>
                      </div>
                    ) : (
                      <div key={c.key} className="crud-campo">
                        <span className="crud-etq">{c.label}</span>
                        <span className="crud-val">{valor(c)}</span>
                      </div>
                    )))}
                  </div>
                  {hayAcciones && <div className="tarj-botones">
                    {accionesExtra.map((a) => (
                      <button key={a.texto} className={`${a.clase || 'secundario'} chico`} onClick={() => a.onClick(fila)}>{a.texto}</button>
                    ))}
                    {escribe && <button className="secundario chico" onClick={() => setModal(fila)}>Editar</button>}
                    {borra && <button className="peligro chico" onClick={() => eliminar(fila)}>Eliminar</button>}
                  </div>}
                </article>
                </Fragment>
              );
            })}
          </div>
        </>
      )}

      {!cargando && <Paginacion pagina={pagina} paginas={paginas} total={total} etiqueta="registro" onCambio={setPagina} />}

      {modal && (
        <FormModal
          titulo={modal.id ? `Editar ${titulo}` : `Nuevo registro`}
          campos={campos}
          valores={modal}
          fuentes={fuentes}
          cabeceraNuevo={cabeceraNuevo}
          onGuardar={guardar}
          onCerrar={() => setModal(null)}
        />
      )}
    </div>
  );
}

function FormModal({ titulo, campos, valores, fuentes, cabeceraNuevo, onGuardar, onCerrar }) {
  const [datos, setDatos] = useState(() => {
    const init = {};
    for (const c of campos) init[c.name] = valores[c.name] ?? c.defecto ?? '';
    return init;
  });
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  function set(name, valor) {
    setDatos((d) => ({ ...d, [name]: valor }));
  }

  // Lee un archivo seleccionado y lo guarda como data URL (base64) en el campo indicado.
  function leerArchivo(campo, file, esImagen = false) {
    if (!file) return;
    // Las fotos se achican en el teléfono antes de enviarse (más rápido y liviano).
    if (esImagen) {
      archivoAImagenBase64(file, 900).then((d) => set(campo, d)).catch(() => {});
      return;
    }
    const lector = new FileReader();
    lector.onload = () => set(campo, lector.result);
    lector.readAsDataURL(file);
  }

  async function enviar(e) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      // Convierte vacíos de FK/numéricos a null para no romper la base.
      const payload = { ...datos };
      for (const c of campos) {
        if ((c.type === 'number' || c.fuente) && payload[c.name] === '') payload[c.name] = null;
        // Ubicación GPS: obligatoria si así se pide; al editar no se envía.
        if (c.type === 'gps') {
          if (c.soloCrear && valores.id) { delete payload[c.name]; continue; }
          if (!payload[c.name]) {
            if (c.requerido) throw new Error('Falta su ubicación: toque «📍 Adjuntar mi ubicación».');
            delete payload[c.name];
          }
        }
      }
      await onGuardar(payload);
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h3>{titulo}</h3>
        {/* Al crear: p. ej. buscar a la persona para llenar el formulario. */}
        {cabeceraNuevo && !valores.id && cabeceraNuevo({ datos, completar: (obj) => setDatos((d) => ({ ...d, ...obj })) })}
        {campos.filter((c) => !(c.soloCrear && valores.id)).map((c) => (
          <div className="campo" key={c.name}>
            <label>{c.label}{c.requerido && ' *'}</label>
            {c.type === 'gps' ? (
              // Ubicación del celular (se pide sola al abrir). c.revisar(v) puede
              // devolver { ok, texto } para avisar antes de guardar.
              <div>
                <UbicacionGPS valor={datos[c.name] || null} onChange={(v) => set(c.name, v)} automatico />
                {datos[c.name] && c.revisar && (() => { const r = c.revisar(datos[c.name]); return r ? <p className={r.ok ? 'gps-dentro' : 'gps-fuera'}>{r.texto}</p> : null; })()}
                {c.ayuda && <p className="descripcion" style={{ margin: '4px 0 0', fontSize: 13 }}>{c.ayuda}</p>}
              </div>
            ) : c.type === 'textarea' ? (
              <TextoDictado
                rows={3}
                value={datos[c.name] ?? ''}
                required={c.requerido}
                onChange={(v) => set(c.name, v)}
              />
            ) : c.type === 'file' ? (
              <div>
                <ElegirArchivo
                  accept={c.accept || undefined}
                  texto={c.imagen ? '📷 Tomar o elegir foto' : '📎 Elegir archivo'}
                  onChange={(e) => leerArchivo(c.base64Campo || `${c.name}_base64`, e.target.files?.[0], c.imagen)}
                />
                {c.imagen && (datos[c.base64Campo || `${c.name}_base64`] || valores[c.name]) && (
                  <img src={datos[c.base64Campo || `${c.name}_base64`] || valores[c.name]} alt="Vista previa"
                    style={{ marginTop: 8, width: 110, height: 110, objectFit: 'cover', borderRadius: 12, border: '1px solid var(--borde)' }} />
                )}
                {!c.imagen && valores[c.name] && !datos[c.base64Campo || `${c.name}_base64`] && (
                  <div style={{ fontSize: 14, marginTop: 4 }}>
                    Actual: <a href={valores[c.name]} target="_blank" rel="noreferrer">ver archivo</a>
                  </div>
                )}
              </div>
            ) : c.type === 'select' && c.fuente === '/propietarios' ? (
              // Cientos de propietarios: buscador en vez de lista desplegable.
              <ElegirPropietario propietarios={fuentes[c.name] || []} valor={datos[c.name] ?? ''} requerido={c.requerido}
                onElegir={(v) => set(c.name, v)} />
            ) : c.type === 'select' ? (
              <select
                value={datos[c.name] ?? ''}
                required={c.requerido}
                onChange={(e) => set(c.name, e.target.value)}
              >
                <option value="">Seleccionar...</option>
                {(c.fuente ? (fuentes[c.name] || []) : c.opciones || []).map((o) => {
                  const valor = c.fuente ? o.id : o.valor;
                  // labelKey puede ser el nombre de un campo o una función (p. ej. nombreConAlias).
                  const label = c.fuente ? ((typeof c.labelKey === 'function' ? c.labelKey(o) : o[c.labelKey]) || o.nombre) : o.label;
                  return <option key={valor} value={valor}>{label}</option>;
                })}
              </select>
            ) : (
              <>
                <input
                  type={c.type || 'text'}
                  value={datos[c.name] ?? ''}
                  required={c.requerido}
                  step={c.type === 'number' ? 'any' : undefined}
                  onChange={(e) => set(c.name, e.target.value)}
                />
                {/* Sugerencias tocables (p. ej. puntos de control ya usados): evitan escribir. */}
                {c.sugerencias?.length > 0 && (
                  <div className="sug-chips">
                    {c.sugerencias.map((t) => (
                      <button type="button" key={t} className={`sug-chip ${datos[c.name] === t ? 'sel' : ''}`} onClick={() => set(c.name, t)}>{t}</button>
                    ))}
                  </div>
                )}
              </>
            )}
            {/* Ayuda bajo el campo (el GPS ya la muestra dentro de su bloque). */}
            {c.ayuda && c.type !== 'gps' && <p className="descripcion" style={{ margin: '4px 0 0', fontSize: 13 }}>{c.ayuda}</p>}
          </div>
        ))}
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}
