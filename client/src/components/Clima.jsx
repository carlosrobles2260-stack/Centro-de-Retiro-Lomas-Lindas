import { useEffect, useState } from 'react';

// Clima de Lomas Lindas (Pedro Brand, Santo Domingo Oeste) con Open-Meteo:
// servicio gratuito, sin clave. El navegador del usuario lo consulta
// directamente; se guarda 15 minutos para no repetir la consulta.
const LAT = 18.566;
const LON = -70.123;
const URL = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}`
  + '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation,is_day'
  + '&hourly=precipitation_probability,precipitation'
  + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max'
  + '&timezone=America%2FSanto_Domingo&forecast_days=4';
const RADAR = `https://www.windy.com/-Weather-radar-radar?radar,${LAT},${LON},10`;
const CLAVE = 'clima_lomas_lindas_v2'; // v2: incluye la lluvia por hora
const VIGENCIA = 15 * 60 * 1000;

// Códigos de tiempo (WMO) → texto e ícono.
function describir(codigo, esDia = 1) {
  const c = Number(codigo);
  if (c === 0) return [esDia ? '☀️' : '🌙', 'Despejado'];
  if (c === 1) return [esDia ? '🌤️' : '🌙', 'Mayormente despejado'];
  if (c === 2) return ['⛅', 'Parcialmente nublado'];
  if (c === 3) return ['☁️', 'Nublado'];
  if (c === 45 || c === 48) return ['🌫️', 'Neblina'];
  if (c >= 51 && c <= 57) return ['🌦️', 'Llovizna'];
  if (c >= 61 && c <= 67) return ['🌧️', c >= 65 ? 'Lluvia fuerte' : 'Lluvia'];
  if (c >= 80 && c <= 82) return ['🌦️', c === 82 ? 'Aguaceros fuertes' : 'Aguaceros'];
  if (c >= 95) return ['⛈️', 'Tormenta eléctrica'];
  return ['🌡️', 'Tiempo variable'];
}
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const nombreDia = (iso, i) => (i === 0 ? 'Hoy' : DIAS[new Date(iso + 'T12:00:00').getDay()]);
const r = (n) => Math.round(Number(n));

// Lluvia de la hora actual (7-dic-2026). Open-Meteo calcula «ahora» con modelos
// de pronóstico y no ve un aguacero local que sí ve el radar del celular; por
// eso, si en esta hora hay lluvia o buena probabilidad, se avisa aunque el
// cielo diga «Despejado».
function lluviaAhora(d) {
  const h = d.hourly;
  const ahora = String(d.current?.time || '').slice(0, 13); // «2026-12-06T22»
  const i = (h?.time || []).findIndex((t) => String(t).slice(0, 13) === ahora);
  if (i < 0) return null;
  return { prob: h.precipitation_probability?.[i], mm: h.precipitation?.[i] };
}
const horaCorta = (iso) => {
  const [hh, mm] = String(iso || '').slice(11, 16).split(':').map(Number);
  if (Number.isNaN(hh)) return '';
  return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`;
};

export default function Clima() {
  const [d, setD] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vivo = true;
    try {
      const g = JSON.parse(sessionStorage.getItem(CLAVE) || 'null');
      if (g && Date.now() - g.t < VIGENCIA) { setD(g.d); return undefined; }
    } catch { /* sin almacenamiento: se consulta */ }
    const ctrl = new AbortController();
    const tope = setTimeout(() => ctrl.abort(), 10000);
    fetch(URL, { signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('clima'))))
      .then((datos) => {
        if (!vivo) return;
        setD(datos);
        try { sessionStorage.setItem(CLAVE, JSON.stringify({ t: Date.now(), d: datos })); } catch { /* */ }
      })
      .catch(() => vivo && setError(true))
      .finally(() => clearTimeout(tope));
    return () => { vivo = false; ctrl.abort(); };
  }, []);

  // Si no hay conexión al servicio, la tarjeta no aparece (no estorba).
  if (error || !d?.current) return null;
  const a = d.current;
  let [icono, texto] = describir(a.weather_code, a.is_day);
  const ll = lluviaAhora(d);
  const llueve = Number(a.precipitation) > 0 || Number(ll?.mm) > 0;
  const probable = ll?.prob != null && ll.prob >= 50;
  // El cielo dice despejado/nublado, pero esta hora trae lluvia: se dice.
  if (Number(a.weather_code) < 51 && (llueve || probable)) {
    icono = Number(a.is_day) ? '🌦️' : '🌧️'; // de noche, sin sol
    texto = llueve ? 'Lluvia por momentos' : 'Posibles aguaceros';
  }
  const dias = (d.daily?.time || []).slice(0, 4);

  return (
    <section className="card clima">
      <div className="clima-cab">
        <span className="clima-lugar">📍 Lomas Lindas · Pedro Brand</span>
        {/* Radar de lluvia en vivo centrado en Lomas Lindas (7-dic-2026): el pronóstico
            no ve los aguaceros pasajeros; el radar sí. */}
        <a className="clima-mas" href={RADAR} target="_blank" rel="noreferrer">🛰️ Ver radar</a>
      </div>
      <div className="clima-ahora">
        <span className="clima-icono" aria-hidden="true">{icono}</span>
        <div>
          <div className="clima-temp">{r(a.temperature_2m)}°</div>
          <div className="clima-texto">{texto}</div>
        </div>
        <ul className="clima-datos">
          <li>Sensación <strong>{r(a.apparent_temperature)}°</strong></li>
          <li>Humedad <strong>{r(a.relative_humidity_2m)}%</strong></li>
          <li>Viento <strong>{r(a.wind_speed_10m)} km/h</strong></li>
          {ll?.prob != null && ll.prob >= 20 && <li>Lluvia esta hora <strong>{ll.prob}%</strong></li>}
        </ul>
      </div>
      {a.time && <div className="clima-act">Actualizado {horaCorta(a.time)} · Es un pronóstico: para ver si llueve ahora, toca «Ver radar».</div>}
      {dias.length > 0 && (
        <div className="clima-dias">
          {dias.map((t, i) => {
            const [ic] = describir(d.daily.weather_code[i]);
            const lluvia = d.daily.precipitation_probability_max?.[i];
            return (
              <div key={t} className="clima-dia">
                <span className="clima-dia-nom">{nombreDia(t, i)}</span>
                <span className="clima-dia-ic" aria-hidden="true">{ic}</span>
                <span className="clima-dia-t"><strong>{r(d.daily.temperature_2m_max[i])}°</strong> {r(d.daily.temperature_2m_min[i])}°</span>
                {lluvia != null && <span className="clima-dia-ll">💧 {lluvia}%</span>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
