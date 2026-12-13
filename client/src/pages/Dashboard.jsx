// Inicio de los portales del personal, personalizable («anclar al inicio»).
// Cada persona elige qué recuadros ve (máximo 10), su orden y su tamaño; si
// nunca lo cambió, ve el inicio de su rol. Todo lo demás sigue en el menú ☰.
// Catálogo, permisos e inicio vienen del servidor (lib/inicio.jsx).
import { useEffect, useState } from 'react';
import { useOutletContext, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { dinero, fechaHora, fecha, Badge } from '../lib/format.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useInicio } from '../lib/inicio.jsx';
import InicioRecuadros from '../components/InicioRecuadros.jsx';
import Clima from '../components/Clima.jsx';
import Energia from '../components/Energia.jsx';
import MiProximoTurno from '../components/MiProximoTurno.jsx';
import VincularTelegram from '../components/VincularTelegram.jsx';
import { ActivarNotificaciones } from '../components/Avisos.jsx';
import { TarjetaInstalar } from '../components/InstalarApp.jsx';

const CON_TURNO = ['seguridad', 'supervisor', 'jefe_garita', 'patrullero'];

export default function Dashboard() {
  const { usuario } = useAuth();
  const navegar = useNavigate();
  const { abrirMenu } = useOutletContext() || {};
  const ini = useInicio();
  const [params, setParams] = useSearchParams();
  const [editando, setEditando] = useState(false);

  // Ventanitas (Energía, Clima…): ?ver=clave, así también se abren desde el menú ☰.
  const verClave = params.get('ver');
  const ventana = verClave && ini.porClave.get(verClave)?.tipo === 'ventana' ? ini.porClave.get(verClave) : null;
  const abrirVentana = (clave) => setParams({ ver: clave });
  const cerrarVentana = () => setParams({}, { replace: true });

  const tocar = (m) => (m.tipo === 'ventana' ? abrirVentana(m.clave) : navegar(m.a));

  return (
    <div className="pp-inicio">
      {!editando && <TarjetaInstalar />}
      {/* Lo urgente del personal de garita: su próximo turno (no sale si no tiene). */}
      {!editando && CON_TURNO.includes(usuario?.rol) && <MiProximoTurno />}
      <InicioRecuadros tocar={tocar} abrirMenu={abrirMenu} alEditar={setEditando} />

      {/* Ventanitas */}
      {ventana && (
        <div className="modal-fondo ph-fondo" role="dialog" aria-modal="true" onClick={cerrarVentana}>
          <div className={`modal ph-modal mc-ventana ${ventana.clave === 'resumen' ? 'pp-ventana-ancha' : ''}`} onClick={(e) => e.stopPropagation()}>
            <div className="mc-ventana-cab">
              <h3>{ventana.i} {ventana.t}</h3>
              <button type="button" className="secundario chico" onClick={cerrarVentana}>Cerrar</button>
            </div>
            {ventana.clave === 'resumen' && <Resumen />}
            {ventana.clave === 'energia' && <Energia />}
            {ventana.clave === 'clima' && <Clima />}
            {ventana.clave === 'recordatorios' && (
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
// Los números y listas del panel general, dentro de su ventanita.
function Resumen() {
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { api.get('/dashboard').then(setD).catch((e) => setError(e.message)); }, []);
  if (error) return <p className="error">{error}. Revisa tu internet, cierra esta ventanita y vuelve a abrirla.</p>;
  if (!d) return <div className="cargando">Cargando...</div>;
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
