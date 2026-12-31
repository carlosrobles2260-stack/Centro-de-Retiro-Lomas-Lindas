import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import DatosAcceso from '../components/DatosAcceso.jsx';
import CrudModule from '../components/CrudModule.jsx';
import { Badge, nombreConAlias, fechaHoraServidor } from '../lib/format.jsx';

// Cuentas institucionales de la Directiva (una por cargo, rol fijo). El
// usuario es el del cargo, no un correo personal. Ver server/src/cargosDirectiva.js.
const CARGOS = [
  { clave: 'presidencia', titulo: 'Presidencia' },
  { clave: 'vicepresidencia', titulo: 'Vicepresidencia' },
  { clave: 'secretaria', titulo: 'Secretaría' },
  { clave: 'tesoreria', titulo: 'Tesorería' },
  { clave: 'vocal1', titulo: 'Vocal 1' },
  { clave: 'vocal2', titulo: 'Vocal 2' },
  { clave: 'vocal3', titulo: 'Vocal 3' },
];
const tituloCargo = (clave) => CARGOS.find((c) => c.clave === clave)?.titulo || clave;

// Relación de una cuenta de propietario con el titular de la propiedad
// (igual que server/src/relacionTitular.js).
const RELACIONES = [
  { valor: 'titular', label: 'Titular (dueño de la propiedad)' },
  { valor: 'copropietario', label: 'Copropietario(a) (también es dueño)' },
  { valor: 'conyuge', label: 'Cónyuge' },
  { valor: 'hijo', label: 'Hijo' },
  { valor: 'hija', label: 'Hija' },
  { valor: 'padre', label: 'Padre' },
  { valor: 'madre', label: 'Madre' },
  { valor: 'otro_familiar', label: 'Otro familiar' },
  { valor: 'apoderado', label: 'Apoderado(a) / representante' },
  { valor: 'administrador', label: 'Administrador(a) de la propiedad' },
];
const etiquetaRelacion = (v) => RELACIONES.find((r) => r.valor === v)?.label.replace(/ \(.*\)$/, '') || '';

const ROLES = [
  { valor: 'admin', label: 'Administrador' },
  { valor: 'supervisor', label: 'Supervisor de seguridad' },
  { valor: 'patrullero', label: 'Patrullero' },
  { valor: 'jefe_garita', label: 'Jefe de garita (vigilante del portón)' },
  { valor: 'administracion', label: 'Administración' },
  { valor: 'presidente', label: 'Presidencia' },
  { valor: 'directiva', label: 'Directiva (consulta)' },
  { valor: 'propietario', label: 'Propietario' },
  { valor: 'inquilino', label: 'Inquilino u ocupante (vive ahí sin ser dueño)' },
];

// Botones para separar la lista: así se encuentra rápido a un empleado,
// a alguien de la Directiva o a un propietario.
const GRUPOS = [
  { valor: 'personal', label: '👮 Personal', incluye: (u) => ['supervisor', 'patrullero', 'jefe_garita', 'seguridad'].includes(u.rol) },
  { valor: 'oficina', label: '🏢 Oficina', incluye: (u) => ['admin', 'administracion'].includes(u.rol) && !u.cargo_directiva },
  { valor: 'directiva', label: '🏛️ Directiva', incluye: (u) => !!u.cargo_directiva || ['presidente', 'directiva'].includes(u.rol) },
  { valor: 'propietarios', label: '🏡 Propietarios e inquilinos', incluye: (u) => ['propietario', 'inquilino'].includes(u.rol) },
];

