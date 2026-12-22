import RegistroComentarios from '../components/RegistroComentarios.jsx';

// Registro de comentarios de los propietarios (solo la Directiva).
export default function Comentarios() {
  return (
    <div>
      <div className="barra">
        <div><h2>🗣️ Registro de comentarios</h2></div>
      </div>
      <RegistroComentarios />
    </div>
  );
}
