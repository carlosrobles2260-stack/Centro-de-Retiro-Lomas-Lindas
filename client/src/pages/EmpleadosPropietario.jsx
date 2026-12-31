import { useEffect, useState } from 'react';
import ElegirArchivo from '../components/ElegirArchivo.jsx';
import { api } from '../lib/api.js';
import { fechaHora, edad } from '../lib/format.jsx';
import { archivoAImagenBase64 } from '../lib/imagen.js';
import CrudModule from '../components/CrudModule.jsx';
import { EnlaceVisor } from '../components/Visor.jsx';
import { MAYORIA_EDAD, tieneDocumento } from '../lib/documento.js';

const PUESTOS = [
  { valor: 'domestica', label: 'Empleada doméstica' },
  { valor: 'encargado', label: 'Encargado' },
  { valor: 'jardinero', label: 'Jardinero' },
  { valor: 'cuidador', label: 'Cuidador' },
  { valor: 'motorista', label: 'Motorista' },
  { valor: 'otro', label: 'Otro' },
];
const etiquetaPuesto = (v) => PUESTOS.find((p) => p.valor === v)?.label || v || '—';

const FaltaDocumento = () => <span className="badge amarillo" title="Sin cédula ni pasaporte: complétalo con «Editar»">⚠ falta documento</span>;

const PARENTESCOS = ['Hijo', 'Hija', 'Cónyuge', 'Nieto', 'Nieta', 'Sobrino', 'Sobrina', 'Otro'];

// Edad en años cumplidos a partir de «AAAA-MM-DD» (vacío si no hay fecha).
const anios = (iso) => {
  const t = String(iso || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return '';
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
  let n = Number(hoy.slice(0, 4)) - Number(t.slice(0, 4));
  if (hoy.slice(5) < t.slice(5)) n -= 1;
  return n >= 0 ? n : '';
};

// Segunda hoja del Excel: el núcleo familiar de los trabajadores exportados.
async function excelNucleoFamiliar(trabajadores) {
  const porId = new Map(trabajadores.map((t) => [t.id, t]));
  const deps = (await api.get('/empleados-propietario/nucleo-familiar')).filter((d) => porId.has(d.empleado_id));
  const filas = deps.map((d) => {
    const t = porId.get(d.empleado_id);
    return { ...d, trabajador: t.nombre, trabajador_carnet: t.carnet, propietario: t.propietario_nombre, propietario_carnet: t.propietario_carnet };
  });
  filas.sort((a, b) => String(a.trabajador).localeCompare(String(b.trabajador), 'es') || String(a.nombre).localeCompare(String(b.nombre), 'es'));
  return [{
    hoja: 'Núcleo familiar',
    filas,
    columnas: [
      { key: 'trabajador', label: 'Trabajador', ancho: 30 },
      { key: 'trabajador_carnet', label: 'Carné del trabajador', ancho: 10 },
      { key: 'nombre', label: 'Familiar', ancho: 30 },
      { key: 'parentesco', label: 'Parentesco', ancho: 12 },
      { key: 'fecha_nacimiento', label: 'Fecha de nacimiento', ancho: 13, fmt: (v) => (v ? String(v).slice(0, 10) : '') },
      { key: 'edad', label: 'Edad', ancho: 7, fmt: (_, f) => anios(f.fecha_nacimiento) },
      { key: 'documento', label: 'Documento', ancho: 15 },
      { key: 'propietario', label: 'Propietario', ancho: 30 },
      { key: 'propietario_carnet', label: 'Carnet del propietario', ancho: 10 },
    ],
  }];
}

export default function EmpleadosPropietario() {
  const [conDependientes, setConDependientes] = useState(null); // empleado cuya lista se edita
  return (
    <div>
    <CrudModule
      accionesExtra={[{ texto: 'Dependientes', onClick: (f) => setConDependientes(f) }]}
      titulo="Empleados de propietarios"
      descripcion="Trabajadores particulares de cada propietario (empleada doméstica, encargado, jardinero, cuidador, motorista). Cada uno recibe una credencial de acceso. La cédula o el pasaporte es obligatorio para el trabajador y para sus dependientes de 18 años o más: si sale «⚠ falta documento», pídeselo al propietario y complétalo con «Editar»."
      endpoint="/empleados-propietario"
      columnasExcel={[
        { key: 'nombre', label: 'Nombre', ancho: 30 },
        { key: 'carnet', label: 'Carné', ancho: 10 },
        { key: 'puesto', label: 'Puesto', ancho: 18, fmt: (v) => (v ? etiquetaPuesto(v) : '') },
        { key: 'documento', label: 'Documento', ancho: 15 },
        { key: 'telefono', label: 'Teléfono', ancho: 15 },
        { key: 'propietario_nombre', label: 'Propietario', ancho: 30 },
        { key: 'propietario_carnet', label: 'Carnet del propietario', ancho: 10 },
        { key: 'propiedad', label: 'Propiedad', ancho: 16 },
        { key: 'dependientes_activos', label: 'Núcleo familiar (personas)', ancho: 12, fmt: (v) => Number(v) || 0 },
        { key: 'codigo', label: 'Credencial', ancho: 11, fmt: (v) => (v ? 'Tiene' : 'Sin credencial') },
        { key: 'activo', label: 'Estado', ancho: 10, fmt: (v) => (Number(v ?? 1) ? 'Activo' : 'Inactivo') },
      ]}
      excelExtra={excelNucleoFamiliar}
      columnas={[
        { key: 'nombre', label: 'Nombre', render: (f) => (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            {f.foto
              ? <img src={f.foto} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: '50%', flex: 'none' }} />
              : <span style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--verde-muy-claro)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>👷</span>}
            <span>{f.nombre}{!tieneDocumento(f.documento) && <> <FaltaDocumento /></>}</span>
          </span>
        ) },
        { key: 'carnet', label: 'Carné' },
        { key: 'puesto', label: 'Puesto', render: (f) => etiquetaPuesto(f.puesto) },
        { key: 'propietario_nombre', label: 'Propietario' },
        { key: 'telefono', label: 'Teléfono' },
        {
          key: 'codigo', label: 'Credencial',
          render: (f) => f.codigo
            ? <EnlaceVisor href={`/credencial/${f.codigo}`} titulo={`Credencial de ${f.nombre}`}>Ver credencial</EnlaceVisor>
            : '—',
        },
      ]}
      campos={[
        { name: 'propietario_id', label: 'Propietario', type: 'select', fuente: '/propietarios', labelKey: 'nombre', requerido: true },
        { name: 'nombre', label: 'Nombre completo', requerido: true },
        { name: 'puesto', label: 'Puesto', type: 'select', opciones: PUESTOS },
        { name: 'carnet', label: 'Número de carné' },
        { name: 'documento', label: 'Cédula o pasaporte (obligatorio: sin documento no puede trabajar en el residencial)', requerido: true },
        { name: 'telefono', label: 'Teléfono' },
        { name: 'foto', label: 'Foto del empleado (se ve en el portón al escanear su QR)', type: 'file', accept: 'image/*', imagen: true },
      ]}
    />
    <BitacoraAccesos />
    {conDependientes && <ModalDependientes empleado={conDependientes} onCerrar={() => setConDependientes(null)} />}
    </div>
  );
}

