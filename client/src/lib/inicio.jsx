// Inicio personalizable del personal («anclar al inicio»). El catálogo de
// módulos y el inicio de cada persona los da el servidor (GET /api/inicio),
// ya filtrados por permisos. Aquí se guardan con caché local optimista: el
// cambio se ve al instante, se envía al servidor y, si falla, vuelve atrás
// con un aviso que dice qué hacer.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { useAuth } from './auth.jsx';

const Ctx = createContext(null);

const leerCache = (llave) => {
  try { return JSON.parse(localStorage.getItem(llave) || 'null'); } catch { return null; }
};
const escribirCache = (llave, d) => {
  try { localStorage.setItem(llave, JSON.stringify(d)); } catch { /* sin almacenamiento: sigue igual */ }
};

export function InicioProvider({ children }) {
  const { usuario } = useAuth();
  const llave = `inicio_v1_${usuario?.id}_${usuario?.rol}`;
  const [datos, setDatos] = useState(() => leerCache(llave));
  const [errorCarga, setErrorCarga] = useState(null);
  const [aviso, setAviso] = useState(null);
  const actual = useRef(datos);
  actual.current = datos;

  const poner = useCallback((d) => { setDatos(d); escribirCache(llave, d); }, [llave]);

  const cargar = useCallback(() => {
    setErrorCarga(null);
    return api.get('/inicio').then(poner).catch((e) => setErrorCarga(e.message));
  }, [poner]);
  useEffect(() => { cargar(); }, [cargar]);

  // Aviso pasajero (se cierra solo o con «Cerrar»).
  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(null), 9000);
    return () => clearTimeout(t);
  }, [aviso]);

  const fallo = (e) => setAviso(`No se pudo guardar tu inicio (${e.message}). Quedó como estaba: revisa tu internet y vuelve a intentarlo.`);

  // Guarda la lista completa (orden + tamaños) en una sola operación.
  const guardar = useCallback(async (recuadros) => {
    const antes = actual.current;
    if (!antes) return false;
    poner({ ...antes, recuadros, personalizado: true });
    try {
      poner(await api.put('/inicio', { recuadros }));
      return true;
    } catch (e) {
      poner(antes);
      fallo(e);
      return false;
    }
  }, [poner]);

  const restablecer = useCallback(async () => {
    const antes = actual.current;
    try {
      poner(await api.del('/inicio'));
      return true;
    } catch (e) {
      poner(antes);
      fallo(e);
      return false;
    }
  }, [poner]);

  const valor = useMemo(() => {
    const catalogo = datos?.catalogo || [];
    const porClave = new Map(catalogo.map((m) => [m.clave, m]));
    // Solo lo que existe en el catálogo permitido.
    const recuadros = (datos?.recuadros || []).filter((r) => porClave.has(r.clave));
    const maximo = datos?.maximo || 10;
    const anclados = new Set(recuadros.map((r) => r.clave));
    const avisoTope = (m) => setAviso(`Tu inicio ya tiene ${maximo} recuadros, el máximo. Para anclar ${m ? `«${m.t}»` : 'otro'}, quita primero uno: mantén el dedo sobre un recuadro y elige «Quitar», o usa «Editar inicio».`);
    return {
      cargado: !!datos,
      errorCarga,
      cargar,
      catalogo,
      grupos: datos?.grupos || [],
      porClave,
      recuadros,
      personalizado: !!datos?.personalizado,
      maximo,
      anclado: (clave) => anclados.has(clave),
      guardar,
      restablecer,
      avisoTope,
      setAviso,
      anclar: (clave) => {
        if (anclados.has(clave)) return Promise.resolve(true);
        if (recuadros.length >= maximo) { avisoTope(porClave.get(clave)); return Promise.resolve(false); }
        return guardar([...recuadros, { clave, tamano: 'normal' }]);
      },
      quitar: (clave) => guardar(recuadros.filter((r) => r.clave !== clave)),
    };
  }, [datos, errorCarga, cargar, guardar, restablecer]);

  return (
    <Ctx.Provider value={valor}>
      {children}
      {aviso && (
        <div className="ini-aviso" role="status">
          <span>{aviso}</span>
          <button type="button" onClick={() => setAviso(null)}>Cerrar</button>
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useInicio() {
  return useContext(Ctx);
}

// Mueve un elemento de la posición «desde» a «hasta» (sin modificar el original).
export function mover(lista, desde, hasta) {
  if (hasta < 0 || hasta >= lista.length || desde === hasta) return lista;
  const copia = [...lista];
  const [x] = copia.splice(desde, 1);
  copia.splice(hasta, 0, x);
  return copia;
}
