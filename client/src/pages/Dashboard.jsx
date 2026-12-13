// Inicio de los portales del personal (garita, supervisor, administración,
// presidencia, directiva y administrador). Mismo formato que el portal del
// propietario: todo en recuadros; al tocar uno se abre esa opción o una
// ventanita con lo que se puede hacer ahí. El menú completo va en ☰.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { api } from '../lib/api.js';
import { dinero, fechaHora, fecha, Badge } from '../lib/format.jsx';
import { useAuth } from '../lib/auth.jsx';
import { MENU, puedeVerMenu } from '../lib/menu.js';
import Clima from '../components/Clima.jsx';
import Energia from '../components/Energia.jsx';
import MiProximoTurno from '../components/MiProximoTurno.jsx';
import VincularTelegram from '../components/VincularTelegram.jsx';
import { ActivarNotificaciones } from '../components/Avisos.jsx';
import { TarjetaInstalar } from '../components/InstalarApp.jsx';

const GARITA = ['seguridad', 'supervisor', 'jefe_garita'];

// Lo que cada rol usa más, en recuadros directos (lo demás va por grupos).
const DESTACADOS = {
  seguridad: ['/porton', '/visitas', '/incidentes', '/rondas'],
  supervisor: ['/porton', '/visitas', '/incidentes', '/rondas'],
  jefe_garita: ['/porton', '/visitas', '/incidentes', '/rondas'],
  patrullero: ['/rondas', '/incidentes', '/mapa', '/turnos'],
  administracion: ['/control-acceso', '/incidentes', '/cuentas-por-cobrar', '/panel-financiero'],
  presidente: ['/panel-financiero', '/cuentas-por-cobrar', '/propietarios', '/agenda'],
  directiva: ['/panel-financiero', '/cuentas-por-cobrar', '/propietarios', '/agenda'],
  admin: ['/control-acceso', '/incidentes', '/cuentas-por-cobrar', '/panel-financiero'],
};

// Nombres cortos para que quepan en el recuadro.
const CORTOS = {
  '/porton': 'Escanear QR', '/visitas': 'Visitas de hoy', '/control-acceso': 'Visitas y acceso',
  '/incidentes': 'Incidentes y denuncias', '/rondas': 'Rondas', '/mapa': 'Mapa en vivo',
  '/cuentas-por-cobrar': 'Cuentas por cobrar', '/panel-financiero': 'Finanzas', '/agenda': 'Actividades',
};

