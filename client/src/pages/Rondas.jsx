import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';
import CrudModule from '../components/CrudModule.jsx';
import { Badge, fechaHora, hoyLocal, nombreConAlias } from '../lib/format.jsx';
import { useAuth } from '../lib/auth.jsx';


export default function Rondas() {
  const { usuario } = useAuth();
  const puedeConfig = usuario.rol === 'admin' || usuario.rol === 'administracion';

  const [meta, setMeta] = useState('0');
  const [editandoMeta, setEditandoMeta] = useState(false);
  const [metaBorrador, setMetaBorrador] = useState('0');
  const [rondasHoy, setRondasHoy] = useState(null);
  // Si el usuario está vinculado a su ficha de empleado, sale ya elegido.
  const [miEmpleado, setMiEmpleado] = useState(null);
  useEffect(() => { api.get('/empleados/yo').then(setMiEmpleado).catch(() => {}); }, []);
  // Puntos de control ya usados, del más frecuente al menos: se eligen tocándolos.
  const [puntos, setPuntos] = useState([]);
  const cargarPuntos = useCallback(() => {
    api.get('/rondas').then((l) => {
      const n = {};
      for (const r of l || []) { const t = String(r.punto_control || '').trim(); if (t) n[t] = (n[t] || 0) + 1; }
      setPuntos(Object.entries(n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([t]) => t));
    }).catch(() => {});
  }, []);
  useEffect(() => { cargarPuntos(); }, [cargarPuntos]);

  const cargarResumen = useCallback(async () => {
    const cfg = await api.get('/configuracion').catch(() => ({}));
    const m = cfg.meta_rondas_turno ?? '0';
    setMeta(m);
    setMetaBorrador(m);
    const rondas = await api.get(`/rondas?fecha=${hoyLocal()}`).catch(() => []);
    setRondasHoy(rondas.length);
  }, []);

  useEffect(() => { cargarResumen(); }, [cargarResumen]);

  async function guardarMeta() {
    await api.put('/configuracion', { meta_rondas_turno: metaBorrador });
    setMeta(metaBorrador);
    setEditandoMeta(false);
  }

  const metaNum = Number(meta) || 0;
  const hechas = rondasHoy ?? 0;
  const cumplido = metaNum > 0 && hechas >= metaNum;

  // Resumen de cumplimiento del día (va debajo del título).
  const resumen = (
      <div className="card" style={{ marginBottom: 18, display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 15, color: 'var(--texto-suave)' }}>Rondas de hoy</div>
            <div style={{ fontSize: 28, fontWeight: 700 }}>{rondasHoy === null ? '…' : hechas}</div>
          </div>
          <div>
            <div style={{ fontSize: 15, color: 'var(--texto-suave)' }}>Meta por turno</div>
            {editandoMeta ? (
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
                <input type="number" min="0" value={metaBorrador} onChange={(e) => setMetaBorrador(e.target.value)} style={{ width: 80 }} />
                <button onClick={guardarMeta}>Guardar</button>
                <button className="secundario" onClick={() => { setMetaBorrador(meta); setEditandoMeta(false); }}>Cancelar</button>
              </div>
            ) : (
              <div style={{ fontSize: 28, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 10 }}>
                {metaNum}
                {puedeConfig && <button className="secundario" style={{ padding: '4px 10px', fontSize: 14 }} onClick={() => setEditandoMeta(true)}>Cambiar</button>}
              </div>
            )}
          </div>
          <div>
            <div style={{ fontSize: 15, color: 'var(--texto-suave)' }}>Cumplimiento</div>
            <div style={{ marginTop: 8 }}>
              {metaNum === 0
                ? <span style={{ color: 'var(--texto-suave)' }}>Sin meta definida</span>
                : <span className={`badge ${cumplido ? 'verde' : 'amarillo'}`}>{cumplido ? '✓ Meta cumplida' : `En curso · faltan ${Math.max(0, metaNum - hechas)}`}</span>}
            </div>
          </div>
        </div>
      </div>
  );

  return (
    <div>
      <CrudModule
        encabezado={resumen}
        sinEliminar={['seguridad', 'supervisor', 'patrullero', 'jefe_garita']}
        titulo="Rondas de vigilancia"
        descripcion="Registro de recorridos y puntos de control del personal de seguridad."
        endpoint="/rondas"
        onCambio={() => { cargarResumen(); cargarPuntos(); }}
        columnas={[
          { key: 'fecha_hora', label: 'Fecha y hora', render: (f) => fechaHora(f.fecha_hora) },
          { key: 'punto_control', label: 'Punto de control' },
          { key: 'empleado_nombre', label: 'Guardia' },
          { key: 'estado', label: 'Estado', render: (f) => <Badge estado={f.estado} /> },
          { key: 'observaciones', label: 'Observaciones' },
        ]}
        campos={[
          { name: 'punto_control', label: 'Punto de control', requerido: true, sugerencias: puntos },
          { name: 'empleado_id', label: 'Guardia / empleado', type: 'select', fuente: '/empleados', labelKey: nombreConAlias, defecto: miEmpleado?.id ?? '' },
          {
            name: 'estado', label: 'Estado', type: 'select', defecto: 'normal',
            opciones: [
              { valor: 'normal', label: 'Normal (sin novedad)' },
              { valor: 'novedad', label: 'Con novedad' },
            ],
          },
          { name: 'observaciones', label: 'Observaciones', type: 'textarea' },
        ]}
      />
    </div>
  );
}
