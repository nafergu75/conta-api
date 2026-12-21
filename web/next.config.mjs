import { cabecerasSeguridad, RUTAS_PAGINA } from './lib/cabecerasSeguridad.mjs';

/** @type {import('next').NextConfig} */
const API_TARGET = process.env.API_PROXY_TARGET || 'http://localhost:3000';

// next build y next start corren con NODE_ENV=production; next dev (y el e2e) con development.
const desarrollo = process.env.NODE_ENV !== 'production';

// CFG-13: en produccion, sin API_PROXY_TARGET el proxy apunta a localhost y la
// app se queda sin API. Se avisa en el log del build; no se para, para no
// bloquear un despliegue por esto (comprobar la variable en Vercel).
if (!desarrollo && !process.env.API_PROXY_TARGET) {
  console.warn('AVISO DE CONFIGURACION: falta API_PROXY_TARGET. El proxy /api/conta apuntara a http://localhost:3000 y la app no llegara a la API.');
}

const nextConfig = {
  // CFG-07: no anunciar "X-Powered-By: Next.js".
  poweredByHeader: false,
  // CAL-06: el lint corre en el CI (npm run lint); un aviso no debe tumbar el despliegue.
  eslint: { ignoreDuringBuilds: true },
  // CFG-07: cabeceras de seguridad en las paginas (no en el proxy /api/conta).
  async headers() {
    return [{ source: RUTAS_PAGINA, headers: cabecerasSeguridad({ desarrollo }) }];
  },
  async rewrites() {
    return [
      {
        source: '/api/conta/:path*',
        destination: `${API_TARGET}/:path*`,
      },
    ];
  },
};

export default nextConfig;
