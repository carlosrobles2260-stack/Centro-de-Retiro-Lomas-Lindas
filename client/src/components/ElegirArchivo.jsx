// Botón para elegir fotos o archivos con texto en español. El botón del
// navegador sale en el idioma del equipo («Choose Files · No file chosen»):
// lo ocultamos y mostramos el nuestro. En el celular abre cámara o galería.
import { useState } from 'react';

export default function ElegirArchivo({ texto = '📷 Tomar o elegir fotos', accept = 'image/*', multiple = false, capture, onChange, inputKey }) {
  const [estado, setEstado] = useState('');
  function cambio(e) {
    const n = e.target.files?.length || 0;
    setEstado(n === 0 ? '' : n === 1 ? e.target.files[0].name : `${n} archivos elegidos`);
    onChange?.(e);
  }
  return (
    <label className="elegir-archivo">
      <input key={inputKey} type="file" accept={accept} multiple={multiple} capture={capture} onChange={cambio} />
      <span className="ea-boton">{texto}</span>
      <span className="ea-estado">{estado || (multiple ? 'Ninguna foto elegida' : 'Ningún archivo elegido')}</span>
    </label>
  );
}
