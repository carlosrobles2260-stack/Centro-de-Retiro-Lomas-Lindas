import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';
import { fechaHora } from '../lib/format.jsx';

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
  const [error, setError] = useState(null);

  const cargar = useCallback(() => {
    api.get('/acceso/dentro').then((d) => { setDatos(d); setError(null); }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 30000); // se refresca solo cada 30 s
    return () => clearInterval(t);
  }, [cargar]);

  if (error) return <p className="error">{error}</p>;
  if (!datos) return null;

  return (
    <section className="card dentro-card">
      <div className="dentro-cab">
        <h3>👥 Personas dentro ahora: <span className="dentro-total">{datos.total}</span>
          {datos.vehiculos > 0 && <span className="dentro-carros"> · 🚗 {plural(datos.vehiculos, 'vehículo', 'vehículos')}</span>}</h3>
        <button type="button" className="secundario chico" onClick={cargar}>Actualizar</button>
      </div>
      {datos.grupos.length === 0 ? (
        <p className="dentro-vacio">No hay visitantes ni empleados dentro en este momento.</p>
      ) : (
        <div className="dentro-lista">
          {datos.grupos.map((g) => {
            const viejo = g.personas.some((p) => ms(p.desde) > 0 && Date.now() - ms(p.desde) > UN_DIA);
            return (
              <details key={g.propietario_id ?? 'sin'} className="dentro-grupo">
                <summary>
                  <span className="dentro-prop">
                    <strong>{g.propietario_nombre || 'Sin propietario (servicio / áreas comunes)'}</strong>
                    {g.propiedad && <span className="dentro-suave"> · {g.propiedad}</span>}
                    <span className="dentro-desglose">{desglose(g)}{g.vehiculos > 0 && ` · 🚗 ${plural(g.vehiculos, 'vehículo', 'vehículos')}`}{viejo && <span className="dentro-viejo"> · ⚠ alguien lleva más de un día dentro</span>}</span>
                  </span>
                  <span className="dentro-num" title="Personas dentro">{g.total}</span>
                </summary>
                <ul>
                  {g.personas.map((p, i) => (
                    <li key={i}>
                      {ICONO[p.tipo] || '•'} <strong>{p.nombre}</strong>
                      {p.extra > 0 && <span className="badge azul" style={{ marginLeft: 6 }}>+{p.extra}</span>}
                      {p.puesto && <span className="dentro-suave"> · {p.puesto}</span>}
                      {p.placa && <span className="dentro-placa">🚗 {p.placa}</span>}
                      {p.cedula && <span className="dentro-cedula" title="Cédula verificada en la garita">🪪 ✓</span>}
                      <span className="dentro-suave"> · entró {p.desde ? fechaHora(p.desde) : '—'}</span>
                      {ms(p.desde) > 0 && Date.now() - ms(p.desde) > UN_DIA && <span className="dentro-viejo"> ⚠ más de un día</span>}
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      )}
      <p className="dentro-nota">Suma las entradas por el Portón (QR) y por Registro de visitas. Si alguien salió sin escanear, seguirá apareciendo aquí hasta que se registre su salida.</p>
    </section>
  );
}
