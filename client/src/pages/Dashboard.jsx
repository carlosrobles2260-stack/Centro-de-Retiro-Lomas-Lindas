import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { dinero, fechaHora, fecha, Badge } from '../lib/format.jsx';
import { useAuth } from '../lib/auth.jsx';
import Clima from '../components/Clima.jsx';
import Energia from '../components/Energia.jsx';
import { ProximasActividades } from '../components/Agenda.jsx';
import MiProximoTurno from '../components/MiProximoTurno.jsx';
import VincularTelegram from '../components/VincularTelegram.jsx';
import { TarjetaInstalar } from '../components/InstalarApp.jsx';
import { useNavigate } from 'react-router-dom';

export default function Dashboard() {
  const { usuario } = useAuth();
  const navegar = useNavigate();
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.get('/dashboard').then(setD).catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="error">{error}</p>;
  if (!d) return <div className="cargando">Cargando panel...</div>;

  // La garita ve primero sus números de seguridad; energía y clima van debajo.
  const esGarita = ['seguridad', 'supervisor', 'jefe_garita', 'patrullero'].includes(usuario?.rol);
  const energiaYClima = <div style={{ marginBottom: 18, display: 'grid', gap: 14 }}><Energia /><Clima /></div>;
  const proximas = <div style={{ marginBottom: 18 }}><ProximasActividades alVerTodo={() => navegar('/agenda')} /></div>;

  return (
    <div>
      <h2>Panel principal</h2>
      <p className="descripcion">Resumen general del Centro de Retiro Lomas Lindas.</p>
      <TarjetaInstalar />
      {/* Lo que la garita usa todo el día, a un toque (antes: ☰ → Seguridad → Portón). */}
      {['seguridad', 'supervisor', 'jefe_garita'].includes(usuario?.rol) && (
        <Link to="/porton" className="boton-escanear">
          <span className="boton-escanear-icono">📷</span>
          <span><strong>Escanear QR</strong><small>Portón · entrada y salida de invitados, residentes y empleados</small></span>
        </Link>
      )}
      <VincularTelegram />
      {esGarita && <MiProximoTurno />}
      {!esGarita && energiaYClima}
      {!esGarita && proximas}

      <div className="grupo-seccion">
        <h3 style={{ margin: '8px 0 12px', fontSize: 15, color: 'var(--texto-suave)' }}>Seguridad y accesos</h3>
        <div className="grid grid-4">
          {d.seguridad.visitasHoy != null && <>
            <Stat etiqueta="Visitas de hoy" valor={d.seguridad.visitasHoy} />
            <Stat etiqueta="Personas dentro" valor={d.seguridad.visitasDentro} color="verde" />
            <Link to="/visitas?ver=esperados" className="stat-link"><Stat etiqueta="🎟️ Invitados que aún no llegan hoy" valor={d.seguridad.visitasPendientes} /></Link>
          </>}
          <Stat etiqueta="Incidentes abiertos" valor={d.seguridad.incidentesAbiertos} color="rojo" />
          {d.seguridad.denunciasPorResponder != null && (
            <Link to="/incidentes" className="stat-link"><Stat etiqueta="📣 Denuncias por responder" valor={d.seguridad.denunciasPorResponder} color={d.seguridad.denunciasPorResponder ? 'rojo' : 'verde'} /></Link>
          )}
        </div>
      </div>
      {esGarita && <div style={{ marginTop: 18 }}>{energiaYClima}{proximas}</div>}

      {d.finanzas && <div style={{ marginTop: 24 }}>
        <h3 style={{ margin: '8px 0 12px', fontSize: 15, color: 'var(--texto-suave)' }}>Finanzas (mes actual)</h3>
        <div className="grid grid-4">
          <Stat etiqueta="Por cobrar" valor={dinero(d.finanzas.porCobrar)} color="rojo" />
          <Stat etiqueta="Ingresos del mes" valor={dinero(d.finanzas.ingresosMes)} color="verde" />
          <Stat etiqueta="Gastos del mes" valor={dinero(d.finanzas.gastosMes)} />
          <Stat etiqueta="Balance del mes" valor={dinero(d.finanzas.balanceMes)} color="azul" />
        </div>
      </div>}

      <div style={{ marginTop: 24 }}>
        <h3 style={{ margin: '8px 0 12px', fontSize: 15, color: 'var(--texto-suave)' }}>Registro general</h3>
        <div className="grid grid-4">
          <Stat etiqueta="Propietarios activos" valor={d.general.propietarios} />
          <Stat etiqueta="Empleados activos" valor={d.general.empleados} />
          <Stat etiqueta="Rondas de hoy" valor={d.seguridad.rondasHoy} />
        </div>
      </div>

      <div className="grid grid-3" style={{ marginTop: 24 }}>
        {d.visitasRecientes && <div className="card">
          <h3 style={{ marginTop: 0, fontSize: 16 }}>Visitas recientes</h3>
          {d.visitasRecientes.length === 0 ? (
            <p className="descripcion">Sin visitas registradas.</p>
          ) : (
            d.visitasRecientes.map((v) => (
              <div key={v.id} className="dash-fila">
                <div>
                  <strong>{v.visitante_nombre}</strong>
                  <div style={{ fontSize: 14, color: 'var(--texto-suave)' }}>
                    {v.propietario_nombre || 'Sin propietario'} · {fechaHora(v.creado_en)}
                  </div>
                </div>
                <Badge estado={v.estado} />
              </div>
            ))
          )}
          <Link to="/visitas" style={{ fontSize: 15, display: 'inline-block', marginTop: 10 }}>Ver todas →</Link>
        </div>}

        {d.incidentesRecientes && <div className="card">
          <h3 style={{ marginTop: 0, fontSize: 16 }}>Incidentes recientes</h3>
          {d.incidentesRecientes.length === 0 ? (
            <p className="descripcion">Sin incidentes.</p>
          ) : (
            d.incidentesRecientes.map((i) => (
              <div key={i.id} className="dash-fila">
                <div>
                  <strong className="primera-mayus">{i.origen === 'residente' ? '📣 ' : ''}{i.tipo || 'Incidente'}</strong>
                  <div style={{ fontSize: 14, color: 'var(--texto-suave)' }}>{i.descripcion?.length > 60 ? i.descripcion.slice(0, 60).trimEnd() + '…' : i.descripcion} · {fecha(i.fecha)}</div>
                </div>
                <Badge estado={i.gravedad} />
              </div>
            ))
          )}
          <Link to="/incidentes" style={{ fontSize: 15, display: 'inline-block', marginTop: 10 }}>Ver todos →</Link>
        </div>}
      </div>
    </div>
  );
}

function Stat({ etiqueta, valor, color }) {
  return (
    <div className={`card stat${String(valor ?? '').length > 11 ? ' ancho' : ''}`}>
      <div className="etiqueta">{etiqueta}</div>
      <div className={`valor ${color || ''}`}>{valor}</div>
    </div>
  );
}
