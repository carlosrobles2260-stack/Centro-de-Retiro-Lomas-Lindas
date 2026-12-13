// Botón para elegir fotos o archivos con texto en español. El botón del
// navegador sale en el idioma del equipo («Choose Files · No file chosen»):
// lo ocultamos y mostramos el nuestro.
//
// Fotos: dos botones, «📷 Tomar foto» (abre la cámara directo) y «🖼️ Galería».
// Con un solo botón, Android abre su selector de fotos nuevo, que no ofrece la
// cámara (sobre todo cuando se pueden elegir varias).
import { useState } from 'react';

export default function ElegirArchivo({ texto = '📷 Tomar o elegir fotos', accept = 'image/*', multiple = false, capture, onChange, inputKey }) {
  const [estado, setEstado] = useState('');
  function cambio(e) {
    const n = e.target.files?.length || 0;
    setEstado(n === 0 ? '' : n === 1 ? (e.target.files[0].name || '1 foto elegida') : `${n} archivos elegidos`);
    onChange?.(e);
  }
  const vacio = multiple ? 'Ninguna foto elegida' : 'Ningún archivo elegido';
  const dosBotones = capture === undefined && String(accept).startsWith('image/') && !String(texto).startsWith('📎');
  if (dosBotones) {
    return (
      <div className="elegir-archivo">
        <label className="ea-opcion">
          <input key={inputKey} type="file" accept={accept} capture="environment" onChange={cambio} />
          <span className="ea-boton">📷 Tomar foto</span>
        </label>
        <label className="ea-opcion">
          <input key={inputKey} type="file" accept={accept} multiple={multiple} onChange={cambio} />
          <span className="ea-boton">🖼️ Galería</span>
        </label>
        <span className="ea-estado">{estado || vacio}</span>
      </div>
    );
  }
  return (
    <label className="elegir-archivo">
      <input key={inputKey} type="file" accept={accept} multiple={multiple} capture={capture} onChange={cambio} />
      <span className="ea-boton">{texto}</span>
      <span className="ea-estado">{estado || vacio}</span>
    </label>
  );
}
