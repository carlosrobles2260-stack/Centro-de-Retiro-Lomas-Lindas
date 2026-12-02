import CrudModule from '../components/CrudModule.jsx';
import { fecha, nombreConAlias } from '../lib/format.jsx';

// Puesto que cubre el turno.
const PUESTOS = [
  { valor: 'jefe_garita', label: 'Jefe de garita' },
  { valor: 'patrulla', label: 'Patrulla' },
  { valor: 'otro', label: 'Otro puesto' },
];
const nombrePuesto = (v) => PUESTOS.find((p) => p.valor === v)?.label || '—';

export default function Turnos() {
  return (
    <CrudModule
      titulo="Turnos"
      descripcion="Programación de turnos del personal, en especial de seguridad."
      endpoint="/turnos"
      columnas={[
        { key: 'fecha', label: 'Fecha', render: (f) => fecha(f.fecha) },
        { key: 'empleado_nombre', label: 'Empleado' },
        { key: 'puesto', label: 'Puesto', render: (f) => nombrePuesto(f.puesto) },
        { key: 'hora_inicio', label: 'Inicio' },
        { key: 'hora_fin', label: 'Fin' },
        { key: 'tipo', label: 'Tipo', render: (f) => <span style={{ textTransform: 'capitalize' }}>{f.tipo}</span> },
      ]}
      campos={[
        { name: 'empleado_id', label: 'Empleado', type: 'select', fuente: '/empleados', labelKey: nombreConAlias, requerido: true },
        { name: 'fecha', label: 'Fecha', type: 'date', requerido: true },
        { name: 'puesto', label: 'Puesto', type: 'select', defecto: 'jefe_garita', requerido: true, opciones: PUESTOS },
        { name: 'hora_inicio', label: 'Hora de inicio', type: 'time', requerido: true },
        { name: 'hora_fin', label: 'Hora de fin', type: 'time', requerido: true },
        {
          name: 'tipo', label: 'Tipo de turno', type: 'select', defecto: 'diurno',
          opciones: [
            { valor: 'diurno', label: 'Diurno' },
            { valor: 'nocturno', label: 'Nocturno' },
            { valor: 'mixto', label: 'Mixto' },
          ],
        },
        { name: 'notas', label: 'Notas', type: 'textarea' },
      ]}
    />
  );
}
