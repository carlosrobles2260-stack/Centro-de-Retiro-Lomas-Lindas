// ERP: agenda de actividades de la asociación (la programan oficina, Presidencia y Directiva).
import Agenda from '../components/Agenda.jsx';
import { useAuth } from '../lib/auth.jsx';

export default function AgendaPagina() {
  const { usuario } = useAuth();
  const puedeEditar = ['admin', 'administracion', 'presidente', 'directiva'].includes(usuario?.rol);
  return (
    <div>
      <h2>Agenda de actividades</h2>
      <p className="descripcion">
        Misas, asambleas, caminatas y demás actividades de la asociación.
        {puedeEditar && ' Al programar una, los residentes y el equipo de seguridad reciben un aviso, y otro recordatorio un día antes y el mismo día. La Directiva y la Presidencia también reciben esos recordatorios.'}
      </p>
      <Agenda puedeEditar={puedeEditar} />
    </div>
  );
}