// Dependientes del empleado (hijos u otros) que pueden entrar con él al proyecto.
function ModalDependientes({ empleado, onCerrar }) {
  const [lista, setLista] = useState(null);
  const [nuevo, setNuevo] = useState({ nombre: '', parentesco: 'Hijo', fecha_nacimiento: '', documento: '' });
  const [foto, setFoto] = useState(null);
  const [claveArchivo, setClaveArchivo] = useState(0); // para vaciar el campo de foto tras agregar
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const adulto = edad(nuevo.fecha_nacimiento) != null && edad(nuevo.fecha_nacimiento) >= MAYORIA_EDAD;
  const cargar = () => api.get(`/empleados-propietario/${empleado.id}/dependientes`).then(setLista).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []); // eslint-disable-line

  async function agregar(e) {
    e.preventDefault();
    setGuardando(true); setError(null);
    try {
      await api.post(`/empleados-propietario/${empleado.id}/dependientes`, { ...nuevo, foto_base64: foto || undefined });
      setNuevo({ nombre: '', parentesco: 'Hijo', fecha_nacimiento: '', documento: '' }); setFoto(null); setClaveArchivo((k) => k + 1);
      cargar();
    } catch (err) { setError(err.message); }
    finally { setGuardando(false); }
  }
  async function quitar(d) {
    if (!confirm(`¿Quitar a ${d.nombre} de los dependientes de ${empleado.nombre}?`)) return;
    try { await api.del(`/empleados-propietario/dependientes/${d.id}`); cargar(); } catch (err) { setError(err.message); }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={agregar}>
        <h3>Dependientes de {empleado.nombre}</h3>
        <p className="descripcion" style={{ marginTop: 0 }}>Hijos u otras personas que pueden entrar al proyecto acompañando a este empleado. El guardia los ve al escanear su credencial.</p>
        {lista === null ? <div className="cargando">Cargando...</div> : lista.length === 0 ? (
          <p className="descripcion">Todavía no tiene dependientes registrados.</p>
        ) : (
          <div style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
            {lista.map((d) => (
              <div key={d.id} className="card" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12 }}>
                {d.foto ? <img src={d.foto} alt="" style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: '50%', flex: 'none' }} />
                  : <span style={{ width: 52, height: 52, borderRadius: '50%', background: 'var(--verde-muy-claro)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>🧒</span>}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>{d.nombre}</strong>
                  <div style={{ fontSize: 14, color: 'var(--texto-suave)' }}>
                    {[d.parentesco, edad(d.fecha_nacimiento) != null ? `${edad(d.fecha_nacimiento)} años` : null, d.documento].filter(Boolean).join(' · ')}
                  </div>
                  {!tieneDocumento(d.documento) && (edad(d.fecha_nacimiento) == null || edad(d.fecha_nacimiento) >= MAYORIA_EDAD) && (
                    <div style={{ fontSize: 13, marginTop: 4 }}><FaltaDocumento /> {edad(d.fecha_nacimiento) == null ? 'Falta su fecha de nacimiento; si es mayor de edad, también su cédula o pasaporte.' : 'Es mayor de edad: necesita cédula o pasaporte para entrar.'}</div>
                  )}
                </div>
                <button type="button" className="secundario chico" style={{ color: 'var(--rojo)', borderColor: 'var(--rojo)' }} onClick={() => quitar(d)}>Quitar</button>
              </div>
            ))}
          </div>
        )}

        <h4 style={{ margin: '6px 0 10px', color: 'var(--verde)' }}>Agregar dependiente</h4>
        <div className="campo"><label>Nombre completo *</label>
          <input value={nuevo.nombre} required onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} /></div>
        <div className="fila">
          <div className="campo"><label>Parentesco</label>
            <select value={nuevo.parentesco} onChange={(e) => setNuevo({ ...nuevo, parentesco: e.target.value })}>
              {PARENTESCOS.map((p) => <option key={p} value={p}>{p}</option>)}
            </select></div>
          <div className="campo"><label>Fecha de nacimiento *</label>
            <input type="date" value={nuevo.fecha_nacimiento} required onChange={(e) => setNuevo({ ...nuevo, fecha_nacimiento: e.target.value })} /></div>
        </div>
        <div className="campo"><label>Cédula o pasaporte {adulto ? '* (tiene 18 años o más)' : '(obligatorio desde los 18 años)'}</label>
          <input value={nuevo.documento} required={adulto} onChange={(e) => setNuevo({ ...nuevo, documento: e.target.value })} /></div>
        <div className="campo"><label>Foto (para que el guardia lo reconozca)</label>
          <ElegirArchivo inputKey={claveArchivo} texto="📷 Tomar o elegir foto" onChange={(e) => e.target.files?.[0] && archivoAImagenBase64(e.target.files[0], 900).then(setFoto)} />
          {foto && <img src={foto} alt="Vista previa" style={{ marginTop: 8, width: 90, height: 90, objectFit: 'cover', borderRadius: 12 }} />}
        </div>
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cerrar</button>
          <button type="submit" disabled={guardando}>{guardando ? 'Agregando...' : 'Agregar'}</button>
        </div>
      </form>
    </div>
  );
}

// Bitácora de entradas y salidas de empleados registradas en el portón.
function BitacoraAccesos() {
  const [accesos, setAccesos] = useState([]);
  useEffect(() => { api.get('/empleados-propietario/accesos').then(setAccesos).catch(() => {}); }, []);
  if (accesos.length === 0) return null;
  return (
    <div style={{ marginTop: 28 }}>
      <h2>Accesos recientes</h2>
      <p className="descripcion">Entradas y salidas de empleados registradas al escanear su credencial en el portón.</p>
      <div className="tabla-wrap">
        <table className="tabla-resp">
          <thead>
            <tr><th>Fecha y hora</th><th>Empleado</th><th>Propietario</th><th>Movimiento</th><th>Acompañado de</th><th>Registró</th></tr>
          </thead>
          <tbody>
            {accesos.map((a) => (
              <tr key={a.id}>
                <td>{fechaHora(a.fecha_hora)}</td>
                <td>{a.empleado_nombre}</td>
                <td>{a.propietario_nombre || '—'}</td>
                <td><span className={`badge ${a.tipo === 'entrada' ? 'verde' : 'amarillo'}`}>{a.tipo}</span></td>
                <td>{a.acompanantes || '—'}</td>
                <td>{a.registrado_por_nombre || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
