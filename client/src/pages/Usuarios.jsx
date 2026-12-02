import CrudModule from '../components/CrudModule.jsx';
import { Badge, nombreConAlias } from '../lib/format.jsx';

const ROLES = [
  { valor: 'admin', label: 'Administrador' },
  { valor: 'supervisor', label: 'Supervisor de seguridad' },
  { valor: 'patrullero', label: 'Patrullero' },
  { valor: 'jefe_garita', label: 'Jefe de garita (vigilante del portón)' },
  { valor: 'administracion', label: 'Administración' },
  { valor: 'presidente', label: 'Presidencia' },
  { valor: 'directiva', label: 'Directiva (consulta)' },
  { valor: 'propietario', label: 'Propietario' },
  { valor: 'inquilino', label: 'Inquilino' },
];

export default function Usuarios() {
  // Al crear un usuario, el sistema le envía por correo su acceso y una
  // contraseña temporal. Mostramos esa clave al admin por si el correo no llega.
  function avisarCreado(r) {
    if (!r) return;
    const estado = r.correo === 'enviada'
      ? 'Se envió por correo al usuario.'
      : r.correo === 'simulada'
        ? 'El correo NO se envió (falta configurar el correo del sistema). Comparte la clave tú mismo.'
        : 'No se pudo enviar el correo. Comparte la clave tú mismo.';
    alert(`Usuario creado.\n\nContraseña temporal: ${r.temporal}\n${estado}\n\nEl usuario deberá cambiarla al entrar por primera vez.`);
  }

  return (
    <CrudModule
      titulo="Usuarios del sistema"
      descripcion="Cuentas de acceso al ERP y sus roles. Al crear un usuario se le envía por correo su enlace, usuario y una contraseña temporal; deberá cambiarla al entrar."
      endpoint="/auth/usuarios"
      onCreado={avisarCreado}
      columnas={[
        { key: 'nombre', label: 'Nombre', render: (f) => nombreConAlias(f) },
        { key: 'email', label: 'Correo' },
        { key: 'rol', label: 'Rol', render: (f) => ROLES.find((r) => r.valor === f.rol)?.label.replace(/ \(.*\)$/, '') || f.rol },
        {
          key: 'activo', label: 'Estado',
          // «Falta su primer acceso»: todavía no ha entrado a crear su propia
          // contraseña (sigue con la temporal de su tarjeta o correo).
          render: (f) => (
            <>
              <Badge estado={f.activo ? 'activo' : 'inactivo'} />
              {f.activo && Number(f.debe_cambiar) === 1 && (
                <span className="badge amarillo" style={{ marginLeft: 6 }} title="Todavía no ha entrado a crear su propia contraseña">Falta su primer acceso</span>
              )}
              {Number(f.telegram) === 1 && <span title="Puede recuperar su contraseña por Telegram" style={{ marginLeft: 6 }}>📲</span>}
            </>
          ),
        },
      ]}
      campos={[
        { name: 'nombre', label: 'Nombre completo', requerido: true },
        { name: 'alias', label: 'Alias (como lo conocen, p. ej. «Wilson»)' },
        { name: 'email', label: 'Correo electrónico', type: 'email', requerido: true },
        { name: 'password', label: 'Contraseña (al crear: vacío = se genera una temporal y se envía por correo; al editar: vacío = no cambia; si pone una nueva, la persona deberá cambiarla al entrar)', type: 'password' },
        { name: 'rol', label: 'Rol', type: 'select', defecto: 'administracion', opciones: ROLES },
        { name: 'propietario_id', label: 'Propiedad vinculada (obligatoria para Propietario e Inquilino)', type: 'select', fuente: '/propietarios', labelKey: 'nombre' },
        { name: 'activo', label: 'Activo (1 = sí, 0 = no)', type: 'number', defecto: 1 },
      ]}
    />
  );
}
