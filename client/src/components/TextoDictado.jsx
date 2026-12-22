// Cuadro de texto con botón «🎤 Dictar» y corrector ortográfico en español.
// Para el personal al que le cuesta escribir: habla y el texto aparece solo.
// Usa el reconocimiento de voz de Chrome (Android); si el equipo no lo tiene,
// sugiere el micrófono del teclado.
//
// Personal de seguridad: SOLO dictando (no se escribe a mano), con botones
// para quitar lo último o borrar todo. Si el celular no puede dictar (sin
// soporte, sin permiso de micrófono o sin internet) se habilita el teclado,
// para que nunca se queden sin poder reportar.
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../lib/auth.jsx';

const SOLO_DICTADO = ['seguridad', 'patrullero', 'jefe_garita', 'supervisor'];

const Reconocedor = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
const mayuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export default function TextoDictado({ value, onChange, rows = 3, placeholder, required, maxLength, name }) {
  const [escuchando, setEscuchando] = useState(false);
  const [parcial, setParcial] = useState('');
  const [aviso, setAviso] = useState(null);
  const rol = useAuth()?.usuario?.rol;
  const [sinDictado, setSinDictado] = useState(!Reconocedor); // plan B: teclado
  const soloVoz = SOLO_DICTADO.includes(rol) && !sinDictado;
  const [historial, setHistorial] = useState([]); // valores anteriores, para «Quitar lo último»
  const rec = useRef(null);
  const valorRef = useRef(value);
  valorRef.current = value;

  useEffect(() => () => { try { rec.current?.stop(); } catch { /* */ } }, []);

  function agregar(texto) {
    const t = texto.trim(); if (!t) return;
    const actual = valorRef.current || '';
    const fin = actual.trimEnd();
    // Cada pausa al hablar cierra una frase: punto y mayúscula entre frases dictadas.
    const unir = !fin ? mayuscula(t) : /[.!?,;:]$/.test(fin) ? `${fin} ${/[.!?]$/.test(fin) ? mayuscula(t) : t}` : `${fin}. ${mayuscula(t)}`;
    setHistorial((h) => [...h, actual]);
    valorRef.current = unir;
    onChange(unir);
  }

  function alternar() {
    setAviso(null);
    if (escuchando) { try { rec.current?.stop(); } catch { /* */ } return; }
    if (!Reconocedor) { setAviso('Este equipo no permite dictar aquí. Toca el 🎤 micrófono del teclado del celular para hablar.'); return; }
    const r = new Reconocedor();
    r.lang = 'es-DO'; r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      let tmp = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) agregar(res[0].transcript); else tmp += res[0].transcript;
      }
      setParcial(tmp);
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { setSinDictado(true); setAviso('Permite el uso del micrófono para dictar (🔒 junto a la dirección → Micrófono → Permitir). Mientras tanto puedes escribir.'); }
      else if (e.error === 'no-speech') setAviso('No se escuchó nada. Toca «Dictar» y habla cerca del celular.');
      else if (e.error === 'network') { setSinDictado(true); setAviso('Para dictar hace falta internet. Mientras tanto puedes escribir, o toca el 🎤 del teclado.'); }
    };
    r.onend = () => { setEscuchando(false); setParcial(''); };
    rec.current = r;
    try { r.start(); setEscuchando(true); } catch { setAviso('No se pudo iniciar el dictado. Inténtalo de nuevo.'); }
  }

  return (
    <div className="dictado">
      <textarea name={name} rows={rows} value={value} required={required} maxLength={maxLength}
        placeholder={soloVoz ? 'Toca «🎤 Dictar» y habla: el texto aparece aquí solo.' : placeholder}
        readOnly={soloVoz} className={soloVoz ? 'dic-solo-voz' : undefined} onClick={soloVoz && !escuchando ? alternar : undefined}
        onChange={(e) => onChange(e.target.value)} spellCheck lang="es" autoCapitalize="sentences" autoCorrect="on" />
      {escuchando && parcial && <div className="dic-parcial">{parcial}…</div>}
      <div className="dic-barra">
        <button type="button" className={`dic-boton ${escuchando ? 'activo' : ''} ${soloVoz ? 'grande' : ''}`} onClick={alternar}>
          {escuchando ? '⏹ Terminar de dictar' : '🎤 Dictar'}
        </button>
        {escuchando && <span className="dic-escucha"><i /> Escuchando… habla con calma</span>}
        {soloVoz && !escuchando && historial.length > 0 && (
          <button type="button" className="dic-corregir" onClick={() => { onChange(historial[historial.length - 1]); setHistorial((h) => h.slice(0, -1)); }}>↩️ Quitar lo último</button>
        )}
        {soloVoz && !escuchando && value && (
          <button type="button" className="dic-corregir" onClick={() => { if (confirm('¿Borrar todo el texto para dictarlo de nuevo?')) { setHistorial([]); onChange(''); } }}>🗑️ Borrar todo</button>
        )}
      </div>
      {aviso && <p className="dic-aviso">{aviso}</p>}
    </div>
  );
}
