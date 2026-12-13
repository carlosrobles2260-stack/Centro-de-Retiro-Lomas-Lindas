import { useEffect, useRef, useState, useCallback } from 'react';
import { api } from '../lib/api.js';
import { revisarDocumento } from '../lib/documento.js';

// Pantalla del portón: escanea el QR (pase dinámico) y abre el brazo del carril.
// - Entrada / Salida: las opera el guardia.
// - Propietarios: carril de autoservicio (solo residentes).
// Pensada para correr en el teléfono del guardia o en una tablet fija en el carril.

const CARRILES = [
  { id: 'entrada', label: 'Entrada' },
  { id: 'salida', label: 'Salida' },
  { id: 'propietarios', label: 'Propietarios' },
];
const COOLDOWN_OK = 8000;   // tras abrir, ignora lecturas unos segundos (evita doble conteo)
const COOLDOWN_ERR = 7000; // el aviso dice qué hacer: tiempo para leerlo (o tocar para cerrar)

export default function Porton() {
  const [carril, setCarril] = useState(() => {
    try { return localStorage.getItem('porton_carril') || 'entrada'; } catch { return 'entrada'; }
  });
  const [resultado, setResultado] = useState(null); // { tipo:'ok'|'err', nombre, linea, extra }
  const [camError, setCamError] = useState(null);
  const [activo, setActivo] = useState(true);

  const carrilRef = useRef(carril);
  const activoRef = useRef(activo);
  const bloqueadoRef = useRef(false);
  const scannerRef = useRef(null);
  const temporizadorRef = useRef(null);
  const contId = useRef('porton-qr-' + Math.random().toString(36).slice(2));

  // Entrada de un invitado: el guardia cuenta los acompañantes y anota la placa.
  const [entraron, setEntraron] = useState(0);
  const [placa, setPlaca] = useState('');
  const [aPie, setAPie] = useState(false);
  // Cédula (recomendada): verificar la registrada, o escribirla si no la tiene.
  const [cedula, setCedula] = useState('');
  const [esPasaporte, setEsPasaporte] = useState(false);
  const [cedVerificada, setCedVerificada] = useState(false);
  const revCedula = revisarDocumento(cedula, { pasaporte: esPasaporte });
  const [guardando, setGuardando] = useState(false);
  const [errorConf, setErrorConf] = useState(null);
  // «Entró con…»: otros invitados del mismo propietario que vienen en el carro
  // (id → acompañantes) y, al salir, los que entraron con él y salen ahora.
  const [tambien, setTambien] = useState({});
  const [salenCon, setSalenCon] = useState([]);
  const nTambien = Object.keys(tambien).length + Object.values(tambien).reduce((t, n) => t + (Number(n) || 0), 0);
  function alternarTambien(p) {
    setTambien((t) => {
      const n = { ...t };
      if (p.id in n) delete n[p.id]; else n[p.id] = 0;
      return n;
    });
  }
  async function confirmarEntrada() {
    const c = resultado?.confirmar;
    if (!c) return;
    const limpia = placa.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!aPie && limpia.length < 4) { setErrorConf('Escribe la placa del vehículo o marca «Llegó a pie».'); return; }
    if (!c.documento && !revCedula.vacio && revCedula.error) { setErrorConf(revCedula.error); return; }
    setGuardando(true); setErrorConf(null);
    try {
      const cuerpo = aPie ? { a_pie: true } : { placa: limpia };
      if (c.max > 0) cuerpo.acompanantes = entraron;
      if (Object.keys(tambien).length) cuerpo.tambien = Object.entries(tambien).map(([id, n]) => ({ id: Number(id), acompanantes: n }));
      if (c.documento) cuerpo.documento_verificado = cedVerificada;
      else if (!revCedula.vacio) { cuerpo.documento = revCedula.valor; if (esPasaporte) cuerpo.documento_tipo = 'pasaporte'; }
      const conCedula = c.documento ? cedVerificada : !revCedula.vacio;
      const resp = await api.patch(`/acceso/${c.id}/confirmar-entrada`, cuerpo);
      const conEl = (resp?.tambien || []).filter((t) => !t.error);
      const fallaron = (resp?.tambien || []).filter((t) => t.error);
      const total = entraron + 1 + conEl.reduce((t, x) => t + 1 + (Number(tambien[x.id]) || 0), 0);
      const personas = `${total === 1 ? 'Entró 1 persona' : `Entraron ${total} personas`}${entraron ? ` (${resultado.nombre} + ${entraron})` : ''}`
        + (conEl.length ? ` · con él: ${conEl.map((x) => x.nombre).join(', ')}` : '')
        + (fallaron.length ? ` · ⚠ ${fallaron.map((x) => x.error).join(' ')}` : '');
      const ced = conCedula ? '🪪 cédula verificada' : '🪪 sin cédula';
      setResultado((r) => ({ ...r, confirmar: null, extra: `${personas} · ${aPie ? 'a pie' : `🚗 ${limpia}`} · ${ced}` }));
      setTimeout(() => { bloqueadoRef.current = false; setResultado(null); }, fallaron.length ? 6000 : 2500);
    } catch (e) {
      setErrorConf(e.message);
    } finally { setGuardando(false); }
  }

  // Salida de un invitado con acompañantes dentro: el guardia confirma cuántos
  // salen con él. Los que se quedan siguen contando como «dentro».
  const [salen, setSalen] = useState(0);
  async function confirmarSalida() {
    const sal = resultado?.salida;
    if (!sal) return;
    setGuardando(true); setErrorConf(null);
    try {
      const r = await api.patch(`/acceso/${sal.id}/confirmar-salida`, { acompanantes: salen, tambien: salenCon });
      const conEl = r.salieron_con || [];
      const total = salen + 1 + conEl.length;
      const texto = `${total === 1 ? 'Salió 1 persona' : `Salieron ${total} personas`}${salen ? ` (${resultado.nombre} + ${salen})` : ''}`
        + (conEl.length ? ` · con él: ${conEl.join(', ')}` : '')
        + (r.quedan ? ` · ${r.quedan} acompañante${r.quedan === 1 ? '' : 's'} sigue${r.quedan === 1 ? '' : 'n'} dentro` : '');
      setResultado((x) => ({ ...x, salida: null, extra: texto }));
      setTimeout(() => { bloqueadoRef.current = false; setResultado(null); }, 3000);
    } catch (e) {
      setErrorConf(e.message);
    } finally { setGuardando(false); }
  }

  useEffect(() => { carrilRef.current = carril; try { localStorage.setItem('porton_carril', carril); } catch {} }, [carril]);
  useEffect(() => { activoRef.current = activo; }, [activo]);

  const procesar = useCallback(async (texto) => {
    if (bloqueadoRef.current || !activoRef.current || !texto) return;
    bloqueadoRef.current = true;
    let espera = COOLDOWN_ERR;
    try {
      const esProp = carrilRef.current === 'propietarios';
      const r = await api.post('/acceso/registrar', { token: texto, punto: carrilRef.current, solo_residentes: esProp });
      espera = COOLDOWN_OK;
      const max = Number(r.acompanantes_autorizados) || 0;
      // Salida sin acompañantes dentro: igual se muestra la cédula para compararla.
      const cedulaSalida = r.direccion === 'salida' && !r.confirmar_salida && r.documento_registrado
        ? `🪪 Compara la cédula: ${r.documento_registrado}` : '';
      setResultado({
        tipo: 'ok',
        nombre: r.sujeto?.nombre || 'Acceso autorizado',
        linea: r.direccion === 'entrada' ? '✓ ENTRADA' : '✓ SALIDA',
        extra: [r.sujeto?.propiedad, cedulaSalida].filter(Boolean).join(' · '),
        foto: r.sujeto?.foto || null,
        dependientes: r.sujeto?.dependientes || [],
        bloqueoDoc: !!r.bloqueo_documento,
        // Trabajador (o dependiente adulto) sin cédula: aviso antes de la fecha del bloqueo.
        avisoDoc: r.aviso_documento || null,
        // Invitado que entra: el guardia confirma acompañantes y placa.
        confirmar: r.confirmar_entrada ? { id: r.acceso_id, max, declarada: r.placa_declarada || null, documento: r.documento_registrado || null, reingreso: r.reingreso || null, pendientes: r.pendientes_anfitrion || [] } : null,
        salida: r.confirmar_salida ? { id: r.acceso_id, max: Number(r.acompanantes_dentro) || 0, documento: r.documento_registrado || null, conEl: r.salen_con || [] } : null,
      });
      setEntraron(max);
      setSalen(Number(r.acompanantes_dentro) || 0);
      setTambien({});
      // Los que entraron en su carro: por defecto salen con él (se desmarca a quien se quede).
      setSalenCon((r.salen_con || []).map((x) => x.id));
      setPlaca(r.placa_declarada || '');
      setAPie(false);
      setCedula(''); setEsPasaporte(false); setCedVerificada(false);
      setErrorConf(null);
      if (r.confirmar_entrada || r.confirmar_salida) return; // la pantalla queda abierta hasta que confirme
    } catch (e) {
      setResultado({ tipo: 'err', nombre: 'No autorizado', linea: '✕', extra: e.message || 'Pase no válido', cerrable: true });
    }
    clearTimeout(temporizadorRef.current);
    temporizadorRef.current = setTimeout(() => { bloqueadoRef.current = false; setResultado(null); }, espera);
  }, []);

  // Inicia la cámara una sola vez y escanea en continuo.
  useEffect(() => {
    let detenido = false;
    import('html5-qrcode')
      .then(({ Html5Qrcode }) => {
        if (detenido) return;
        const instancia = new Html5Qrcode(contId.current);
        scannerRef.current = instancia;
        return instancia.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 260, height: 260 } },
          (texto) => procesar(texto.trim()),
          () => {} // errores por frame: se ignoran
        );
      })
      .catch((e) => setCamError(mensajeCamara(e)));
    return () => {
      detenido = true;
      try { scannerRef.current?.stop().catch(() => {}); } catch { /* ya estaba detenido */ }
    };
  }, [procesar]);

  const esProp = carril === 'propietarios';

  return (
    <div style={{ maxWidth: 560, margin: '0 auto' }}>
      <div className="barra">
        <div>
          <h2 style={{ marginBottom: 2 }}>Portón</h2>
          <p className="descripcion" style={{ margin: 0 }}>Escanea el QR del pase para abrir el brazo.</p>
        </div>
      </div>

      {/* Selector de carril */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        {CARRILES.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCarril(c.id)}
            className={carril === c.id ? '' : 'secundario'}
            style={{ flex: 1, padding: '12px 8px', fontSize: 16, fontWeight: 700 }}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div style={{ textAlign: 'center', marginBottom: 10 }}>
        {esProp
          ? <span className="badge" style={{ background: '#1d4ed8', color: '#fff' }}>Autoservicio · solo residentes</span>
          : <span className="badge gris">Operado por el guardia</span>}
      </div>

      {/* Cámara + superposición de resultado */}
      <div style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', background: '#000', minHeight: 320 }}>
        <div id={contId.current} style={{ width: '100%', minHeight: 320 }} />
        {camError && <p className="error" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 16, textAlign: 'center' }}>{camError}</p>}

        {resultado && (
          <div onClick={resultado.cerrable ? () => { clearTimeout(temporizadorRef.current); bloqueadoRef.current = false; setResultado(null); } : undefined} style={{
            // Al confirmar la entrada de un invitado (acompañantes y placa) ocupa
            // toda la pantalla del celular: así se ven el campo y el botón sin
            // tener que desplazarse dentro del recuadro de la cámara.
            position: (resultado.confirmar || resultado.salida) ? 'fixed' : 'absolute', inset: 0, zIndex: (resultado.confirmar || resultado.salida) ? 2000 : 'auto',
            display: 'flex', flexDirection: 'column', textAlign: 'center', overflowY: 'auto',
            background: resultado.tipo === 'ok' ? ((resultado.confirmar || resultado.salida) ? 'rgb(16,122,54)' : 'rgba(16,122,54,0.94)') : 'rgba(176,32,32,0.94)', color: '#fff', padding: 20,
          }}>
            <div style={{ margin: 'auto 0', width: '100%', maxWidth: 520, alignSelf: 'center' }}>
              {resultado.foto && (
                <img src={resultado.foto} alt="" style={{ width: 130, height: 130, objectFit: 'cover', borderRadius: '50%', border: '4px solid #fff', marginBottom: 12 }} />
              )}
              <div style={{ fontSize: 54, fontWeight: 800, lineHeight: 1 }}>{resultado.linea}</div>
              <div style={{ fontSize: 26, fontWeight: 700, marginTop: 10 }}>{resultado.nombre}</div>
              {resultado.extra && <div style={{ fontSize: 18, opacity: 0.9, marginTop: 6 }}>{resultado.extra}</div>}
              {resultado.cerrable && <div style={{ fontSize: 14, opacity: 0.8, marginTop: 12 }}>Toca para escanear otro</div>}
              {resultado.confirmar && (
                <div className="porton-acomp">
                  {resultado.confirmar.reingreso && (() => {
                    const ri = resultado.confirmar.reingreso;
                    const max = resultado.confirmar.max;
                    return (
                      <div className="porton-reingreso" role="alert">
                        ⚠ <b>Vuelve a entrar.</b> Ya entró hoy a las {ri.entro_a} con {ri.acompanantes_antes} acompañante{ri.acompanantes_antes === 1 ? '' : 's'}
                        {ri.salio_a ? ` y salió a las ${ri.salio_a}` : ''}{(ri.salio_a || ri.entro_a || '').endsWith('.') ? '' : '.'} Compara que sean las mismas personas.
                        {ri.quedan_dentro > 0 && (
                          <> {ri.quedan_dentro} de sus acompañantes siguen dentro: {max > 0 ? `solo pueden entrar ${max} más con él/ella.` : 'no puede entrar con más acompañantes.'}</>
                        )}
                      </div>
                    );
                  })()}
                  {resultado.confirmar.max > 0 && (
                    <>
                      <div className="porton-acomp-titulo">+ {resultado.confirmar.max} acompañante{resultado.confirmar.max === 1 ? '' : 's'} autorizado{resultado.confirmar.max === 1 ? '' : 's'}</div>
                      <div className="porton-acomp-pregunta">¿Cuántos entran con él/ella?</div>
                      <div className="porton-acomp-contador">
                        <button type="button" aria-label="Uno menos" onClick={() => setEntraron((n) => Math.max(0, n - 1))} disabled={entraron <= 0}>−</button>
                        <span>{entraron}</span>
                        <button type="button" aria-label="Uno más" onClick={() => setEntraron((n) => Math.min(resultado.confirmar.max, n + 1))} disabled={entraron >= resultado.confirmar.max}>+</button>
                      </div>
                      {entraron >= resultado.confirmar.max && <div className="porton-acomp-nota">{resultado.confirmar.reingreso?.quedan_dentro > 0 ? 'Es lo que queda del cupo: los demás siguen dentro.' : 'Es el máximo que autorizó el propietario.'}</div>}
                    </>
                  )}
                  {resultado.confirmar.pendientes.length > 0 && (
                    <div className="porton-tambien">
                      <div className="porton-acomp-pregunta">👥 ¿Vienen en el carro otros invitados del mismo propietario?</div>
                      <div className="porton-tambien-nota">Toca a cada uno que viene. Tienen su propia invitación: no los cuentes arriba como acompañantes.</div>
                      <div className="porton-tambien-lista">
                        {resultado.confirmar.pendientes.map((p) => {
                          const sel = p.id in tambien;
                          return (
                            <div key={p.id} className={`porton-tambien-item ${sel ? 'sel' : ''}`}>
                              <button type="button" onClick={() => alternarTambien(p)} aria-pressed={sel}>
                                {sel ? '☑' : '☐'} {p.nombre}{p.acompanantes > 0 ? ` (+${p.acompanantes})` : ''}
                              </button>
                              {sel && p.acompanantes > 0 && (
                                <div className="porton-tambien-cont">
                                  <span>Con ella/él:</span>
                                  <button type="button" aria-label="Uno menos" onClick={() => setTambien((t) => ({ ...t, [p.id]: Math.max(0, (t[p.id] || 0) - 1) }))} disabled={!tambien[p.id]}>−</button>
                                  <b>{tambien[p.id] || 0}</b>
                                  <button type="button" aria-label="Uno más" onClick={() => setTambien((t) => ({ ...t, [p.id]: Math.min(p.acompanantes, (t[p.id] || 0) + 1) }))} disabled={(tambien[p.id] || 0) >= p.acompanantes}>+</button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div className="porton-placa">
                    <div className="porton-placa-titulo">🚗 {resultado.confirmar.declarada ? <>Placa declarada: <b>{resultado.confirmar.declarada}</b></> : 'El propietario no indicó placa'}</div>
                    <label className="porton-placa-pregunta" htmlFor="porton-placa">Placa del vehículo en que llegó</label>
                    <input
                      id="porton-placa" className="porton-placa-input" value={aPie ? '' : placa} disabled={aPie}
                      onChange={(e) => setPlaca(e.target.value.toUpperCase())} placeholder={aPie ? 'Llegó a pie' : 'Ej.: A123456'}
                      autoCapitalize="characters" autoComplete="off" maxLength={12}
                    />
                    {!aPie && resultado.confirmar.declarada && placa && placa.replace(/[^A-Z0-9]/gi, '').toUpperCase() !== resultado.confirmar.declarada && (
                      <div className="porton-placa-aviso">⚠ Distinta a la declarada ({resultado.confirmar.declarada})</div>
                    )}
                    <label className="porton-placa-pie"><input type="checkbox" checked={aPie} onChange={(e) => setAPie(e.target.checked)} /> Llegó a pie (sin vehículo)</label>
                  </div>
                  <div className="porton-placa">
                    {resultado.confirmar.documento ? (
                      <>
                        <div className="porton-placa-titulo">🪪 Cédula registrada: <b>{resultado.confirmar.documento}</b></div>
                        <div className="porton-cedula-nota">Pídele el documento y compara los últimos dígitos.</div>
                        <label className="porton-placa-pie"><input type="checkbox" checked={cedVerificada} onChange={(e) => setCedVerificada(e.target.checked)} /> Verifiqué la cédula: coincide</label>
                      </>
                    ) : (
                      <>
                        <label className="porton-placa-pregunta" htmlFor="porton-cedula">🪪 {esPasaporte ? 'Pasaporte' : 'Cédula'} del invitado <span className="porton-recomendado">(recomendado)</span></label>
                        <input
                          id="porton-cedula" className="porton-placa-input porton-cedula-input" value={cedula}
                          onChange={(e) => setCedula(e.target.value)} placeholder={esPasaporte ? 'Ej.: AB1234567' : '000-0000000-0'}
                          inputMode={esPasaporte ? 'text' : 'numeric'} autoCapitalize="characters" autoComplete="off" maxLength={20}
                        />
                        {!revCedula.vacio && (revCedula.error || revCedula.aviso
                          ? <div className="porton-placa-aviso">⚠ {revCedula.error || revCedula.aviso}</div>
                          : <div className="porton-cedula-ok">✓ {revCedula.valor}</div>)}
                        <button type="button" className="porton-cedula-cambio" onClick={() => { setEsPasaporte((x) => !x); setCedula(''); }}>
                          {esPasaporte ? 'Es cédula dominicana' : '¿Extranjero? Escribir pasaporte'}
                        </button>
                        <div className="porton-cedula-nota">No tiene cédula registrada. Si no la trae, puedes continuar sin ella.</div>
                      </>
                    )}
                  </div>
                  {errorConf && <div className="porton-placa-error">{errorConf}</div>}
                  <button type="button" className="porton-acomp-ok" onClick={confirmarEntrada} disabled={guardando}>
                    {guardando ? 'Guardando…' : (entraron + nTambien === 0 ? 'Confirmar: entra 1 persona' : `Confirmar: entran ${entraron + 1 + nTambien} personas`)}
                  </button>
                </div>
              )}
              {resultado.salida && (
                <div className="porton-acomp">
                  {resultado.salida.max > 0 && (
                    <>
                      <div className="porton-acomp-titulo">Tiene {resultado.salida.max} acompañante{resultado.salida.max === 1 ? '' : 's'} dentro</div>
                      <div className="porton-acomp-pregunta">¿Cuántos salen con él/ella?</div>
                      <div className="porton-acomp-contador">
                        <button type="button" aria-label="Uno menos" onClick={() => setSalen((n) => Math.max(0, n - 1))} disabled={salen <= 0}>−</button>
                        <span>{salen}</span>
                        <button type="button" aria-label="Uno más" onClick={() => setSalen((n) => Math.min(resultado.salida.max, n + 1))} disabled={salen >= resultado.salida.max}>+</button>
                      </div>
                    </>
                  )}
                  {resultado.salida.conEl.length > 0 && (
                    <div className="porton-tambien">
                      <div className="porton-acomp-pregunta">👥 Entraron en su carro: ¿salen también?</div>
                      <div className="porton-tambien-nota">Desmarca a quien se quede dentro.</div>
                      <div className="porton-tambien-lista">
                        {resultado.salida.conEl.map((p) => {
                          const sel = salenCon.includes(p.id);
                          return (
                            <div key={p.id} className={`porton-tambien-item ${sel ? 'sel' : ''}`}>
                              <button type="button" aria-pressed={sel} onClick={() => setSalenCon((l) => (sel ? l.filter((x) => x !== p.id) : [...l, p.id]))}>
                                {sel ? '☑' : '☐'} {p.nombre}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {resultado.salida.max > 0 && salen < resultado.salida.max && (
                    <div className="porton-acomp-nota">
                      {resultado.salida.max - salen === 1 ? 'El que se queda sigue' : `Los ${resultado.salida.max - salen} que se quedan siguen`} contando como dentro. {resultado.salida.max - salen === 1 ? 'Cuando salga, márcalo' : 'Cuando salgan, márcalos'} en «Personas dentro» › «Ya salieron».
                    </div>
                  )}
                  {resultado.salida.documento && (
                    <div className="porton-placa">
                      <div className="porton-placa-titulo">🪪 Cédula registrada: <b>{resultado.salida.documento}</b></div>
                      <div className="porton-cedula-nota">Compárala con su documento: así nadie usa una copia del QR para «sacar» al invitado mientras sigue dentro.</div>
                    </div>
                  )}
                  {errorConf && <div className="porton-placa-error">{errorConf}</div>}
                  <button type="button" className="porton-acomp-ok" onClick={confirmarSalida} disabled={guardando}>
                    {guardando ? 'Guardando…' : (salen + salenCon.length === 0 ? 'Confirmar: sale 1 persona' : `Confirmar: salen ${salen + 1 + salenCon.length} personas`)}
                  </button>
                </div>
              )}
              {resultado.dependientes?.length > 0 && (
                <div style={{ fontSize: 16, marginTop: 10, opacity: 0.95 }}>
                  Puede entrar con: {resultado.dependientes.map((d) => d.nombre + (d.parentesco ? ` (${d.parentesco})` : '')
                    + (d.sin_documento ? (resultado.bloqueoDoc ? ' — ⛔ no puede entrar: adulto sin cédula' : ' — ⚠ sin cédula') : '')).join(', ')}
                </div>
              )}
              {resultado.avisoDoc && <div className="porton-placa-aviso" style={{ marginTop: 10 }}>{resultado.avisoDoc}</div>}
            </div>
          </div>
        )}

        {!activo && !resultado && (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: 20 }}>
            Escaneo en pausa
          </div>
        )}
      </div>

      <div className="pie-modal" style={{ justifyContent: 'center', marginTop: 12 }}>
        <button type="button" className="secundario" onClick={() => setActivo((v) => !v)}>
          {activo ? 'Pausar escaneo' : 'Reanudar escaneo'}
        </button>
      </div>

      <p className="descripcion" style={{ textAlign: 'center', marginTop: 8 }}>
        El pase del residente/visitante rota cada pocos segundos y es de un solo uso.
      </p>
    </div>
  );
}

// Texto claro para el guardia cuando la cámara no arranca.
function mensajeCamara(e) {
  const n = e?.name || '';
  const m = String(e?.message || e || '');
  if (n === 'NotAllowedError' || /permission|denied/i.test(m)) return 'El navegador no dio permiso para usar la cámara. Toca el candado de la barra de direcciones, permite la cámara y vuelve a abrir esta pantalla.';
  if (n === 'NotFoundError' || /not ?found|no camera|requested device/i.test(m)) return 'No se encontró una cámara en este equipo.';
  if (n === 'NotReadableError' || /in use|could not start/i.test(m)) return 'La cámara está siendo usada por otra aplicación. Ciérrala y vuelve a intentar.';
  if (!window.isSecureContext) return 'La cámara solo funciona con conexión segura (https).';
  return 'No se pudo iniciar la cámara' + (m && m !== 'undefined' ? `: ${m}` : '. Revisa el permiso de cámara del navegador.');
}