export default function Dashboard() {
  const { usuario } = useAuth();
  const navegar = useNavigate();
  const { abrirMenu } = useOutletContext() || {};
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  const [ventana, setVentana] = useState(null); // grupo o ventanita abierta

  useEffect(() => {
    api.get('/dashboard').then(setD).catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="error">{error}. Revisa tu internet y vuelve a abrir el Inicio; si sigue igual, avisa al administrador.</p>;
  if (!d) return <div className="cargando">Cargando...</div>;

  const rol = usuario?.rol;
  const ve = (roles) => puedeVerMenu(usuario, roles);
  const s = d.seguridad || {};
  const f = d.finanzas;

  // Subtítulo (y círculo rojo) de cada recuadro directo, con los números del día.
  const datosDe = (a) => {
    switch (a) {
      case '/porton': return { sub: 'Entrada y salida' };
      case '/visitas':
      case '/control-acceso':
        return s.visitasHoy != null
          ? { sub: `${s.visitasDentro} dentro · ${s.visitasPendientes} sin llegar` }
          : {};
      case '/incidentes':
        return {
          sub: `${s.incidentesAbiertos ?? 0} abierto${s.incidentesAbiertos === 1 ? '' : 's'}`,
          num: s.denunciasPorResponder || 0,
          numTxt: 'denuncias por responder',
        };
      case '/rondas': return { sub: `${s.rondasHoy ?? 0} hoy` };
      case '/cuentas-por-cobrar': return f ? { sub: `Por cobrar: ${dinero(f.porCobrar)}`, alerta: f.porCobrar > 0 } : {};
      case '/panel-financiero': return f ? { sub: `Balance del mes: ${dinero(f.balanceMes)}`, alerta: f.balanceMes < 0 } : {};
      case '/propietarios': return { sub: `${d.general?.propietarios ?? 0} activos` };
      default: return {};
    }
  };

  const todos = MENU.flatMap((g) => g.items);
  const directos = (DESTACADOS[rol] || [])
    .map((a) => todos.find((i) => i.a === a))
    .filter((i) => i && ve(i.roles))
    .map((i) => ({ a: i.a, t: CORTOS[i.a] || i.texto, i: i.i, ...datosDe(i.a) }));

  // Un recuadro por grupo del menú: al tocarlo se despliegan sus opciones.
  // Si el grupo tiene una sola opción para este rol (o es «General»: agenda y
  // directiva), sus recuadros van directos.
  const grupos = MENU.map((g) => ({ ...g, items: g.items.filter((i) => i.a !== '/' && ve(i.roles)) }))
    .filter((g) => g.items.length > 0)
    .flatMap((g) => (g.items.length === 1 || g.grupo === 'General'
      ? g.items.map((i) => ({ a: i.a, t: CORTOS[i.a] || i.texto, i: i.i }))
      : {
        g: g.grupo, t: g.grupo, i: g.i, items: g.items,
        sub: g.grupo === 'Personal' && d.general?.empleados != null ? `${d.general.empleados} empleados` : `${g.items.length} opciones`,
      }));
  // Sin repetir un recuadro directo.
  const yaEstan = new Set(directos.map((r) => r.a));
  const recuadros = [
    ...directos,
    ...grupos.filter((r) => !r.a || !yaEstan.has(r.a)),
    { v: 'resumen', t: 'Resumen en números', i: '📊', sub: 'Visitas, incidentes y más' },
    { v: 'energia', t: 'Energía', i: '⚡' },
    { v: 'clima', t: 'Clima', i: '🌤️' },
    { v: 'recordatorios', t: 'Recordatorios', i: '🔔', sub: 'En tu celular' },
    abrirMenu && { menu: true, t: 'Todas las opciones', i: '☰', sub: 'El menú completo' },
  ].filter(Boolean);

  const tocar = (r) => {
    if (r.menu) return abrirMenu();
    if (r.a) return navegar(r.a);
    setVentana(r.g ? { g: r } : { v: r.v });
  };
  const contenido = (r) => (
    <>
      <span className="mc-acceso-ic" aria-hidden="true">{r.i}</span>
      <span>{r.t}</span>
      {r.sub && <small className={`mc-acceso-sub ${r.alerta ? 'alerta' : ''}`}>{r.sub}</small>}
      {r.num > 0 && <span className="mc-acceso-num" aria-label={`${r.num} ${r.numTxt || 'nuevos'}`}>{r.num}</span>}
    </>
  );
  const titulos = {
    resumen: '📊 Resumen en números', energia: '⚡ Energía', clima: '🌤️ Clima',
    recordatorios: '🔔 Recordatorios',
  };
  const cerrar = () => setVentana(null);

  return (
    <div className="pp-inicio">
      <TarjetaInstalar />
      {/* Lo urgente del personal de garita: su próximo turno (no sale si no tiene). */}
      {[...GARITA, 'patrullero'].includes(rol) && <MiProximoTurno />}
      <div className="mc-accesos pp-accesos">
        {recuadros.map((r) => (
          <button key={r.t} type="button" className="mc-acceso card" onClick={() => tocar(r)}>{contenido(r)}</button>
        ))}
      </div>

      {ventana && (
        <div className="modal-fondo ph-fondo" role="dialog" aria-modal="true" onClick={cerrar}>
          <div className={`modal ph-modal mc-ventana ${ventana.v === 'resumen' ? 'pp-ventana-ancha' : ''}`} onClick={(e) => e.stopPropagation()}>
            <div className="mc-ventana-cab">
              <h3>{ventana.g ? `${ventana.g.i} ${ventana.g.t}` : titulos[ventana.v]}</h3>
              <button type="button" className="secundario chico" onClick={cerrar}>Cerrar</button>
            </div>
            {ventana.g && (
              <div className="mc-accesos pp-sub-accesos">
                {ventana.g.items.map((i) => (
                  <Link key={i.a} to={i.a} className="mc-acceso card" onClick={cerrar}>
                    <span className="mc-acceso-ic" aria-hidden="true">{i.i}</span>
                    <span>{i.texto}</span>
                  </Link>
                ))}
              </div>
            )}
            {ventana.v === 'resumen' && <Resumen d={d} />}
            {ventana.v === 'energia' && <Energia />}
            {ventana.v === 'clima' && <Clima />}
            {ventana.v === 'recordatorios' && (
              <>
                <p className="descripcion">Recibe en tu celular los avisos del sistema: denuncias, visitas y actividades.</p>
                <ActivarNotificaciones />
                <VincularTelegram />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Los números que antes ocupaban el Inicio, ahora dentro de su ventanita.
function Resumen({ d }) {
  const s = d.seguridad || {};
  return (
    <div className="pp-resumen">
      <h4>Seguridad y accesos</h4>
      <div className="pp-cifras">
        {s.visitasHoy != null && <>
          <Cifra t="Visitas de hoy" v={s.visitasHoy} />
          <Cifra t="Personas dentro" v={s.visitasDentro} color="verde" />
          <Cifra t="Aún no llegan" v={s.visitasPendientes} />
        </>}
        <Cifra t="Incidentes abiertos" v={s.incidentesAbiertos} color="rojo" />
        {s.denunciasPorResponder != null && <Cifra t="Denuncias por responder" v={s.denunciasPorResponder} color={s.denunciasPorResponder ? 'rojo' : 'verde'} />}
        <Cifra t="Rondas de hoy" v={s.rondasHoy} />
      </div>
      {d.finanzas && <>
        <h4>Finanzas (mes actual)</h4>
        <div className="pp-cifras">
          <Cifra t="Por cobrar" v={dinero(d.finanzas.porCobrar)} color="rojo" />
          <Cifra t="Ingresos" v={dinero(d.finanzas.ingresosMes)} color="verde" />
          <Cifra t="Gastos" v={dinero(d.finanzas.gastosMes)} />
          <Cifra t="Balance" v={dinero(d.finanzas.balanceMes)} color="azul" />
        </div>
      </>}
      <h4>Registro general</h4>
      <div className="pp-cifras">
        <Cifra t="Propietarios activos" v={d.general?.propietarios} />
        <Cifra t="Empleados activos" v={d.general?.empleados} />
      </div>
      {d.visitasRecientes && <>
        <h4>Visitas recientes</h4>
        {d.visitasRecientes.length === 0 ? <p className="descripcion">Sin visitas registradas.</p> : d.visitasRecientes.map((v) => (
          <div key={v.id} className="dash-fila">
            <div>
              <strong>{v.visitante_nombre}</strong>
              <div className="pp-fila-sub">{v.propietario_nombre || 'Sin propietario'} · {fechaHora(v.creado_en)}</div>
            </div>
            <Badge estado={v.estado} />
          </div>
        ))}
      </>}
      {d.incidentesRecientes && <>
        <h4>Incidentes recientes</h4>
        {d.incidentesRecientes.length === 0 ? <p className="descripcion">Sin incidentes.</p> : d.incidentesRecientes.map((i) => (
          <div key={i.id} className="dash-fila">
            <div>
              <strong className="primera-mayus">{i.origen === 'residente' ? '📣 ' : ''}{i.tipo || 'Incidente'}</strong>
              <div className="pp-fila-sub">{i.descripcion?.length > 60 ? i.descripcion.slice(0, 60).trimEnd() + '…' : i.descripcion} · {fecha(i.fecha)}</div>
            </div>
            <Badge estado={i.gravedad} />
          </div>
        ))}
      </>}
    </div>
  );
}

function Cifra({ t, v, color }) {
  return (
    <div className="pp-cifra">
      <span className={`pp-cifra-v ${color || ''}`}>{v ?? 0}</span>
      <span className="pp-cifra-t">{t}</span>
    </div>
  );
}
