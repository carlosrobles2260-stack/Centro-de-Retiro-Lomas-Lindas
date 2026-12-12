import { useMemo, useState } from 'react';

// Buscador de visitantes para «Registrar visita» en la garita.
// - Se busca por nombre, cédula, placa, propietario o casa.
// - Agrupa por propietario; arriba van los invitados esperados hoy.
// - Solo salen quienes el propietario invitó y pueden entrar hoy: no salen
//   las invitaciones sin abrir (sin nombre) ni las de otro día. Salvo que se
//   pida, tampoco quien no ha completado sus datos (sin cédula).
// - La garita no crea invitados: si alguien no aparece, se llama al propietario.

const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const hoyRD = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
const sinNombre = (v) => Number(v.nombre_pendiente) === 1;
const completo = (v) => !sinNombre(v) && !!String(v.documento || '').trim();
// Invitación de otro día: no vale hoy (el propietario debe cambiar el día).
const deOtroDia = (v, hoy) => v.tipo === 'invitado' && !!v.fecha_visita && String(v.fecha_visita).slice(0, 10) !== hoy;
const MAX_VISIBLES = 60;

export default function ElegirVisitante({ visitantes, valor, onElegir }) {
  const [buscar, setBuscar] = useState('');
  const [verIncompletos, setVerIncompletos] = useState(false);
  const elegido = visitantes.find((v) => String(v.id) === String(valor));

  const { grupos, ocultos, total } = useMemo(() => {
    const hoy = hoyRD();
    const base = visitantes.filter((v) => v.tipo !== 'servicio' && !sinNombre(v) && !deOtroDia(v, hoy));
    const ocultos = verIncompletos ? 0 : base.filter((v) => !completo(v)).length;
    const lista = verIncompletos ? base : base.filter(completo);
    const palabras = normalizar(buscar).split(/\s+/).filter(Boolean);
    const coincide = (v) => {
      if (!palabras.length) return true;
      const texto = normalizar([v.nombre, v.documento, v.placa_vehiculo, v.propietario_nombre, v.propiedad, v.inquilino_nombre].join(' '));
      const compacto = texto.replace(/[^a-z0-9]/g, '');
      return palabras.every((p) => texto.includes(p) || compacto.includes(p.replace(/[^a-z0-9]/g, '') || ' '));
    };
    const filtrados = lista.filter(coincide);
    const porNombre = (a, b) => normalizar(a.nombre).localeCompare(normalizar(b.nombre));
    const hoyMismo = filtrados.filter((v) => String(v.fecha_visita || '').slice(0, 10) === hoy).sort(porNombre);
    const resto = filtrados.filter((v) => !hoyMismo.includes(v));
    const mapa = new Map();
    for (const v of resto) {
      const clave = v.propietario_nombre || '';
      if (!mapa.has(clave)) mapa.set(clave, []);
      mapa.get(clave).push(v);
    }
    const grupos = [];
    if (hoyMismo.length) grupos.push({ titulo: '📅 Esperados hoy', items: hoyMismo, hoy: true });
    [...mapa.keys()]
      .sort((a, b) => (!a) - (!b) || normalizar(a).localeCompare(normalizar(b)))
      .forEach((k) => grupos.push({ titulo: k ? `🏠 ${k}` : 'Sin propietario', items: mapa.get(k).sort(porNombre) }));
    return { grupos, ocultos, total: filtrados.length };
  }, [visitantes, buscar, verIncompletos]);

  if (elegido) {
    return (
      <div className="elegir-elegido">
        <div>
          <strong>✓ {elegido.nombre}</strong>
          <div className="elegir-sub">{[elegido.propietario_nombre, elegido.propiedad, elegido.placa_vehiculo && `🚗 ${elegido.placa_vehiculo}`].filter(Boolean).join(' · ') || 'Sin propietario'}</div>
          {!completo(elegido) && <div className="elegir-falta">⚠ Falta su cédula: escríbela abajo.</div>}
        </div>
        <button type="button" className="secundario chico" onClick={() => onElegir('')}>Cambiar</button>
      </div>
    );
  }

  let mostrados = 0;
  return (
    <div className="elegir-visitante">
      <input
        type="search"
        value={buscar}
        placeholder="🔍 Nombre, cédula, placa o propietario"
        autoComplete="off"
        onChange={(e) => setBuscar(e.target.value)}
      />
      <div className="elegir-lista" role="listbox">
        {total === 0 && (
          <p className="elegir-vacio">
            {buscar ? 'Nadie invitado para hoy coincide con esa búsqueda. Revisa cómo lo escribiste' : 'No hay invitados para hoy con sus datos completos'}
            {ocultos > 0 ? ', o toca «Ver también los que no completaron sus datos».' : '.'}
            {' '}Si la persona no aparece, llama al propietario que la invita para que le envíe la invitación para hoy desde su cuenta.
          </p>
        )}
        {grupos.map((g) => {
          if (mostrados >= MAX_VISIBLES) return null;
          const items = g.items.slice(0, MAX_VISIBLES - mostrados);
          mostrados += items.length;
          return (
            <div key={g.titulo} className={'elegir-grupo' + (g.hoy ? ' elegir-hoy' : '')}>
              <div className="elegir-titulo">{g.titulo} <span>({g.items.length})</span></div>
              {items.map((v) => (
                <button type="button" key={v.id} className="elegir-item" onClick={() => onElegir(String(v.id))}>
                  <span className="elegir-nombre">{v.nombre}</span>
                  <span className="elegir-sub">
                    {[g.hoy && v.propietario_nombre, v.documento, v.placa_vehiculo && `🚗 ${v.placa_vehiculo}`].filter(Boolean).join(' · ')}
                    {!completo(v) && <span className="elegir-falta"> · falta cédula</span>}
                  </span>
                </button>
              ))}
            </div>
          );
        })}
        {total > MAX_VISIBLES && (
          <p className="elegir-vacio">Se muestran {MAX_VISIBLES} de {total}. Escribe parte del nombre o del propietario para encontrarlo.</p>
        )}
      </div>
      {(ocultos > 0 || verIncompletos) && (
        <label className="elegir-incompletos">
          <input type="checkbox" checked={verIncompletos} onChange={(e) => setVerIncompletos(e.target.checked)} />
          {verIncompletos ? ' Ver también los que no completaron sus datos' : ` Ver también los que no completaron sus datos (${ocultos})`}
        </label>
      )}
    </div>
  );
}
