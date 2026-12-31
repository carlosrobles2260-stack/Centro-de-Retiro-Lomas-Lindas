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
        descripcion="Familiares, invitados y proveedores asociados a cada propietario. Aquí solo se agregan proveedores y contratistas: los invitados y familiares los agrega el propietario desde su cuenta."
        endpoint="/visitantes"
        agruparPor={(f) => (f.propietario_nombre ? `🏠 ${f.propietario_nombre}${f.propiedad ? ` · ${f.propiedad}` : ''}` : 'Sin propietario (proveedores y servicios)')}
        accionesExtra={[{ texto: 'Credencial', onClick: (f) => setCredencial(f) }]}
        columnas={[
          { key: 'nombre', label: 'Nombre' },
          { key: 'documento', label: 'Documento' },
          { key: 'tipo', label: 'Tipo', render: (f) => <span className="primera-mayus">{f.tipo}{f.parentesco ? ` · ${f.parentesco}` : ''}</span> },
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
            name: 'tipo', label: 'Tipo de visitante', type: 'select', defecto: 'proveedor',
            ayuda: 'Aquí solo se agregan proveedores y contratistas. Los invitados y familiares los agrega el propietario desde su cuenta: si alguien llega sin invitación, llama al propietario.',
            opciones: [
              { valor: 'proveedor', label: 'Proveedor / contratista' },
              { valor: 'invitado', label: 'Invitado (solo lo agrega el propietario)' },
              { valor: 'familiar', label: 'Familiar (solo lo agrega el propietario)' },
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
