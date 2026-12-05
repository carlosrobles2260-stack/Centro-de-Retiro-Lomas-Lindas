// Credencial de un invitado, familiar o empleado DENTRO del portal, con
// «← Volver» (ver Visor.jsx). Con `src`, cualquier página del sitio (guías).
import { Visor } from './Visor.jsx';

export default function VisorCredencial({ codigo, src, titulo = 'Credencial', alCerrar }) {
  return <Visor src={src || `/credencial/${encodeURIComponent(codigo)}`} titulo={titulo} alCerrar={alCerrar} />;
}
