// «📤 Importar balance» (31-dic-2026): la oficina sube su Excel «LISTADO PARA
// COBRO» y la app pone al día la deuda de cada propietario. El Excel se lee
// aquí, en el navegador; al servidor solo van carnet, balance, tipo, último mes
// pagado y recibo. Primero se ve qué cambiaría y, al confirmar, se aplica.
// Ver server/src/balanceExcel.js.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { dinero } from '../lib/format.jsx';

const MESES = { ENERO: 1, FEBRERO: 2, MARZO: 3, ABRIL: 4, MAYO: 5, JUNIO: 6, JULIO: 7, AGOSTO: 8, SEPTIEMBRE: 9, SETIEMBRE: 9, OCTUBRE: 10, NOVIEMBRE: 11, DICIEMBRE: 12 };
const sinAcentos = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
const dosDig = (n) => String(n).padStart(2, '0');
const fechaLarga = (f) => (f ? new Date(`${f}T12:00:00Z`).toLocaleDateString('es-DO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');

// «31 DE DICIEMBRE 2026» (o una fecha de Excel) → «2026-12-31».
function leerFecha(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return `${v.getFullYear()}-${dosDig(v.getMonth() + 1)}-${dosDig(v.getDate())}`;
  const m = sinAcentos(v).match(/(\d{1,2})\s*(?:DE\s+)?([A-Z]+)\s*(?:DE\s+|DEL\s+)?(\d{4})/);
  if (!m || !MESES[m[2]]) return null;
  return `${m[3]}-${dosDig(MESES[m[2]])}-${dosDig(m[1])}`;
}
const carnetDe = (v) => {
  if (typeof v === 'number' && Number.isInteger(v)) return String(v);
  const s = String(v ?? '').trim();
  return /^\d{1,6}$/.test(s) ? s : null;
};

// Busca en cada hoja la cabecera CARNET … BALANCE y lee sus filas.
function leerHojas(XLSX, wb) {
  const hojas = [];
  for (const nombre of wb.SheetNames) {
    const filas = XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, raw: true, defval: null });
    const iCab = filas.findIndex((f) => f.some((c) => sinAcentos(c) === 'CARNET') && f.some((c) => sinAcentos(c).startsWith('BALANCE')));
    if (iCab < 0) continue;
    const cab = filas[iCab].map(sinAcentos);
    const col = {
      carnet: cab.indexOf('CARNET'),
      balance: cab.findIndex((c) => c.startsWith('BALANCE')),
      ult: cab.findIndex((c) => c.startsWith('ULT')),
      recibo: cab.findIndex((c) => c.startsWith('RECIBO')),
    };
    // Fecha del balance: el texto «BALANCE AL …» de arriba.
    let fecha = null;
    for (const f of filas.slice(0, iCab)) {
      const i = f.findIndex((c) => sinAcentos(c).includes('BALANCE AL'));
      if (i < 0) continue;
      fecha = leerFecha(sinAcentos(f[i]).replace(/.*BALANCE AL/, '')) || f.slice(i + 1).map(leerFecha).find(Boolean) || null;
      if (fecha) break;
    }
    // La columna de CASA / SOLAR no tiene cabecera: la que más los tiene.
    const datos = filas.slice(iCab + 1);
    let colTipo = -1, mejor = 0;
    const ancho = Math.max(...datos.slice(0, 200).map((f) => f.length), 0);
    for (let j = 0; j < ancho; j++) {
      const n = datos.filter((f) => ['CASA', 'SOLAR'].includes(sinAcentos(f[j]))).length;
      if (n > mejor) { mejor = n; colTipo = j; }
    }
    const buenas = [], revisar = [];
    for (const f of datos) {
      const carnet = carnetDe(f[col.carnet]);
      if (!carnet) continue;
      const b = f[col.balance];
      let balance;
      if (b === null || b === '') balance = 0;
      else if (typeof b === 'number') balance = b;
      else { const t = Number(String(b).replace(/[,\sRD$]/g, '')); balance = Number.isFinite(t) && String(b).trim() !== '.' ? t : null; }
      if (balance === null || balance < 0) { revisar.push({ carnet, valor: String(b) }); continue; }
      const t = colTipo >= 0 ? sinAcentos(f[colTipo]) : '';
      const u = col.ult >= 0 ? f[col.ult] : null;
      const r = col.recibo >= 0 ? String(f[col.recibo] ?? '').trim() : '';
      buenas.push({
        carnet, balance,
        tipo: t === 'CASA' ? 'edificado' : t === 'SOLAR' ? 'solar' : null,
        ultimo_mes: u instanceof Date && !Number.isNaN(u.getTime()) ? `${u.getFullYear()}-${dosDig(u.getMonth() + 1)}` : null,
        recibo: /^\d{1,8}$/.test(r) ? r : null,
      });
    }
    if (buenas.length) hojas.push({ nombre, fecha, filas: buenas, revisar });
  }
  // La más útil primero: la de fecha más reciente y, si empatan, la más larga.
  hojas.sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')) || b.filas.length - a.filas.length);
  return hojas;
}

