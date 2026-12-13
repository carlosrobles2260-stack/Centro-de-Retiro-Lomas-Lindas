import { useEffect, useState, useCallback } from 'react';
import { coincide, palabrasBusqueda } from '../lib/buscarTexto.js';
import { api } from '../lib/api.js';
import { fechaHora } from '../lib/format.jsx';
import { usePedirHora } from './PedirHora.jsx';
import { avisarCambioVisitas, useRecargaVisitas } from '../lib/visitasAviso.js';

const UN_DIA = 24 * 60 * 60 * 1000;
const ICONO = { invitado: '🎟️', familiar: '👪', servicio: '🛠️', empleado: '🧹' };

// Milisegundos de una fecha del servidor (SQLite la da sin zona: es UTC).
function ms(f) {
  if (!f) return 0;
  const s = String(f).replace(' ', 'T');
  const t = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  return Number.isNaN(t) ? 0 : t;
}

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// «1 invitado + 5 acompañantes · 1 empleado»
function desglose(g) {
  const partes = [];
  if (g.invitados) partes.push(plural(g.invitados, 'invitado', 'invitados') + (g.acompanantes ? ` + ${plural(g.acompanantes, 'acompañante', 'acompañantes')}` : ''));
  else if (g.acompanantes) partes.push(plural(g.acompanantes, 'acompañante', 'acompañantes'));
  if (g.familiares) partes.push(plural(g.familiares, 'familiar', 'familiares'));
  if (g.servicio) partes.push(plural(g.servicio, 'de servicio', 'de servicio'));
  if (g.empleados) partes.push(plural(g.empleados, 'empleado', 'empleados') + (g.dependientes ? ` + ${plural(g.dependientes, 'dependiente', 'dependientes')}` : ''));
  return partes.join(' · ');
}

