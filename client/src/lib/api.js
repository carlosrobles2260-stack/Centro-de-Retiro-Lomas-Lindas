// Cliente HTTP ligero para la API del ERP.
// Adjunta el token JWT y maneja errores de forma uniforme.

const TOKEN_KEY = 'll_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(metodo, ruta, cuerpo) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api${ruta}`, {
      method: metodo,
      headers,
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
  } catch {
    // Sin señal: el navegador no llegó al servidor (no es que la sesión venciera).
    // Sin sistema en la garita, nadie queda sin anotar: papel y luego la hora real.
    const err = new Error('Sin internet. Revisa los datos o el Wi-Fi del celular e inténtalo de nuevo. Si sigue sin conexión, anota en papel el nombre, la hora y la placa de cada entrada y salida, y regístralas al volver poniendo la hora real.');
    err.sinConexion = true;
    throw err;
  }

  if (res.status === 401) {
    setToken(null);
    // Recarga para volver al login si la sesión expiró.
    if (!ruta.startsWith('/auth/login')) window.location.reload();
  }

  const texto = await res.text();
  let datos = null;
  try { datos = texto ? JSON.parse(texto) : null; } catch { datos = null; } // p. ej. página de error del proxy
  // Patrullero o jefe de garita fuera de su turno: la app pasa a la pantalla
  // «No está de servicio» (ver FueraDeTurno.jsx).
  if (res.status === 403 && datos?.codigo === 'fuera_de_turno') {
    window.dispatchEvent(new CustomEvent('fuera-de-turno', { detail: datos.fuera_de_turno || {} }));
  }
  if (!res.ok) {
    // El servidor no responde (se está actualizando o se cayó): decir qué hacer.
    const caido = !datos?.error && res.status >= 500;
    const err = new Error(datos?.error || (caido
      ? 'El sistema no responde ahora (puede estar actualizándose). Espera un minuto y vuelve a intentarlo. Si sigue igual, anota en papel el nombre, la hora y la placa, regístralo al volver con la hora real y avisa a la oficina.'
      : 'Error en la solicitud'));
    err.datos = datos; // detalle del servidor (p. ej. un código para ofrecer una solución)
    throw err;
  }
  return datos;
}

export const api = {
  get: (ruta) => request('GET', ruta),
  post: (ruta, cuerpo) => request('POST', ruta, cuerpo),
  put: (ruta, cuerpo) => request('PUT', ruta, cuerpo),
  patch: (ruta, cuerpo) => request('PATCH', ruta, cuerpo),
  del: (ruta, cuerpo) => request('DELETE', ruta, cuerpo),
};
