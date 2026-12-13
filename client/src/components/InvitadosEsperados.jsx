import { useEffect, useRef, useState, useCallback } from 'react';
import { coincide, palabrasBusqueda } from '../lib/buscarTexto.js';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import YaDentro from './YaDentro.jsx';
import { avisarCambioVisitas, useRecargaVisitas } from '../lib/visitasAviso.js';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const personasDe = (p) => 1 + (Number(p.acompanantes) || 0);

// Agrupa por propietario (el servidor ya los manda ordenados por anfitrión).
function agrupar(personas) {
  const grupos = new Map();
  for (const p of personas) {
    // Grupo de la oficina (iglesia, escuela…): aparte, con el nombre de la institución.
    const k = p.propietario_id != null ? String(p.propietario_id) : p.institucion ? `inst:${p.institucion}` : 'sin';
    if (!grupos.has(k)) grupos.set(k, { clave: k, nombre: p.propietario_nombre, institucion: p.institucion || null, propiedad: p.propiedad, total: 0, conNombre: [], sinNombre: [] });
    const g = grupos.get(k);
    g.total += personasDe(p);
    (p.nombre ? g.conNombre : g.sinNombre).push(p);
  }
  return [...grupos.values()];
}

// «3 invitados + 2 acompañantes · 2 aún sin datos»
function desglose(g) {
  const todos = [...g.conNombre, ...g.sinNombre];
  const acomp = todos.reduce((n, p) => n + (Number(p.acompanantes) || 0), 0);
  const sinDatos = todos.filter((p) => !p.datos_completos).length;
  const partes = [plural(todos.length, 'invitado', 'invitados') + (acomp ? ` + ${plural(acomp, 'acompañante', 'acompañantes')}` : '')];
  if (sinDatos) partes.push(`⏳ ${sinDatos} aún sin datos`);
  return partes.join(' · ');
}

// Invitados que los propietarios esperan HOY y todavía no han entrado,
// agrupados por propietario. Con `enfocar`, la lista se desplaza a la vista
// al cargar (viene del panel).
export default function InvitadosEsperados({ enfocar = false }) {
  const [datos, setDatos] = useState(null);
  const [buscar, setBuscar] = useState('');
  const [error, setError] = useState(null);
  const caja = useRef(null);
  const yaEnfoco = useRef(false);
  // «Ya está dentro»: la garita y la oficina anotan una entrada que no quedó
  // registrada (entró en el carro de otro invitado, o sin sistema).
  const { usuario, puede } = useAuth();
  const anota = puede('visitas', 'escribir') && ['admin', 'administracion', 'supervisor', 'jefe_garita', 'seguridad'].includes(usuario?.rol);
  const [yaDentro, setYaDentro] = useState(null);

  const cargar = useCallback(() => {
    api.get('/acceso/esperados').then((d) => { setDatos(d); setError(null); }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => { cargar(); }, [cargar]);
  // Se refresca solo cada 30 s, al volver a la pantalla y cuando otra parte
  // de la página registra una entrada o salida.
  useRecargaVisitas(cargar);

  useEffect(() => {
    if (enfocar && datos && caja.current && !yaEnfoco.current) {
      yaEnfoco.current = true;
      caja.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [enfocar, datos]);

  if (error) return <p className="error">{error}</p>;
  if (!datos) return null;

  const palabras = palabrasBusqueda(buscar);
  const encontrados = datos.personas.filter((p) => coincide(palabras, p.nombre, p.propietario_nombre, p.propiedad, p.placa, p.cedula, p.grupo));
  const grupos = agrupar(encontrados);
  const totalGrupos = palabras.length ? agrupar(datos.personas).length : grupos.length;
  const faltan = datos.personas.filter((p) => !p.datos_completos).length;

  return (
    <section ref={caja} id="esperados" className="card dentro-card">
      <div className="dentro-cab">
        <h3>🎟️ Aún no llegan hoy: <span className="dentro-total">{datos.total}</span></h3>
        <button type="button" className="secundario chico" onClick={cargar}>Actualizar</button>
      </div>
      {datos.personas.length > 0 && (
        <input type="search" className="lista-buscar" value={buscar} autoComplete="off"
          placeholder="🔍 Nombre, propietario o placa" onChange={(e) => setBuscar(e.target.value)} />
      )}
      {grupos.length === 0 ? (
        <p className="dentro-vacio">{palabras.length
          ? 'Nadie de la lista de hoy coincide con esa búsqueda. Revisa cómo lo escribiste. Si no está invitado para hoy, llama al propietario.'
          : 'No hay invitados pendientes de llegar hoy. Cuando un propietario invite a alguien para hoy, aparecerá aquí.'}</p>
      ) : (
        <>
          <p className="dentro-nota" style={{ marginTop: 6 }}>{palabras.length
            ? `${plural(grupos.length, 'propietario', 'propietarios')} con resultados (de ${totalGrupos}).`
            : `${plural(grupos.length, 'propietario espera', 'propietarios esperan')} visitas. Toca uno para ver sus invitados.`}</p>
          <div className="dentro-lista">
            {grupos.map((g) => (
              <details key={g.clave} className="dentro-grupo" open={grupos.length === 1 || palabras.length > 0}>
                <summary>
                  <span className="dentro-prop">
                    <strong>{g.institucion ? `🏛️ ${g.institucion}` : g.nombre || 'Sin propietario'}</strong>
                    {g.propiedad && <span className="dentro-suave"> · {g.propiedad}</span>}
                    <span className="dentro-desglose">{desglose(g)}</span>
                  </span>
                  <span className="dentro-num" title="Personas que aún no llegan">{g.total}</span>
                </summary>
                <ul>
                  {g.conNombre.map((p) => (
                    <li key={`${p.via}-${p.id}`} className="esperados-item">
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
                      {anota && p.via === 'invitacion' && (
                        <button type="button" className="secundario yd-boton" onClick={() => setYaDentro(p)}>🚪 Marcar que ya entró</button>
                      )}
                    </li>
                  ))}
                  {g.sinNombre.length > 0 && (
                    <li className="esperados-item">
                      <div>⏳ <strong>{plural(g.sinNombre.length, 'invitación', 'invitaciones')} sin abrir</strong>
                        <span className="dentro-suave"> · {plural(g.sinNombre.reduce((n, p) => n + personasDe(p), 0), 'persona', 'personas')}</span></div>
                      <div className="dentro-suave esperados-sub">El invitado aún no ha escrito su nombre ni sus datos en el enlace.</div>
                    </li>
                  )}
                </ul>
              </details>
            ))}
          </div>
        </>
      )}
      <p className="dentro-nota">
        El total cuenta también a los acompañantes. Al escanear su QR en el Portón (o registrarlo en la garita), el invitado sale de esta lista.
        {faltan > 0 && ` ${plural(faltan, 'invitado no ha', 'invitados no han')} completado sus datos: al llegar, pídele que abra su enlace y los complete, o anótalos en Registro de visitas.`}
        {anota && ' ¿Alguien ya está dentro y sigue aquí (entró en el carro de otro invitado, o sin sistema)? Toca «🚪 Marcar que ya entró» junto a su nombre.'}
      </p>
      {yaDentro && <YaDentro persona={yaDentro} onCerrar={() => setYaDentro(null)} onListo={() => { setYaDentro(null); avisarCambioVisitas(); }} />}
    </section>
  );
}
