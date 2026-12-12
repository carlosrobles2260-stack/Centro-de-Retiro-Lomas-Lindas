import { useEffect, useRef, useState, useCallback } from 'react';
import { api } from '../lib/api.js';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Invitados que los propietarios esperan HOY y todavía no han entrado.
// Con `enfocar`, la lista se desplaza a la vista al cargar (viene del panel).
export default function InvitadosEsperados({ enfocar = false }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const caja = useRef(null);
  const yaEnfoco = useRef(false);

  const cargar = useCallback(() => {
    api.get('/acceso/esperados').then((d) => { setDatos(d); setError(null); }).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 30000); // se refresca solo cada 30 s
    return () => clearInterval(t);
  }, [cargar]);

  useEffect(() => {
    if (enfocar && datos && caja.current && !yaEnfoco.current) {
      yaEnfoco.current = true;
      caja.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [enfocar, datos]);

  if (error) return <p className="error">{error}</p>;
  if (!datos) return null;

  const faltan = datos.personas.filter((p) => !p.datos_completos).length;

  return (
    <section ref={caja} id="esperados" className="card dentro-card">
      <div className="dentro-cab">
        <h3>🎟️ Invitados esperados hoy: <span className="dentro-total">{datos.total}</span></h3>
        <button type="button" className="secundario chico" onClick={cargar}>Actualizar</button>
      </div>
      {datos.personas.length === 0 ? (
        <p className="dentro-vacio">No hay invitados pendientes de llegar hoy. Cuando un propietario invite a alguien para hoy, aparecerá aquí.</p>
      ) : (
        <ul className="esperados-lista">
          {datos.personas.map((p) => (
            <li key={`${p.via}-${p.id}`}>
              <div className="esperados-nombre">
                <strong>{p.nombre || 'Invitado (aún no escribe su nombre)'}</strong>
                {p.acompanantes > 0 && <span className="badge azul" style={{ marginLeft: 6 }}>+{p.acompanantes}</span>}
                {p.placa && <span className="dentro-placa">🚗 {p.placa}</span>}
                {p.a_pie && <span className="dentro-suave"> · 🚶 a pie</span>}
                {!p.datos_completos && <span className="esperados-falta"> · ⏳ falta su cédula o vehículo</span>}
              </div>
              <div className="dentro-suave">
                {p.via === 'garita' ? 'Registrada en la garita · ' : ''}
                Invita: {p.propietario_nombre || 'sin propietario'}{p.propiedad ? ` (${p.propiedad})` : ''}
                {p.grupo && ` · 👥 ${p.grupo}`}
                {p.cedula && ` · 🪪 ${p.cedula}`}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="dentro-nota">
        El total cuenta también a los acompañantes. Al escanear su QR en el Portón (o registrarlo en la garita), el invitado sale de esta lista.
        {faltan > 0 && ` ${plural(faltan, 'invitado no ha', 'invitados no han')} completado sus datos: al llegar, pídele que abra su enlace y los complete, o anótalos en Registro de visitas.`}
      </p>
    </section>
  );
}
