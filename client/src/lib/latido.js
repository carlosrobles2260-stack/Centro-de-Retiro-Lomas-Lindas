// «Latido»: mientras la app está en pantalla, avisa al servidor cada minuto.
// Con eso se anota cada entrada a la plataforma y cuánto duró (informe «Uso de
// la plataforma», solo para el administrador). Si la app está en segundo plano
// o el celular está bloqueado, no se manda nada.
import { useEffect } from 'react';
import { api } from './api.js';

export function useLatido(usuarioId) {
  useEffect(() => {
    if (!usuarioId) return undefined;
    const latir = () => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
      api.post('/auth/latido', {}).catch(() => {});
    };
    latir();
    const t = setInterval(latir, 60 * 1000);
    const alVolver = () => { if (document.visibilityState === 'visible') latir(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', alVolver); };
  }, [usuarioId]);
}