// Rol según el puesto del empleado (lo que dice su ficha de personal).
function rolDePuesto(puesto) {
  const t = String(puesto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (t.includes('supervisor')) return 'supervisor';
  if (t.includes('patrull')) return 'patrullero';
  if (t.includes('garita') || t.includes('portero') || t.includes('vigilante')) return 'jefe_garita';
  return 'administracion';
}

// Buscador de «Nuevo usuario» (7-dic-2026, pedido de Carlos): las cuentas son
// para propietarios y empleados; se busca a la persona y se llena el formulario
// (nombre, correo, rol, propiedad). Avisa si ya tiene cuenta para no duplicarla.
const CATEGORIAS = [
  { valor: 'todos', label: 'Todos' },
  { valor: 'propietarios', label: '🏡 Propietarios' },
  { valor: 'empleados', label: '👮 Empleados' },
];
function BuscarPersona({ completar }) {
  const [tipo, setTipo] = useState('todos');
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [elegido, setElegido] = useState(null);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setRes(null); return undefined; }
    let vivo = true;
    const espera = setTimeout(() => {
      api.get(`/auth/usuarios/candidatos?tipo=${tipo}&q=${encodeURIComponent(t)}`)
        .then((r) => vivo && setRes(r))
        .catch(() => vivo && setRes([]));
    }, 300);
    return () => { vivo = false; clearTimeout(espera); };
  }, [q, tipo]);

  function elegir(c) {
    if (c.tipo === 'propietario') {
      completar({
        nombre: c.nombre, email: c.email || '', rol: 'propietario', propietario_id: c.id,
        // Si la ficha aún no tiene cuenta del titular, esta es la del dueño.
        relacion_titular: c.cuenta_titular ? '' : 'titular', empleado_id: '',
      });
    } else {
      completar({ nombre: c.nombre, email: c.email || '', rol: rolDePuesto(c.puesto), propietario_id: '', relacion_titular: '', empleado_id: c.id });
    }
    setElegido(c); setRes(null); setQ('');
  }

  const aviso = (c) => {
    if (c.tipo === 'empleado') return c.cuenta ? `Ya tiene cuenta (${c.cuenta_email}): búscala en la lista y usa «🔗 Enlace de acceso».` : '';
    if (c.cuenta_titular) return `Esta propiedad ya tiene la cuenta del titular (${c.cuenta_titular}). Si es el mismo dueño, no crees otra: usa «🔗 Enlace de acceso» en la suya. Si es otra persona (cónyuge, hijo…), escoge su relación abajo.`;
    return '';
  };

  return (
    <div className="buscar-persona">
      <label>🔎 Buscar a la persona (llena el formulario)</label>
      <div className="bp-cats">
        {CATEGORIAS.map((c) => (
          <button key={c.valor} type="button" className={tipo === c.valor ? 'chico' : 'chico secundario'} onClick={() => setTipo(c.valor)}>{c.label}</button>
        ))}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, carnet o cédula…" autoComplete="off" />
      {res && (
        <div className="bp-lista">
          {res.length === 0 && <div className="bp-vacio">No aparece. Revisa cómo está escrito, o llena el formulario a mano. Si es un propietario nuevo, primero créale su ficha en «Propietarios»; si es un empleado, en «Empleados».</div>}
          {res.map((c) => (
            <button key={`${c.tipo}-${c.id}`} type="button" className="bp-item" onClick={() => elegir(c)}>
              <strong>{c.tipo === 'propietario' ? '🏡' : '👮'} {c.nombre}</strong>
              <span>
                {c.tipo === 'propietario'
                  ? [c.carnet ? `Carnet ${c.carnet}` : '', c.propiedad, c.cuentas ? `${c.cuentas} cuenta(s) con acceso` : 'Sin cuenta'].filter(Boolean).join(' · ')
                  : [c.puesto, c.departamento, c.cuenta ? 'Ya tiene cuenta' : 'Sin cuenta'].filter(Boolean).join(' · ')}
              </span>
            </button>
          ))}
        </div>
      )}
      {elegido && (
        <div className={`bp-elegido${aviso(elegido) ? ' alerta' : ''}`}>
          ✓ Datos de {elegido.nombre} puestos abajo.{!elegido.email && ' No tiene correo en su ficha: escríbelo abajo.'}
          {aviso(elegido) && <><br />⚠️ {aviso(elegido)}</>}
        </div>
      )}
    </div>
  );
}