// Personas dentro del residencial ahora mismo, por propietario (Portón + garita).
export default function PersonasDentro() {
  const [datos, setDatos] = useState(null);
  const [buscar, setBuscar] = useState('');
  const [error, setError] = useState(null);

  const cargar = useCallback(() => {
    api.get('/acceso/dentro').then((d) => { setDatos(d); setError(null); }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => { cargar(); }, [cargar]);
  // Se refresca solo cada 30 s, al volver a la pantalla y cuando otra parte
  // de la página registra una entrada o salida.
  useRecargaVisitas(cargar);

  // Acompañantes que se quedaron cuando el invitado salió: «Ya salieron».
  const [marcando, setMarcando] = useState(null);
  const [pedirHora, ventanaHora] = usePedirHora();
  const [aviso, setAviso] = useState(null);
  async function yaSalieron(p) {
    if (!window.confirm(`¿Ya salieron ${p.cantidad === 1 ? 'el acompañante' : `los ${p.cantidad} acompañantes`} de ${p.nombre}?`)) return;
    await marcarSalida(p.visitante_id, p.cantidad);
  }
  // El invitado sigue dentro pero algunos de sus acompañantes ya se fueron.
  async function salieronAlgunos(p) {
    const r = window.prompt(`¿Cuántos de los ${p.extra} acompañantes de ${p.nombre} ya salieron? (${p.nombre} sigue dentro)`, String(p.extra));
    if (r == null) return;
    const n = Math.trunc(Number(r));
    if (!Number.isFinite(n) || n < 1 || n > p.extra) { setAviso(`Escribe un número del 1 al ${p.extra}.`); return; }
    await marcarSalida(p.visitante_id, n);
  }
  // Se fue sin escanear y sigue «dentro»: se registra su salida a mano.
  async function salidaManual(p) {
    const con = p.extra > 0 ? (p.extra === 1 ? ' y la de su acompañante' : ` y la de sus ${p.extra} acompañantes`) : '';
    // Se pregunta la hora REAL: si se marca después, no queda con la hora de ahora.
    const hora = await pedirHora({
      titulo: `Salida de ${p.nombre}`, que: 'salida', boton: 'Marcar salida',
      texto: `Se registrará su salida${con} sin abrir la barrera. Úsalo si se fue sin escanear.`,
    });
    if (hora === undefined) return;
    setMarcando(p.visitante_id); setAviso(null);
    try {
      await api.post(`/acceso/visitante/${p.visitante_id}/salida-manual`, { hora });
    } catch (e) { setAviso(e.message); } finally { setMarcando(null); avisarCambioVisitas(); }
  }
  async function marcarSalida(visitanteId, cantidad) {
    setMarcando(visitanteId); setAviso(null);
    try {
      await api.post(`/acceso/visitante/${visitanteId}/salida-acompanantes`, { cantidad });
    } catch (e) { setAviso(e.message); } finally { setMarcando(null); avisarCambioVisitas(); }
  }

  if (error) return <p className="error">{error}</p>;
  if (!datos) return null;

  // Búsqueda: si coincide el propietario se ve todo su grupo; si no, solo las
  // personas que coinciden.
  const palabras = palabrasBusqueda(buscar);
  const gruposVisibles = !palabras.length ? datos.grupos : datos.grupos.map((g) => {
    if (coincide(palabras, g.propietario_nombre, g.propiedad)) return g;
    const personas = g.personas.filter((p) => coincide(palabras, p.nombre, p.placa, p.puesto, g.propietario_nombre, g.propiedad));
    return personas.length ? { ...g, personas } : null;
  }).filter(Boolean);

  return (
    <section className="card dentro-card">
      <div className="dentro-cab">
        <h3>👥 Personas dentro ahora: <span className="dentro-total">{datos.total}</span>
          {datos.vehiculos > 0 && <span className="dentro-carros"> · 🚗 {plural(datos.vehiculos, 'vehículo', 'vehículos')}</span>}</h3>
        <button type="button" className="secundario chico" onClick={cargar}>Actualizar</button>
      </div>
      {datos.grupos.length > 0 && (
        <input type="search" className="lista-buscar" value={buscar} autoComplete="off"
          placeholder="🔍 Nombre, propietario o placa" onChange={(e) => setBuscar(e.target.value)} />
      )}
      {datos.grupos.length === 0 ? (
        <p className="dentro-vacio">No hay visitantes ni empleados dentro en este momento.</p>
      ) : gruposVisibles.length === 0 ? (
        <p className="dentro-vacio">Nadie de los que están dentro coincide con esa búsqueda. Revisa cómo lo escribiste; si entró hace poco, toca «Actualizar».</p>
      ) : (
        <div className="dentro-lista">
          {gruposVisibles.map((g) => {
            const viejo = g.personas.some((p) => ms(p.desde) > 0 && Date.now() - ms(p.desde) > UN_DIA);
            return (
              <details key={g.clave ?? g.propietario_id ?? 'sin'} className="dentro-grupo" open={palabras.length > 0}>
                <summary>
                  <span className="dentro-prop">
                    <strong>{g.institucion ? `🏛️ ${g.institucion}` : g.propietario_nombre || 'Sin propietario (servicio / áreas comunes)'}</strong>
                    {g.propiedad && <span className="dentro-suave"> · {g.propiedad}</span>}
                    <span className="dentro-desglose">{desglose(g)}{g.vehiculos > 0 && ` · 🚗 ${plural(g.vehiculos, 'vehículo', 'vehículos')}`}{viejo && <span className="dentro-viejo"> · ⚠ alguien lleva más de un día dentro</span>}</span>
                  </span>
                  <span className="dentro-num" title="Personas dentro">{g.total}</span>
                </summary>
                <ul>
                  {g.personas.map((p, i) => p.tipo === 'sueltos' ? (
                    <li key={i} className="dentro-sueltos">
                      👥 <strong>{p.cantidad === 1 ? '1 acompañante' : `${p.cantidad} acompañantes`} de {p.nombre}</strong>
                      <span className="dentro-viejo"> · {p.nombre} ya salió y {p.cantidad === 1 ? 'él sigue' : 'ellos siguen'} dentro</span>
                      <span className="dentro-suave"> · desde {p.desde ? fechaHora(p.desde) : '—'}</span>
                      <button type="button" className="secundario chico" style={{ marginLeft: 8 }} disabled={marcando === p.visitante_id} onClick={() => yaSalieron(p)}>
                        {marcando === p.visitante_id ? 'Guardando…' : 'Ya salieron'}
                      </button>
                    </li>
                  ) : (
                    <li key={i}>
                      {ICONO[p.tipo] || '•'} <strong>{p.nombre}</strong>
                      {p.extra > 0 && <span className="badge azul" style={{ marginLeft: 6 }}>+{p.extra}</span>}
                      {p.extra > 0 && p.via === 'porton' && p.visitante_id && (
                        <button type="button" className="secundario chico" style={{ marginLeft: 6 }} disabled={marcando === p.visitante_id} onClick={() => salieronAlgunos(p)}
                          title="Algunos acompañantes ya se fueron, pero el invitado sigue dentro">
                          {marcando === p.visitante_id ? 'Guardando…' : 'Salieron acompañantes'}
                        </button>
                      )}
                      {p.puesto && <span className="dentro-suave"> · {p.puesto}</span>}
                      {p.placa && <span className="dentro-placa">🚗 {p.placa}</span>}
                      {p.cedula && <span className="dentro-cedula" title="Cédula verificada en la garita">🪪 ✓</span>}
                      <span className="dentro-suave"> · entró {p.desde ? fechaHora(p.desde) : '—'}</span>
                      {ms(p.desde) > 0 && Date.now() - ms(p.desde) > UN_DIA && <span className="dentro-viejo"> ⚠ más de un día</span>}
                      {p.visitante_id && (
                        <button type="button" className="secundario chico" style={{ marginLeft: 6 }} disabled={marcando === p.visitante_id} onClick={() => salidaManual(p)}
                          title="Se fue sin escanear: registra su salida sin abrir la barrera">
                          {marcando === p.visitante_id ? 'Guardando…' : 'Marcar salida'}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      )}
      {aviso && <p className="error">{aviso}</p>}
      <p className="dentro-nota">Suma las entradas por el Portón (QR) y por Registro de visitas. Si alguien se fue sin escanear, toca «Marcar salida» junto a su nombre y pon la hora en que salió.</p>
      {ventanaHora}
    </section>
  );
}
