import { useEffect, useState } from 'react';

// Muestra un botón para instalar la PWA cuando el navegador lo permite.
export default function InstalarApp() {
  const [prompt, setPrompt] = useState(null);

  useEffect(() => {
    function handler(e) {
      e.preventDefault();
      setPrompt(e);
    }
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // En iPhone (Safari) no existe el botón de instalar: se explica cómo
  // agregarla a la pantalla de inicio. Si ya está instalada, no se muestra nada.
  if (!prompt) {
    const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const instalada = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
    if (esIOS && !instalada) {
      return (
        <p className="instalar-ios">
          📲 <b>Para tener la app en tu iPhone:</b> en Safari toca <b>Compartir</b> (el cuadro con la flecha ⬆️) y luego <b>«Agregar a inicio»</b>.
        </p>
      );
    }
    return null;
  }

  async function instalar() {
    prompt.prompt();
    await prompt.userChoice;
    setPrompt(null);
  }

  return (
    <button onClick={instalar} style={{ marginTop: 8 }}>
      📲 Instalar aplicación
    </button>
  );
}