export default function Usuarios() {
  // Ventana con el enlace de primer acceso (al crear o a pedido).
  const [acceso, setAcceso] = useState(null);
  // Cambia tras un traspaso para recargar el listado general.
  const [version, setVersion] = useState(0);

  // Datos de la tarjeta según la cuenta: su rol (y carnet si es residente).
  function conTarjeta(r) {
    if (r.cargo_directiva) {
      // El usuario que escribe es el corto del cargo («presidencia»).
      return {
        ...r,
        email: r.cargo_directiva,
        subtitulo: `${tituloCargo(r.cargo_directiva)} · Cuenta de la Directiva`,
        esPropietario: false,
        cabecera: 'Cuenta de la Directiva',
      };
    }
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
    const extra = [
      r.agregado_al_nucleo ? '👨‍👩‍👧 También quedó en el núcleo familiar de esa propiedad (la garita la reconoce).' : '',
      r.aviso_titular ? textoAvisoTitular(r.aviso_titular) : '',
    ].filter(Boolean).join(' ');
    const completo = extra ? `${aviso} ${extra}` : aviso;
    if (!r.enlace) { alert(`${completo}\n\nContraseña temporal: ${r.temporal}`); return; }
    setAcceso(conTarjeta({ ...r, clave: r.temporal, aviso: completo }));
  }

  // Al editar: si la cuenta recibió acceso a otra propiedad, se avisó al titular.
  function avisarEditado(r) {
    if (!r) return;
    const partes = [
      r.agregado_al_nucleo ? '👨‍👩‍👧 Quedó en el núcleo familiar de esa propiedad.' : '',
      r.aviso_titular ? textoAvisoTitular(r.aviso_titular) : '',
    ].filter(Boolean);
    if (partes.length) alert(`✓ Guardado. ${partes.join(' ')}`);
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
    <CuentasDirectiva version={version} onTarjeta={(r) => setAcceso(conTarjeta(r))} onCambio={() => setVersion((v) => v + 1)} />
    <CrudModule
      key={version}
      titulo="Usuarios del sistema"
      descripcion="Cuentas de acceso al ERP y sus roles. Al crear un usuario se le da un enlace de primer acceso (por correo, WhatsApp o QR): al abrirlo crea su contraseña y entra. «Enlace de acceso» genera uno nuevo para quien no ha entrado o la olvidó."
      endpoint="/auth/usuarios"
      grupos={GRUPOS}
      cabeceraNuevo={({ completar }) => <BuscarPersona completar={completar} />}
      onCreado={avisarCreado}
      onGuardado={avisarEditado}
      accionesExtra={[{ texto: '🔗 Enlace de acceso', onClick: enlaceDeAcceso }]}
      columnas={[
        {
          key: 'nombre', label: 'Nombre',
          render: (f) => (f.cargo_directiva
            ? <>{nombreConAlias(f)} <span className="badge azul" title="Cuenta del cargo: usuario y rol fijos">{tituloCargo(f.cargo_directiva)}</span></>
            : <>{nombreConAlias(f)}{Number(f.miembro_directiva) === 1 && <span className="badge azul" style={{ marginLeft: 6 }} title="Cuenta personal de un miembro de la Directiva: en su portal ve también lo que la Directiva revisa (p. ej. proveedores en evaluación)">👔 Directiva</span>}</>),
        },
        { key: 'email', label: 'Correo' },
        {
          key: 'relacion_titular', label: 'Relación',
          // Solo cuentas de propietario: con quién está ligada en la ficha.
          render: (f) => (f.rol !== 'propietario' ? '' : f.relacion_titular
            ? etiquetaRelacion(f.relacion_titular)
            : <span className="badge amarillo" title="Edita la cuenta y escoge su relación con el titular de la propiedad">Sin indicar</span>),
        },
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
        { name: 'relacion_titular', label: 'Relación con el titular (obligatoria para Propietario)', type: 'select', opciones: RELACIONES, ayuda: 'Titular si es el dueño de la propiedad; Copropietario(a) si la propiedad es de varios dueños y el titular ya tiene cuenta; si no, su relación con el dueño. Si es familiar, queda también en el núcleo familiar, y al titular le llega un aviso para que sepa quién ve su cuenta. Para Inquilino u ocupante y el personal déjalo vacío: al titular también le llega un aviso, y el inquilino no ve sus cuotas ni sus datos.' },
        { name: 'activo', label: 'Activo (1 = sí, 0 = no)', type: 'number', defecto: 1 },
        { name: 'miembro_directiva', label: 'Miembro de la Directiva (en su cuenta personal de propietario ve lo que la Directiva revisa, como los proveedores en evaluación). En las cuentas de cargo (presidencia, tesorería…) déjalo en «No». Al cambiarla se avisa a la Presidencia y a la persona, y queda en el historial.', type: 'select', defecto: 0, opciones: [{ valor: 0, label: 'No' }, { valor: 1, label: 'Sí, es miembro de la Directiva' }] },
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

// Resumen del aviso al titular para la oficina.
function textoAvisoTitular(a) {
  const correo = a.correo === 'enviada' ? 'se le envió un correo'
    : a.correo === 'sin_correo' ? 'su ficha no tiene correo (avísale tú por WhatsApp)'
      : 'el correo NO salió (avísale tú por WhatsApp)';
  const cel = a.cuentas > 0 ? ` y un aviso en la app a ${a.cuentas} cuenta(s) de esa propiedad` : '';
  return `📣 Aviso al titular: ${correo}${cel}.`;
}

// Cuentas de la Directiva por cargo: titular actual, tarjeta de acceso y
// traspaso al nuevo titular (nueva Directiva o cambio de un miembro).
function CuentasDirectiva({ version, onTarjeta, onCambio }) {
  const [cuentas, setCuentas] = useState([]);
  const [traspasos, setTraspasos] = useState([]);
  const [marcas, setMarcas] = useState([]);

  useEffect(() => {
    api.get('/auth/usuarios')
      .then((lista) => setCuentas(lista
        .filter((u) => u.cargo_directiva)
        .sort((a, b) => CARGOS.findIndex((c) => c.clave === a.cargo_directiva) - CARGOS.findIndex((c) => c.clave === b.cargo_directiva))))
      .catch(() => setCuentas([]));
    api.get('/auth/traspasos').then(setTraspasos).catch(() => setTraspasos([]));
    api.get('/auth/marcas-directiva').then(setMarcas).catch(() => setMarcas([]));
  }, [version]);

  if (!cuentas.length) return null;

  async function tarjeta(u) {
    try { onTarjeta(await api.post(`/auth/usuarios/${u.id}/enlace`, {})); } catch (e) { alert('Error: ' + e.message); }
  }

  async function traspasar(u) {
    const cargo = tituloCargo(u.cargo_directiva);
    const titular = prompt(`Traspaso de la cuenta de ${cargo}.\n\nTitular actual: ${u.nombre}\n\nEscribe el nombre completo del NUEVO titular:`);
    if (titular === null) return;
    if (titular.trim().length < 3) { alert('Escribe el nombre completo del nuevo titular.'); return; }
    if (!confirm(`¿Pasar la cuenta de ${cargo} a ${titular.trim()}?\n\n• La clave de ${u.nombre} deja de servir y se cierran sus sesiones abiertas.\n• Se desvincula su Telegram.\n• El usuario («${u.cargo_directiva}») y el rol no cambian.\n• Se genera la tarjeta para que ${titular.trim()} cree su propia clave.`)) return;
    try {
      const r = await api.post(`/auth/usuarios/${u.id}/traspaso`, { titular: titular.trim() });
      onTarjeta({ ...r, clave: r.temporal, aviso: `✓ La cuenta de ${cargo} ahora es de ${r.nombre}. Entrégale esta tarjeta: al entrar creará su propia clave.` });
      onCambio();
    } catch (e) { alert('Error: ' + e.message); }
  }

  return (
    // Plegado: así la lista de usuarios y su buscador quedan arriba.
    <details className="card cuentas-directiva">
      <summary>
        <h3 style={{ display: 'inline' }}>🏛️ Cuentas de la Directiva por cargo ({cuentas.length})</h3>
        {cuentas.some((u) => u.activo && Number(u.debe_cambiar) === 1) && (
          <span className="badge amarillo" style={{ marginLeft: 8 }}>{cuentas.filter((u) => u.activo && Number(u.debe_cambiar) === 1).length} sin primer acceso</span>
        )}
        <small className="nota-chica" style={{ display: 'block' }}>Toca para ver la tarjeta o el traspaso de cada cargo.</small>
      </summary>
      <p className="nota-chica">
        Cada cargo tiene su cuenta propia, con usuario y rol fijos (no se usa el correo personal). Cuando entra
        una Directiva nueva, usa «Traspaso» en cada cargo: la clave anterior deja de servir y el nuevo titular
        crea la suya con su tarjeta. La cuenta personal de propietario de cada miembro sigue aparte.
      </p>
      <table className="tabla-resp">
        <thead><tr><th>Cargo</th><th>Usuario</th><th>Titular</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {cuentas.map((u) => (
            <tr key={u.id}>
              <td data-label="Cargo"><strong>{tituloCargo(u.cargo_directiva)}</strong></td>
              <td data-label="Usuario"><code>{u.cargo_directiva}</code></td>
              <td data-label="Titular">{u.nombre}</td>
              <td data-label="Estado">
                {!u.activo ? <Badge estado="inactivo" />
                  : Number(u.debe_cambiar) === 1
                    ? <span className="badge amarillo" title="El titular todavía no ha creado su clave">Falta su primer acceso</span>
                    : <Badge estado="activo" />}
              </td>
              <td className="acciones-cargo">
                <button className="secundario chico" onClick={() => tarjeta(u)}>🎫 Tarjeta</button>
                <button className="secundario chico" onClick={() => traspasar(u)}>🔁 Traspaso</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {traspasos.length > 0 && (
        <details className="cuotas-eliminadas">
          <summary>Historial de traspasos ({traspasos.length})</summary>
          <table className="tabla-resp">
            <thead><tr><th>Fecha</th><th>Cargo</th><th>Antes</th><th>Ahora</th><th>Hecho por</th></tr></thead>
            <tbody>
              {traspasos.map((t) => (
                <tr key={t.id}>
                  <td data-label="Fecha">{fechaHoraServidor(t.hecho_en)}</td>
                  <td data-label="Cargo">{t.cargo}</td>
                  <td data-label="Antes">{t.titular_anterior || '—'}</td>
                  <td data-label="Ahora">{t.titular_nuevo}</td>
                  <td data-label="Hecho por">{t.hecho_por_nombre || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
      {marcas.length > 0 && (
        <details className="cuotas-eliminadas">
          <summary>Historial de la marca 👔 Directiva ({marcas.length})</summary>
          <p className="nota-chica">
            Cada vez que alguien pone o quita la marca «Miembro de la Directiva», queda aquí y se avisa a la
            Presidencia y a la persona. Si ves a alguien que no es miembro, edítalo y pon «No».
          </p>
          <table className="tabla-resp">
            <thead><tr><th>Fecha</th><th>Persona</th><th>Cambio</th><th>Hecho por</th></tr></thead>
            <tbody>
              {marcas.map((m) => (
                <tr key={m.id}>
                  <td data-label="Fecha">{fechaHoraServidor(m.hecho_en)}</td>
                  <td data-label="Persona">{m.nombre}</td>
                  <td data-label="Cambio">{m.accion === 'marcado' ? '✅ Marcado como miembro' : '➖ Marca quitada'}</td>
                  <td data-label="Hecho por">{m.hecho_por_nombre || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </details>
  );
}
