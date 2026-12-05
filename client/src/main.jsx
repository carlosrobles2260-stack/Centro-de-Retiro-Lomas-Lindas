import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import ActualizarApp from './components/ActualizarApp.jsx';
import { AuthProvider } from './lib/auth.jsx';
import { VisorProvider } from './components/Visor.jsx';
import './index.css';
import { activarTablasResponsivas } from './lib/tablasResponsivas.js';

import { activarLimpiezaNotificaciones } from './lib/limpiarNotificaciones.js';

activarTablasResponsivas();
activarLimpiezaNotificaciones();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <VisorProvider>
          <App />
          <ActualizarApp />
        </VisorProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
