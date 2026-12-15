import { useMemo, useRef, useState } from 'react';
import { coincide, palabrasBusqueda, normalizarTexto } from '../lib/buscarTexto.js';

// Buscador de propietarios para los formularios (Incidentes, Facturas, Visitas,
// Visitantes, Empleados de propietarios, Usuarios). Reemplaza la lista
// desplegable de cientos de nombres: se escribe parte del nombre, la casa, el
// carnet o la cédula y se toca en la lista.
// - `requerido`: el formulario no se envía sin elegir (con un aviso que dice qué hacer).
// - `vacio`: texto del botón para dejarlo sin propietario (solo si no es requerido).
const MAX_VISIBLES = 50;

export default function ElegirPropietario({ propietarios, valor, onElegir, requerido = false, vacio = 'Ninguno', id }) {
  const [buscar, setBuscar] = useState('');
  const [abierto, setAbierto] = useState(false);
  const cierre = useRef(null);
  const lista = propietarios || [];
  const elegido = valor ? lista.find((p) => String(p.id) === String(valor)) : null;

  const { items, total } = useMemo(() => {
    const palabras = palabrasBusqueda(buscar);
    const f = lista.filter((p) => coincide(palabras, p.nombre, p.propiedad, p.carnet && `carnet ${p.carnet}`, p.documento));
    // Al buscar «23», el carnet o la casa exacta salen primero.
    const q = normalizarTexto(buscar).trim();
    const exacto = (p) => (q && (normalizarTexto(p.carnet).trim() === q || normalizarTexto(p.propiedad).replace(/\D/g, '') === q) ? 0 : 1);
    f.sort((a, b) => exacto(a) - exacto(b) || normalizarTexto(a.nombre).localeCompare(normalizarTexto(b.nombre)));
    return { items: f.slice(0, MAX_VISIBLES), total: f.length };
  }, [lista, buscar]);

  const elegir = (v) => { onElegir(v); setBuscar(''); setAbierto(false); };

  // Campo oculto para que el navegador no deje enviar el formulario sin elegir.
  const control = requerido && (
    <input className="elegir-requerido" tabIndex={-1} aria-hidden="true" required value={valor || ''} onChange={() => {}}
      onInvalid={(e) => e.target.setCustomValidity('Elige el propietario: escribe su nombre, casa o carnet y tócalo en la lista.')}
      onInput={(e) => e.target.setCustomValidity('')} />
  );

  if (valor && !elegido) {
    // La lista aún carga, o el propietario ya no existe.
    return (
      <div className="elegir-elegido">
        <span>{lista.length ? `Propietario n.º ${valor} (ya no está en la lista)` : 'Cargando propietarios…'}</span>
        <button type="button" className="secundario chico" onClick={() => elegir('')}>Cambiar</button>
        {control}
      </div>
    );
  }
  if (elegido) {
    return (
      <div className="elegir-elegido">
        <div>
          <strong>✓ {elegido.nombre}</strong>
          <div className="elegir-sub">{[elegido.propiedad, elegido.carnet && `Carnet ${elegido.carnet}`].filter(Boolean).join(' · ') || 'Sin casa anotada'}</div>
        </div>
        <button type="button" className="secundario chico" onClick={() => { elegir(''); setAbierto(true); }}>Cambiar</button>
        {control}
      </div>
    );
  }

  const ver = abierto || buscar.trim() !== '';
  return (
    <div className="elegir-visitante elegir-propietario">
      <input
        id={id}
        autoFocus={abierto}
        type="search"
        value={buscar}
        placeholder="🔍 Nombre, casa, carnet o cédula"
        autoComplete="off"
        onChange={(e) => { setBuscar(e.target.value); setAbierto(true); }}
        onFocus={() => { clearTimeout(cierre.current); setAbierto(true); }}
        onBlur={() => { cierre.current = setTimeout(() => setAbierto(false), 200); }}
      />
      {control}
      {ver && (
        <div className="elegir-lista" role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {!requerido && !buscar.trim() && (
            <button type="button" className="elegir-item" onClick={() => elegir('')}>
              <span className="elegir-nombre">— {vacio}</span>
            </button>
          )}
          {!lista.length && <p className="elegir-vacio">Cargando propietarios… Si no aparecen, revisa tu conexión y vuelve a abrir este formulario.</p>}
          {lista.length > 0 && total === 0 && (
            <p className="elegir-vacio">Ningún propietario coincide con «{buscar}». Prueba solo con el apellido o el número de la casa. Si es nuevo, regístralo primero en Propietarios.</p>
          )}
          {items.map((p) => (
            <button type="button" key={p.id} className="elegir-item" role="option" onClick={() => elegir(String(p.id))}>
              <span className="elegir-nombre">{p.nombre}</span>
              <span className="elegir-sub">{[p.propiedad, p.carnet && `Carnet ${p.carnet}`].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
          {total > MAX_VISIBLES && (
            <p className="elegir-vacio">Se muestran {MAX_VISIBLES} de {total}. Escribe parte del nombre o la casa para encontrarlo más rápido.</p>
          )}
        </div>
      )}
    </div>
  );
}
