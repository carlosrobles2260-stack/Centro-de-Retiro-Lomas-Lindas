import { useState } from 'react';
import { api } from '../lib/api.js';
import DatosAcceso from '../components/DatosAcceso.jsx';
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
  // Ventana con el enlace de primer acceso (al crear o a pedido).
  const [acceso, setAcceso] = useState(null);

  // Datos de la tarjeta según la cuenta: su rol (y carnet si es residente).
  function conTarjeta(r) {
    const residente = r.rol === 'propietario' || r.rol === 'inquilino';
    const rol = ROLES.find((x) => x.valor === r.rol)?.label.replace(/ \(.*\)$/, '') || '';
    return {
      ...r,
      subtitulo: [rol, r.carnet ? `Carnet ${r.carnet}` : ''].filter(Boolean).join(' · '),
      esPropietario: residente,
      cabecera: r.rol === 'inquilino' ? 'Portal del inquilino' : residente ? 'Portal del propietario' : 'Acceso a la plataforma',
    };
  }

  // Al crear un usuario, el sistema le envía por correo el enlace de primer
  // acceso. Lo mostramos también aquí para compartirlo por WhatsApp o con el
  // QR, por si el correo no llega.
  function avisarCreado(r) {
    if (!r) return;
    const aviso = r.correo === 'enviada'
      ? '✓ Usuario creado. También se le envió este enlace por correo.'
      : r.correo === 'simulada'
        ? 'Usuario creado. El correo NO se envió (falta configurar el correo del sistema): compártele el enlace tú.'
        : 'Usuario creado. No se pudo enviar el correo: compártele el enlace tú.';
    if (!r.enlace) { alert(`${aviso}\n\nContraseña temporal: ${r.temporal}`); return; }
    setAcceso(conTarjeta({ ...r, clave: r.temporal, aviso }));
  }

  // Nuevo enlace para una cuenta existente (no ha entrado nunca, olvidó la clave…).
  async function enlaceDeAcceso(u) {
    try {
      const r = await api.post(`/auth/usuarios/${u.id}/enlace`, {});
      setAcceso(conTarjeta(r));
    } catch (e) { alert('Error: ' + e.message); }
  }

  return (
    <>
    <CrudModule
      titulo="Usuarios del sistema"
      descripcion="Cuentas de acceso al ERP y sus roles. Al crear un usuario se le da un enlace de primer acceso (por correo, WhatsApp o QR): al abrirlo crea su contraseña y entra. «Enlace de acceso» genera uno nuevo para quien no ha entrado o la olvidó."
      endpoint="/auth/usuarios"
      onCreado={avisarCreado}
      accionesExtra={[{ texto: '🔗 Enlace de acceso', onClick: enlaceDeAcceso }]}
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
    {acceso && (
      <DatosAcceso
        nombre={acceso.nombre}
        email={acceso.email}
        enlace={acceso.enlace}
        clave={acceso.clave}
        aviso={acceso.aviso}
        telefono={acceso.telefono}
        subtitulo={acceso.subtitulo}
        esPropietario={acceso.esPropietario}
        cabecera={acceso.cabecera}
        onCerrar={() => setAcceso(null)}
      />
    )}
    </>
  );
}
