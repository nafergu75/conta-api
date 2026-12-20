// CFG-07: comprobacion de humo de las cabeceras de seguridad contra un servidor en marcha
// (next start). Uso: BASE=http://localhost:3000 npm run check:headers
// Sale con codigo 1 si falta alguna cabecera en las paginas, si aparece X-Powered-By o si
// la regla de las paginas se aplica tambien al proxy /api/conta.

const BASE = (process.env.BASE || 'http://localhost:3000').replace(/\/$/, '');
const PAGINAS = ['/', '/login', '/dashboard'];
const PROXY = '/api/conta/health';

const fallos = [];

function exigir(condicion, mensaje) {
  if (!condicion) fallos.push(mensaje);
}

async function pedir(ruta) {
  // redirect manual: se miran las cabeceras de la propia respuesta, no las del destino.
  return fetch(`${BASE}${ruta}`, { redirect: 'manual' });
}

for (const ruta of PAGINAS) {
  let respuesta;
  try {
    respuesta = await pedir(ruta);
  } catch (error) {
    fallos.push(`${ruta}: no responde (${error.message})`);
    continue;
  }
  const h = respuesta.headers;
  const csp = h.get('content-security-policy') || '';
  exigir(csp.includes("frame-ancestors 'none'"), `${ruta}: CSP sin frame-ancestors 'none'`);
  exigir(/connect-src 'self'(;|$)/.test(csp), `${ruta}: CSP sin connect-src 'self'`);
  exigir(h.get('x-frame-options') === 'DENY', `${ruta}: X-Frame-Options distinto de DENY`);
  exigir(h.get('x-content-type-options') === 'nosniff', `${ruta}: falta X-Content-Type-Options nosniff`);
  exigir(Boolean(h.get('referrer-policy')), `${ruta}: falta Referrer-Policy`);
  exigir(Boolean(h.get('permissions-policy')), `${ruta}: falta Permissions-Policy`);
  exigir(!h.has('x-powered-by'), `${ruta}: aparece X-Powered-By`);
  console.log(`${ruta} -> ${respuesta.status}`);
}

// El proxy lleva las cabeceras del backend: la regla de las paginas no debe aplicarse.
// En CI el destino del proxy no existe y la respuesta es un error, pero da igual: lo que
// se mira es que Next no le anada la CSP de las paginas.
try {
  const respuesta = await pedir(PROXY);
  exigir(
    !respuesta.headers.has('content-security-policy'),
    `${PROXY}: el proxy no debe llevar la CSP de las paginas`,
  );
  console.log(`${PROXY} -> ${respuesta.status}`);
} catch (error) {
  fallos.push(`${PROXY}: no responde (${error.message})`);
}

if (fallos.length > 0) {
  console.error('Cabeceras de seguridad: FALLA');
  for (const fallo of fallos) console.error(`  - ${fallo}`);
  process.exit(1);
}
console.log('Cabeceras de seguridad: OK');
