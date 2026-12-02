import { useState } from 'react';
import CrudModule from '../components/CrudModule.jsx';
import Credencial from '../components/Credencial.jsx';

export default function Visitantes() {
  const [credencial, setCredencial] = useState(null);

  return (
    <>
      <CrudModule
        sinEliminar={['jefe_garita', 'supervisor']}
        titulo="Visitantes"
        descripcion="Familiares, invitados y proveedores asociados a cada propietario. Cada uno tiene una credencial con código QR."
        endpoint="/visitantes"
        accionesExtra={[{ texto: 'Credencial', onClick: (f) => setCredencial(f) }]}
        columnas={[
          { key: 'nombre', label: 'Nombre' },
          { key: 'documento', label: 'Documento' },
          { key: 'tipo', label: 'Tipo', render: (f) => <span style={{ textTransform: 'capitalize' }}>{f.tipo}{f.parentesco ? ` · ${f.parentesco}` : ''}</span> },
          { key: 'propietario_nombre', label: 'Propietario', render: (f) => (
            <span>{f.propietario_nombre || '—'}{f.inquilino_nombre && <span style={{ display: 'block', fontSize: 14, color: 'var(--texto-suave)' }}>Inquilino: {f.inquilino_nombre}</span>}</span>
          ) },
          { key: 'placa_vehiculo', label: 'Placa' },
          { key: 'codigo', label: 'Código', render: (f) => <code style={{ fontSize: 14 }}>{f.codigo}</code> },
        ]}
        campos={[
          { name: 'nombre', label: 'Nombre completo', requerido: true },
          { name: 'documento', label: 'Documento de identidad' },
          { name: 'telefono', label: 'Teléfono (para WhatsApp)' },
          { name: 'email', label: 'Correo electrónico (para enviar la credencial)', type: 'email' },
          {
            name: 'tipo', label: 'Tipo de visitante', type: 'select', defecto: 'invitado',
            opciones: [
              { valor: 'familiar', label: 'Familiar' },
              { valor: 'invitado', label: 'Invitado' },
              { valor: 'proveedor', label: 'Proveedor' },
            ],
          },
          {
            name: 'parentesco', label: 'Parentesco (si es familiar)', type: 'select',
            opciones: [
              { valor: 'conyuge', label: 'Cónyuge' },
              { valor: 'hijo', label: 'Hijo' },
              { valor: 'hija', label: 'Hija' },
              { valor: 'padre', label: 'Padre' },
              { valor: 'madre', label: 'Madre' },
              { valor: 'otro', label: 'Otro familiar' },
            ],
          },
          { name: 'propietario_id', label: 'Propietario asociado', type: 'select', fuente: '/propietarios', labelKey: 'nombre' },
          { name: 'placa_vehiculo', label: 'Placa del vehículo' },
          { name: 'notas', label: 'Notas', type: 'textarea' },
        ]}
      />
      {credencial && <Credencial visitante={credencial} onCerrar={() => setCredencial(null)} />}
    </>
  );
}