export default function ImportarBalance({ onCerrar }) {
  const [hojas, setHojas] = useState([]);
  const [hoja, setHoja] = useState(0);
  const [fecha, setFecha] = useState('');
  const [previa, setPrevia] = useState(null);
  const [hecho, setHecho] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(null);
  const [archivo, setArchivo] = useState('');
  const actual = hojas[hoja];

  async function elegirArchivo(e) {
    const elegido = e.target.files?.[0];
    if (!elegido) return;
    setArchivo(elegido.name);
    setError(null); setPrevia(null); setHecho(null); setHojas([]);
    setOcupado(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await elegido.arrayBuffer(), { cellDates: true });
      const encontradas = leerHojas(XLSX, wb);
      if (!encontradas.length) throw new Error('No encontré en ese Excel una hoja con las columnas CARNET y BALANCE. Sube el «LISTADO PARA COBRO» de la oficina.');
      setHojas(encontradas); setHoja(0); setFecha(encontradas[0].fecha || '');
    } catch (err) {
      setError(err.message?.startsWith('No encontré') ? err.message : 'No se pudo leer ese archivo. Revisa que sea el Excel (.xlsx) de la oficina y vuelve a intentarlo.');
    } finally { setOcupado(false); }
  }

  function cambiarHoja(i) { setHoja(i); setFecha(hojas[i].fecha || ''); setPrevia(null); }

  async function enviar(aplicar) {
    if (!fecha) { setError('Elige la fecha del balance (la que dice el Excel arriba: «BALANCE AL …»).'); return; }
    setOcupado(true); setError(null);
    try {
      const r = await api.post('/propietarios/importar-balance', { fecha, filas: actual.filas, aplicar });
      if (aplicar) { setHecho(r); setPrevia(null); } else setPrevia(r);
    } catch (err) { setError(err.message); } finally { setOcupado(false); }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <div className="modal ea-modal" onClick={(e) => e.stopPropagation()}>
        <h3>📤 Importar el balance desde el Excel de la oficina</h3>
        <p className="descripcion">
          Sube el «LISTADO PARA COBRO». Por cada carnet, su deuda queda igual al balance del Excel (con sus cuotas hasta esa fecha).
          Primero verás qué va a cambiar; nada se guarda hasta que toques «Aplicar». No se manda ningún aviso a los propietarios.
        </p>
        {error && <p className="error">{error}</p>}

        {hecho ? (
          <>
            <p className="ok-msg">✓ Listo. Balance al {fechaLarga(hecho.fecha)}: {hecho.cambios.length} propietario(s) actualizado(s){hecho.tipos.length ? `, ${hecho.tipos.length} tipo(s) de propiedad corregido(s)` : ''}. {hecho.iguales} ya estaban al día.</p>
            {hecho.sin_ficha.length > 0 && <p className="nota-chica">Sin ficha en la app (no se cargaron): carnets {hecho.sin_ficha.join(', ')}. Créalos en «+ Nuevo propietario» y vuelve a importar.</p>}
            <div className="ea-acciones"><button onClick={onCerrar}>Cerrar</button></div>
          </>
        ) : (
          <>
            <div className="campo">
              <label>📄 Excel de la oficina (.xlsx){archivo ? ` · ${archivo}` : ''}</label>
              <input type="file" accept=".xlsx,.xls" onChange={elegirArchivo} disabled={ocupado} />
              {ocupado && !hojas.length && <p className="nota-chica">Leyendo el Excel…</p>}
            </div>

            {actual && (
              <div style={{ marginTop: 10 }}>
                {hojas.length > 1 && (
                  <div className="campo"><label>Hoja del Excel</label>
                    <select value={hoja} onChange={(e) => cambiarHoja(Number(e.target.value))}>
                      {hojas.map((h, i) => <option key={h.nombre} value={i}>{h.nombre} · {h.filas.length} carnets{h.fecha ? ` · balance al ${fechaLarga(h.fecha)}` : ''}</option>)}
                    </select>
                  </div>
                )}
                <div className="campo"><label>Fecha del balance</label>
                  <input type="date" value={fecha} onChange={(e) => { setFecha(e.target.value); setPrevia(null); }} />
                </div>
                <p className="nota-chica">
                  {actual.filas.length} carnets · {actual.filas.filter((f) => f.balance > 0).length} con deuda · total {dinero(actual.filas.reduce((s, f) => s + f.balance, 0))}.
                  {actual.revisar.length > 0 && ` No se cargan (su balance no es un número): carnet ${actual.revisar.map((r) => `${r.carnet} («${r.valor}»)`).join(', ')}.`}
                </p>
                {!previa && <div className="ea-acciones"><button onClick={() => enviar(false)} disabled={ocupado}>{ocupado ? 'Revisando…' : '🔍 Ver qué cambia'}</button><button className="secundario" onClick={onCerrar}>Cancelar</button></div>}
              </div>
            )}

            {previa && (
              <div style={{ marginTop: 10 }}>
                <p><strong>{previa.cambios.length}</strong> propietario(s) cambian · <strong>{previa.iguales}</strong> ya están igual{previa.tipos.length ? ` · ${previa.tipos.length} tipo(s) de propiedad se corrigen` : ''}.</p>
                {previa.cambios.length > 0 && (
                  <div className="tabla-wrap" style={{ maxHeight: 260, overflow: 'auto' }}>
                    <table className="tabla-resp">
                      <thead><tr><th>Carnet</th><th>Propietario</th><th>Debe ahora en la app</th><th>Según el Excel</th></tr></thead>
                      <tbody>
                        {previa.cambios.map((c) => (
                          <tr key={c.carnet}>
                            <td data-label="Carnet">{c.carnet}</td>
                            <td data-label="Propietario">{c.nombre}</td>
                            <td data-label="Debe ahora">{dinero(c.antes)}</td>
                            <td data-label="Según el Excel"><strong>{c.ahora > 0 ? dinero(c.ahora) : '✅ Al día'}</strong></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {previa.sin_ficha.length > 0 && <p className="nota-chica">Sin ficha en la app (no se cargarán): carnets {previa.sin_ficha.join(', ')}.</p>}
                <div className="ea-acciones">
                  <button onClick={() => enviar(true)} disabled={ocupado || (!previa.cambios.length && !previa.tipos.length)}>{ocupado ? 'Aplicando…' : `✅ Aplicar ${previa.cambios.length + previa.tipos.length ? '' : '(no hay cambios)'}`}</button>
                  <button className="secundario" onClick={onCerrar}>Cancelar</button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
