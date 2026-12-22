import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api.js';
import { exportarExcel, exportarPDF } from '../lib/exportar.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const etiquetaMes = (per) => {
  const [y, m] = per.split('-');
  return `${MESES[Number(m) - 1]}-${y.slice(2)}`;
};
// Grupos de gastos en el orden del estado del contador.
const GRUPOS = [
  { clave: 'mantenimiento', etiqueta: 'Gastos de Mantenimiento' },
  { clave: 'personal', etiqueta: 'Gastos de Personal' },
  { clave: 'financieros', etiqueta: 'Gastos Financieros' },
  { clave: 'generales', etiqueta: 'Gastos Generales' },
];
// Montos con sus dos decimales (centavos).
const nf = new Intl.NumberFormat('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n = (v) => (v || v === 0 ? nf.format(Number(v)) : '—');
// En Excel va el número (con formato 0.00) para poder sumar y hacer cálculos.
const num2 = (v) => (v === '' || v == null ? '' : Math.round(Number(v) * 100) / 100);

function anioActual() { return new Date().getFullYear(); }
function mesActual() { return String(new Date().getMonth() + 1).padStart(2, '0'); }

export default function EstadoIngresosGastos() {
  const [anio, setAnio] = useState(anioActual());
  const [desdeMes, setDesdeMes] = useState('01');
  const [hastaMes, setHastaMes] = useState(mesActual());
  const [detalle, setDetalle] = useState(false);
  // Vista «Por meses» (los meses hacia abajo: cabe en el celular sin
  // desplazarse a los lados) o «Tabla completa» (la del contador). En el
  // celular empieza por meses; se recuerda la última elegida.
  const [vista, setVistaEstado] = useState(() => {
    try { const g = localStorage.getItem('eig_vista'); if (g) return g; } catch { /* sin almacenamiento */ }
    return window.innerWidth < 760 ? 'meses' : 'tabla';
  });
  const setVista = (v) => { setVistaEstado(v); try { localStorage.setItem('eig_vista', v); } catch { /* nada */ } };
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const d = await api.get(`/reportes/estado-ingresos-gastos?desde=${anio}-${desdeMes}&hasta=${anio}-${hastaMes}`);
      setData(d); setError(null);
    } catch (e) { setError(e.message); }
    finally { setCargando(false); }
  }, [anio, desdeMes, hastaMes]);
  useEffect(() => { cargar(); }, [cargar]);

  // Suma total por mes de un grupo de gastos { concepto: {per: monto} }.
  function totalGrupo(grupo, per) {
    const g = data?.gastos?.[grupo] || {};
    return Object.values(g).reduce((a, cm) => a + (cm[per] || 0), 0);
  }
  function totalGastos(per) {
    return Object.keys(data?.gastos || {}).reduce((a, g) => a + totalGrupo(g, per), 0);
  }
  const efTotal = (mapa, per) => data.cuentas.reduce((a, c) => a + (mapa[c.id]?.[per] || 0), 0);

  // Arma las filas (etiqueta + valores por mes) para pantalla y exportación.
  function filas() {
    if (!data) return [];
    const P = data.periodos;
    const out = [];
    const fila = (etiqueta, fn, clase) => out.push({ etiqueta, clase, vals: P.map(fn) });
    fila('EFECTIVO AL INICIO DEL PERÍODO', () => '', 'titulo');
    data.cuentas.forEach((c) => fila(`  ${c.nombre}${c.numero ? ' #' + c.numero : ''}`, (p) => data.efectivoInicial[c.id]?.[p]));
    fila('Total Efectivo Al Inicio', (p) => efTotal(data.efectivoInicial, p), 'sub');
    fila('INGRESOS (COBROS)', () => '', 'titulo');
    fila('  Cuotas De Casas Y Solares', (p) => data.ingresos[p] || 0);
    fila('Total De Ingresos', (p) => data.ingresos[p] || 0, 'sub');
    fila('GASTOS', () => '', 'titulo');
    for (const g of GRUPOS) {
      const sub = data.gastos?.[g.clave];
      if (!sub) continue;
      if (detalle) {
        Object.entries(sub).forEach(([concepto, cm]) => fila(`  ${concepto}`, (p) => cm[p] || 0));
      }
      fila(`  ${g.etiqueta}`, (p) => totalGrupo(g.clave, p), detalle ? 'sub' : null);
    }
    fila('Total De Gastos', (p) => totalGastos(p), 'sub');
    fila('EFECTIVO AL FINAL DEL PERÍODO', () => '', 'titulo');
    data.cuentas.forEach((c) => fila(`  ${c.nombre}${c.numero ? ' #' + c.numero : ''}`, (p) => data.efectivoFinal[c.id]?.[p]));
    fila('Total Efectivo Al Final', (p) => efTotal(data.efectivoFinal, p), 'sub');
    return out;
  }

  function exportar(tipo) {
    const P = data.periodos;
    const columnas = [{ key: 'etiqueta', label: 'Concepto', ancho: 34 },
      ...P.map((p) => ({ key: p, label: etiquetaMes(p), fmt: (v) => (v || v === 0) && v !== '' ? n(v) : '', ancho: 14 }))];
    // Para Excel: números reales con formato «#,##0.00» (no texto).
    const columnasExcel = columnas.map((c, i) => (i === 0 ? c : { ...c, fmt: (v) => num2(v), formato: '#,##0.00' }));
    const fs = filas().map((f) => ({ etiqueta: f.etiqueta.trim(), ...Object.fromEntries(P.map((p, i) => [p, f.vals[i]])) }));
    const sub = `Del ${anio}-${desdeMes} al ${anio}-${hastaMes}`;
    if (tipo === 'excel') exportarExcel({ nombre: `estado-ingresos-gastos-${anio}`, hoja: 'Estado', columnas: columnasExcel, filas: fs });
    else exportarPDF({ titulo: 'Estado de Ingresos y Gastos', subtitulo: `Asociación de Propietarios Centro de Retiro Lomas Lindas · ${sub}`, nombre: `estado-ingresos-gastos-${anio}`, columnas, filas: fs });
  }

  const opcMes = MESES.map((m, i) => ({ v: String(i + 1).padStart(2, '0'), t: m }));

  return (
    <div>
      <div className="barra">
        <div>
          <h2>Estado de Ingresos y Gastos</h2>
          <p className="descripcion">Resumen mensual de ingresos (cuotas), gastos por categoría y efectivo por banco.</p>
        </div>
        <div className="filtros">
          <button className="secundario" onClick={() => exportar('excel')} disabled={!data}>Excel</button>
          <button className="secundario" onClick={() => exportar('pdf')} disabled={!data}>PDF</button>
        </div>
      </div>

      {/* Año, Desde y Hasta en una sola fila (también en el celular); el
          detalle de gastos, en la fila de abajo. */}
      <div className="eig-filtros">
        <div className="eig-periodo">
          <label className="eig-anio">Año <input type="number" inputMode="numeric" value={anio} onChange={(e) => setAnio(e.target.value)} /></label>
          <label>Desde <select value={desdeMes} onChange={(e) => setDesdeMes(e.target.value)}>{opcMes.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select></label>
          <label>Hasta <select value={hastaMes} onChange={(e) => setHastaMes(e.target.value)}>{opcMes.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select></label>
        </div>
        <label className="eig-detalle"><input type="checkbox" checked={detalle} onChange={(e) => setDetalle(e.target.checked)} /><span>Ver detalle de gastos</span></label>
      </div>

      <div className="eig-vistas" role="tablist" aria-label="Forma de ver el estado">
        <button type="button" role="tab" aria-selected={vista === 'meses'} className={vista === 'meses' ? 'sel' : ''} onClick={() => setVista('meses')}>📱 Por meses</button>
        <button type="button" role="tab" aria-selected={vista === 'tabla'} className={vista === 'tabla' ? 'sel' : ''} onClick={() => setVista('tabla')}>📊 Tabla completa</button>
      </div>

      {error && <p className="error">{error}</p>}

      {vista === 'meses' && !cargando && data && (
        <VistaPorMeses data={data} totalGastos={totalGastos} totalGrupo={totalGrupo} detalle={detalle} />
      )}

      {!(vista === 'meses' && !cargando && data) && <div className="tabla-wrap eig-completa">
        {cargando ? <div className="cargando">Cargando...</div> : !data?.cuentas?.length && Object.keys(data?.gastos || {}).length === 0 && !Object.keys(data?.ingresos || {}).length ? (
          <div className="vacio">Sin datos para el período. Registra pagos, gastos y los saldos de los bancos.</div>
        ) : (
          <table className="tabla-eig">
            <thead>
              <tr>
                <th className="col-concepto">Concepto</th>
                {data.periodos.map((p) => <th key={p}>{etiquetaMes(p)}</th>)}
              </tr>
            </thead>
            <tbody>
              {filas().map((f, i) => (
                <tr key={i} className={f.clase || ''}>
                  <td className="col-concepto">{f.etiqueta}</td>
                  {f.vals.map((v, j) => <td key={j} className="num">{v === '' ? '' : n(v)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>}

      {/* Celular: la tabla completa, un recuadro por mes (sin desplazarse a los lados). */}
      {vista === 'tabla' && !cargando && data && data.periodos.length > 0 && (
        <TablaCompletaPorMes filas={filas()} periodos={data.periodos} />
      )}

      <p className="descripcion" style={{ marginTop: 12 }}>
        ⚙️ Los <strong>saldos de los bancos</strong> se capturan en <strong>Cuentas bancarias</strong>. Los <strong>ingresos</strong> salen de los pagos de cuotas y los <strong>gastos</strong> del módulo Gastos.
      </p>
    </div>
  );
}

// Vista para el celular: los meses van hacia abajo (un renglón por mes) y los
// bancos o conceptos como columnas, así se ven todos los meses sin desplazarse
// a los lados.
// Tabla completa en el celular: un recuadro por mes con todos los conceptos.
// Arriba de cada recuadro, el resumen (ingresos, gastos y efectivo al final);
// se abre tocándolo. Empieza abierto el último mes con movimientos.
function TablaCompletaPorMes({ filas, periodos }) {
  const valor = (etq, j) => filas.find((f) => f.etiqueta.trim() === etq)?.vals[j];
  const tieneDatos = (j) => filas.some((f) => f.clase !== 'titulo' && f.vals[j] != null && f.vals[j] !== '' && Number(f.vals[j]) !== 0);
  let ultimo = 0;
  periodos.forEach((_, j) => { if (tieneDatos(j)) ultimo = j; });
  const [abiertos, setAbiertos] = useState(() => new Set([ultimo]));
  const todos = abiertos.size === periodos.length;
  const alternar = (j) => setAbiertos((a) => { const b = new Set(a); if (b.has(j)) b.delete(j); else b.add(j); return b; });
  return (
    <div className="eig-tarjetas">
      <div className="eig-tarjetas-barra">
        <span>Toca un mes para ver su detalle.</span>
        <button type="button" className="secundario chico" onClick={() => setAbiertos(todos ? new Set() : new Set(periodos.map((_, j) => j)))}>
          {todos ? 'Cerrar todos' : 'Abrir todos'}
        </button>
      </div>
      {periodos.map((p, j) => {
        const abierto = abiertos.has(j);
        const fin = valor('Total Efectivo Al Final', j);
        return (
          <section key={p} className={`card eig-mes${abierto ? ' abierto' : ''}`}>
            <button type="button" className="eig-mes-cab" onClick={() => alternar(j)} aria-expanded={abierto}>
              <span className="eig-mes-nombre">{soloMes(p)} {p.slice(0, 4)}</span>
              <span className="eig-mes-res">
                <span>Ingresos <b>{m2(valor('Total De Ingresos', j))}</b></span>
                <span>Gastos <b>{m2(valor('Total De Gastos', j))}</b></span>
                <span>Efectivo al final <b>{fin == null || fin === 0 ? '—' : m2(fin)}</b></span>
              </span>
              <span className="eig-mes-flecha" aria-hidden="true">{abierto ? '▲' : '▼'}</span>
            </button>
            {abierto && (
              <table className="eig-mes-tabla">
                <tbody>
                  {filas.map((f, i) => (
                    <tr key={i} className={f.clase || ''}>
                      {f.clase === 'titulo'
                        ? <td colSpan={2}>{f.etiqueta.trim()}</td>
                        : <><td className={f.etiqueta.startsWith('  ') ? 'eig-sangria' : ''}>{f.etiqueta.trim()}</td><td className="num">{m2(f.vals[j])}</td></>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}
    </div>
  );
}

// Monto con los centavos un poco más pequeños (ocupa menos ancho).
const m2 = (v) => {
  if (v == null || v === '') return '—';
  const [ent, cts] = nf.format(Number(v)).split('.');
  return <>{ent}<span className="eig-cts">.{cts}</span></>;
};
const soloMes = (per) => { const t = MESES[Number(per.split('-')[1]) - 1]; return t.charAt(0).toUpperCase() + t.slice(1); };

function VistaPorMeses({ data, totalGastos, totalGrupo, detalle }) {
  const P = data.periodos;
  const n = m2;
  const etiquetaMes = soloMes;
  const cuentas = data.cuentas || [];
  const finalDe = (c, p) => data.efectivoFinal[c.id]?.[p];
  const inicioDe = (c) => data.efectivoInicial[c.id]?.[P[0]];
  const suma = (fn) => cuentas.reduce((a, c) => a + (Number(fn(c)) || 0), 0);
  const hay = (fn) => cuentas.some((c) => fn(c) != null);
  const ingreso = (p) => Number(data.ingresos?.[p]) || 0;
  const tot = (fn) => P.reduce((a, p) => a + fn(p), 0);
  const conGastos = GRUPOS.filter((g) => data.gastos?.[g.clave]);
  const ultimo = (c) => { for (let i = P.length - 1; i >= 0; i--) { const v = finalDe(c, P[i]); if (v != null) return v; } return null; };

  return (
    <div className="eig-meses">
      {cuentas.length > 0 && (
        <section className="card eig-bloque">
          <h3>🏦 Saldo en los bancos · {P[0].slice(0, 4)}</h3>
          <p className="eig-nota">Lo que había en cada cuenta al cierre de cada mes.</p>
          <table className="eig-mini">
            <thead>
              <tr>
                <th>Mes</th>
                {cuentas.map((c) => <th key={c.id}>{c.nombre}{c.numero ? <small>…{String(c.numero).slice(-4)}</small> : null}</th>)}
                {cuentas.length > 1 && <th>Total</th>}
              </tr>
            </thead>
            <tbody>
              <tr className="eig-inicio">
                <td>Inicio</td>
                {cuentas.map((c) => <td key={c.id}>{n(inicioDe(c))}</td>)}
                {cuentas.length > 1 && <td className="eig-tot">{hay(inicioDe) ? n(suma(inicioDe)) : '—'}</td>}
              </tr>
              {P.map((p) => (
                <tr key={p}>
                  <td>{etiquetaMes(p)}</td>
                  {cuentas.map((c) => <td key={c.id}>{n(finalDe(c, p))}</td>)}
                  {cuentas.length > 1 && <td className="eig-tot">{hay((c) => finalDe(c, p)) ? n(suma((c) => finalDe(c, p))) : '—'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="card eig-bloque">
        <h3>💵 Ingresos y gastos · {P[0].slice(0, 4)}</h3>
        <p className="eig-nota">Resultado = ingresos − gastos del mes. En rojo, los meses que se gastó más de lo que entró.</p>
        <table className="eig-mini">
          <thead>
            <tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Resultado</th></tr>
          </thead>
          <tbody>
            {P.map((p) => {
              const r = ingreso(p) - totalGastos(p);
              return (
                <tr key={p}>
                  <td>{etiquetaMes(p)}</td>
                  <td>{n(ingreso(p))}</td>
                  <td>{n(totalGastos(p))}</td>
                  <td className={r < 0 ? 'eig-neg' : ''}>{n(r)}</td>
                </tr>
              );
            })}
            <tr className="eig-total">
              <td>Total</td>
              <td>{n(tot(ingreso))}</td>
              <td>{n(tot(totalGastos))}</td>
              <td className={tot((p) => ingreso(p) - totalGastos(p)) < 0 ? 'eig-neg' : ''}>{n(tot((p) => ingreso(p) - totalGastos(p)))}</td>
            </tr>
          </tbody>
        </table>
      </section>

      {detalle && conGastos.length > 0 && (
        <section className="card eig-bloque">
          <h3>🧾 Gastos por tipo</h3>
          <table className="eig-mini">
            <thead>
              <tr><th>Mes</th>{conGastos.map((g) => <th key={g.clave}>{g.etiqueta.replace('Gastos de ', '').replace('Gastos ', '')}</th>)}</tr>
            </thead>
            <tbody>
              {P.map((p) => (
                <tr key={p}><td>{etiquetaMes(p)}</td>{conGastos.map((g) => <td key={g.clave}>{n(totalGrupo(g.clave, p))}</td>)}</tr>
              ))}
            </tbody>
          </table>
          <p className="eig-nota">El detalle de cada concepto está en «📊 Tabla completa».</p>
        </section>
      )}
      {cuentas.length > 0 && (
        <p className="eig-nota">Último saldo registrado: {cuentas.map((c, i) => <span key={c.id}>{i ? ' · ' : ''}{c.nombre} {nf.format(Number(ultimo(c)) || 0)}</span>)}</p>
      )}
    </div>
  );
}
