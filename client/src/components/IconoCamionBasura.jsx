// Camión recolector de basura (no existe como emoji: 🚛 y 🚚 son de carga o
// de reparto). Mide lo mismo que un emoji del texto que lo rodea (1em).
export default function IconoCamionBasura({ titulo = null, className = '' }) {
  return (
    <svg className={`icono-camion ${className}`} viewBox="0 0 64 44" width="1.45em" height="1em"
      role={titulo ? 'img' : undefined} aria-hidden={titulo ? undefined : true} aria-label={titulo || undefined}
      style={{ display: 'inline-block', verticalAlign: '-0.12em' }}>
      {/* Caja compactadora */}
      <path d="M3 9 Q3 6 6 6 H38 V33 H3 Z" fill="#2f8f4e" />
      <path d="M3 9 Q3 6 6 6 H10 V33 H3 Z" fill="#256f3d" />
      <rect x="14" y="11" width="20" height="3" rx="1.5" fill="#7fd09a" />
      <rect x="14" y="17" width="20" height="3" rx="1.5" fill="#7fd09a" />
      <rect x="14" y="23" width="20" height="3" rx="1.5" fill="#7fd09a" />
      {/* Cabina */}
      <path d="M38 14 H51 Q53 14 54.2 15.6 L60 23 Q61 24.3 61 26 V33 H38 Z" fill="#f2b632" />
      <path d="M42 17 H50.5 L55 23.5 H42 Z" fill="#cfeefa" />
      {/* Chasis y parachoques */}
      <rect x="2" y="32" width="60" height="4" rx="1.5" fill="#4a4a4a" />
      {/* Ruedas */}
      <circle cx="13" cy="37" r="5.5" fill="#222" /><circle cx="13" cy="37" r="2.2" fill="#bbb" />
      <circle cx="49" cy="37" r="5.5" fill="#222" /><circle cx="49" cy="37" r="2.2" fill="#bbb" />
      {/* Luz */}
      <rect x="58" y="27" width="3" height="3" rx="1" fill="#fff6c2" />
    </svg>
  );
}
