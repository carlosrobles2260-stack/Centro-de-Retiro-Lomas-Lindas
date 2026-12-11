import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'ERP Centro de Retiro Lomas Lindas',
        short_name: 'Lomas Lindas',
        description: 'Gestión administrativa y de seguridad del Centro de Retiro Lomas Lindas',
        lang: 'es',
        theme_color: '#2f6e4f',
        background_color: '#2f6e4f',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        // «Compartir» un contacto desde la app Contactos del celular → llena
        // el nombre y el teléfono del invitado (ver public/sw-compartir.js).
        share_target: {
          action: '/compartir-contacto',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            files: [{ name: 'contacto', accept: ['text/vcard', 'text/x-vcard', 'text/directory', '.vcf'] }],
          },
        },
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // No cachear las llamadas a la API (siempre datos frescos / autenticación).
        // Tampoco las páginas que arma el servidor: si la app instalada las
        // atrapa, muestra la página principal en lugar del estado de cuenta, la
        // credencial con QR o la foto/documento abierto en otra pestaña.
        navigateFallbackDenylist: [/^\/api/, /^\/cuenta\//, /^\/credencial\//, /^\/pase\//, /^\/suplidor\//, /^\/inv\//, /^\/uploads\//],
        // Notificaciones al celular (eventos push y clic en la notificación).
        // y recepción de contactos compartidos desde la app Contactos.
        importScripts: ['/sw-push.js', '/sw-compartir.js'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api'),
            handler: 'NetworkOnly',
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    port: 5173,
    // Redirige las llamadas /api y la página pública de credencial al backend.
    proxy: {
      '/api': 'http://localhost:4000',
      '/credencial': 'http://localhost:4000',
      '/pase/': 'http://localhost:4000',
      '^/cuenta/': 'http://localhost:4000',
      '/uploads': 'http://localhost:4000',
      '/suplidor/': 'http://localhost:4000',
      '/inv/': 'http://localhost:4000',
    },
  },
});
