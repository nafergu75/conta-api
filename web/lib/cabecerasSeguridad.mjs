// CFG-07: cabeceras de seguridad de las paginas del panel.
// ESM puro (sin TypeScript) para que lo importen next.config.mjs y los tests de node
// sin compilar.
//
// Inventario de origenes (ver la especificacion del bloque 3): todas las llamadas de red
// van al mismo origen (/api/conta); los ficheros de Vercel Blob llegan por la API y se
// muestran como blob:; las fuentes son locales (next/font/local). No hay origenes externos.
//
// script-src lleva 'unsafe-inline' porque el App Router de Next 14 mete en cada pagina
// scripts inline self.__next_f.push(...) de contenido variable; un hash no vale y el nonce
// obliga a renderizar todas las paginas de forma dinamica (decision pendiente).

export function construirCsp({ desarrollo }) {
  const directivas = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", ...(desarrollo ? ["'unsafe-eval'"] : [])],
    // Hay estilos en linea (style={{}}) renderizados en servidor.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'", 'data:'],
    // ws: solo en desarrollo, para el HMR de next dev.
    'connect-src': ["'self'", ...(desarrollo ? ['ws:'] : [])],
    // Vista previa de PDF en los lectores de gastos e ingresos (iframe src=blob:).
    'frame-src': ["'self'", 'blob:'],
    // Chromium trata su visor de PDF como plugin: con object-src 'none' la vista previa del
    // iframe blob: sale en blanco (comprobado en Chrome con next start). Solo blob: propio.
    'object-src': ["'self'", 'blob:'],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  const csp = Object.entries(directivas)
    .map(([clave, valores]) => `${clave} ${valores.join(' ')}`)
    .join('; ');
  return desarrollo ? csp : `${csp}; upgrade-insecure-requests`;
}

export function cabecerasSeguridad({ desarrollo }) {
  return [
    { key: 'Content-Security-Policy', value: construirCsp({ desarrollo }) },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      // No se restringe clipboard-write: el panel copia al portapapeles.
      value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
    },
  ];
}

// Rutas de las paginas. Se excluye el proxy /api/conta, que ya trae las cabeceras del
// backend (security-headers.middleware.ts) y no deben duplicarse con otros valores.
// Strict-Transport-Security no se pone: ya lo anade Vercel.
export const RUTAS_PAGINA = '/:path((?!api/conta/).*)';
