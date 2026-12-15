import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import { useLatido } from './lib/latido.js';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Restablecer from './pages/Restablecer.jsx';
import CambiarPassword from './pages/CambiarPassword.jsx';
import FueraDeTurno from './pages/FueraDeTurno.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Visitas from './pages/Visitas.jsx';
import Propietarios from './pages/Propietarios.jsx';
import Visitantes from './pages/Visitantes.jsx';
import Incidentes from './pages/Incidentes.jsx';
import TiposIncidencia from './pages/TiposIncidencia.jsx';
import Rondas from './pages/Rondas.jsx';
import ViajesVertedero from './pages/ViajesVertedero.jsx';
import Mapa from './pages/Mapa.jsx';
import Vehiculos from './pages/Vehiculos.jsx';
import Geocercas from './pages/Geocercas.jsx';
import MiCuenta from './pages/MiCuenta.jsx';
import EmpleadosPropietario from './pages/EmpleadosPropietario.jsx';
import Facturas from './pages/Facturas.jsx';
import CuentasPorCobrar from './pages/CuentasPorCobrar.jsx';
import Gastos from './pages/Gastos.jsx';
import Reportes from './pages/Reportes.jsx';
import Notificaciones from './pages/Notificaciones.jsx';
import Empleados from './pages/Empleados.jsx';
import Prestamos from './pages/Prestamos.jsx';
import Activos from './pages/Activos.jsx';
import AccionesPersonal from './pages/AccionesPersonal.jsx';
import Nomina from './pages/Nomina.jsx';
import PanelFinanciero from './pages/PanelFinanciero.jsx';
import EstadoIngresosGastos from './pages/EstadoIngresosGastos.jsx';
import Bancos from './pages/Bancos.jsx';
import Documentos from './pages/Documentos.jsx';
import ControlAcceso from './pages/ControlAcceso.jsx';
import Porton from './pages/Porton.jsx';
import Turnos from './pages/Turnos.jsx';
import Elecciones from './pages/Elecciones.jsx';
import Comentarios from './pages/Comentarios.jsx';
import Capacitacion from './pages/Capacitacion.jsx';
import Directiva from './pages/Directiva.jsx';
import Permisos from './pages/Permisos.jsx';
import Usuarios from './pages/Usuarios.jsx';
import AgendaPagina from './pages/Agenda.jsx';
import ServiciosAsociacion from './pages/ServiciosAsociacion.jsx';
import ProveedoresPagina from './pages/Proveedores.jsx';
import AvisosSeguridadPagina from './pages/AvisosSeguridad.jsx';
import UsoPlataforma from './pages/UsoPlataforma.jsx';
import AvisoBasura from './pages/AvisoBasura.jsx';
import Calles from './pages/Calles.jsx';

export default function App() {
  const { usuario, cargando } = useAuth();
  // Anota cada entrada y su duración (informe «Uso de la plataforma»).
  useLatido(usuario?.debe_cambiar ? null : usuario?.id);

  if (cargando) return <div className="cargando" style={{ marginTop: 80 }}>Cargando...</div>;
  // Página pública para restablecer la contraseña desde el enlace del correo.
  if (window.location.pathname === '/restablecer') return <Restablecer />;
  if (!usuario) return <Login />;

  // Primer ingreso con contraseña temporal: obliga a crear una propia.
  if (usuario.debe_cambiar) return <CambiarPassword />;

  // Patrullero o jefe de garita fuera de su turno: solo ve su próximo turno.
  if (usuario.fuera_de_turno) return <FueraDeTurno />;

  // El residente (propietario o inquilino) ve su portal.
  if (usuario.rol === 'propietario' || usuario.rol === 'inquilino') return <MiCuenta />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/visitas" element={<Visitas />} />
        <Route path="/propietarios" element={<Propietarios />} />
        <Route path="/empleados-propietario" element={<EmpleadosPropietario />} />
        <Route path="/visitantes" element={<Visitantes />} />
        <Route path="/incidentes" element={<Incidentes />} />
        <Route path="/tipos-incidencia" element={<TiposIncidencia />} />
        <Route path="/rondas" element={<Rondas />} />
        <Route path="/viajes-vertedero" element={<ViajesVertedero />} />
        <Route path="/mapa" element={<Mapa />} />
        <Route path="/vehiculos" element={<Vehiculos />} />
        <Route path="/geocercas" element={<Geocercas />} />
        <Route path="/facturas" element={<Facturas />} />
        <Route path="/cuentas-por-cobrar" element={<CuentasPorCobrar />} />
        <Route path="/gastos" element={<Gastos />} />
        <Route path="/reportes" element={<Reportes />} />
        <Route path="/notificaciones" element={<Notificaciones />} />
        <Route path="/empleados" element={<Empleados />} />
        <Route path="/prestamos" element={<Prestamos />} />
        <Route path="/activos" element={<Activos />} />
        <Route path="/acciones-personal" element={<AccionesPersonal />} />
        <Route path="/nomina" element={<Nomina />} />
        <Route path="/panel-financiero" element={<PanelFinanciero />} />
        <Route path="/estado-ingresos-gastos" element={<EstadoIngresosGastos />} />
        <Route path="/bancos" element={<Bancos />} />
        <Route path="/documentos" element={<Documentos />} />
        <Route path="/porton" element={<Porton />} />
        <Route path="/control-acceso" element={<ControlAcceso />} />
        <Route path="/turnos" element={<Turnos />} />
        <Route path="/elecciones" element={<Elecciones />} />
        <Route path="/comentarios" element={<Comentarios />} />
        <Route path="/capacitacion" element={<Capacitacion />} />
        <Route path="/directiva" element={<Directiva />} />
        <Route path="/agenda" element={<AgendaPagina />} />
        {['admin', 'administracion', 'supervisor', 'jefe_garita'].includes(usuario.rol) && <Route path="/avisos-seguridad" element={<AvisosSeguridadPagina />} />}
        {['admin', 'administracion', 'presidente', 'directiva'].includes(usuario.rol) && <Route path="/proveedores" element={<ProveedoresPagina />} />}
        {['admin', 'administracion'].includes(usuario.rol) && <Route path="/servicios" element={<ServiciosAsociacion />} />}
        {usuario.rol === 'admin' && <Route path="/usuarios" element={<Usuarios />} />}
        {usuario.rol === 'admin' && <Route path="/permisos" element={<Permisos />} />}
        {usuario.rol === 'admin' && <Route path="/uso" element={<UsoPlataforma />} />}
        {['admin', 'administracion', 'supervisor', 'jefe_garita', 'patrullero', 'seguridad'].includes(usuario.rol) && <Route path="/aviso-basura" element={<AvisoBasura />} />}
        {['admin', 'administracion', 'supervisor'].includes(usuario.rol) && <Route path="/calles" element={<Calles />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
