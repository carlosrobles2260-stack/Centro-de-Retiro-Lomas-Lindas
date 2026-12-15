import { useEffect, useRef } from 'react';

// Aviso compartido: cuando una parte de la pantalla registra una entrada o una
// salida («Personas dentro», «Aún no llegan», la lista de Visitas…), las demás
// se recargan al momento y no muestran a alguien «dentro» que ya salió.
const EVENTO = 'visitas-cambiaron';

export function avisarCambioVisitas() {
  window.dispatchEvent(new CustomEvent(EVENTO));
}

// Llama a `fn` cuando otra parte avisa de un cambio y, además, cada `cadaMs`
// y al volver a la pestaña o al celular (cambios hechos en otro equipo).
export function useRecargaVisitas(fn, cadaMs = 30000) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const correr = () => ref.current?.();
    const alVolver = () => { if (document.visibilityState === 'visible') correr(); };
    window.addEventListener(EVENTO, correr);
    document.addEventListener('visibilitychange', alVolver);
    const t = cadaMs ? setInterval(() => { if (document.visibilityState === 'visible') correr(); }, cadaMs) : null;
    return () => {
      window.removeEventListener(EVENTO, correr);
      document.removeEventListener('visibilitychange', alVolver);
      if (t) clearInterval(t);
    };
  }, [cadaMs]);
}
