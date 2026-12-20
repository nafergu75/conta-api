// CFG-07: cabeceras de seguridad del panel (next.config.mjs -> headers()).
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

async function cargarConfig() {
  const modulo = await import('../next.config.mjs');
  return modulo.default;
}

async function cargarCabeceras() {
  return import('../lib/cabecerasSeguridad.mjs');
}

function valor(cabeceras, clave) {
  const encontrada = cabeceras.find((c) => c.key.toLowerCase() === clave.toLowerCase());
  return encontrada ? encontrada.value : undefined;
}

test('next.config exporta headers()', async () => {
  const config = await cargarConfig();
  assert.equal(typeof config.headers, 'function');
});

test('poweredByHeader desactivado', async () => {
  const config = await cargarConfig();
  assert.equal(config.poweredByHeader, false);
});

test('una regla para las paginas y no para el proxy', async () => {
  const config = await cargarConfig();
  const reglas = await config.headers();
  assert.equal(reglas.length, 1);
  assert.equal(reglas[0].source, '/:path((?!api/conta/).*)');
  assert.ok(valor(reglas[0].headers, 'Content-Security-Policy'));
});

test('CSP de produccion', async () => {
  const { cabecerasSeguridad } = await cargarCabeceras();
  const csp = valor(cabecerasSeguridad({ desarrollo: false }), 'Content-Security-Policy');
  for (const trozo of [
    "frame-ancestors 'none'",
    "connect-src 'self';",
    // No 'none': el visor de PDF de Chromium cuenta como plugin (vista previa en iframe blob:).
    "object-src 'self' blob:",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-src 'self' blob:",
    "img-src 'self' data: blob:",
    'upgrade-insecure-requests',
  ]) {
    assert.ok(csp.includes(trozo), `falta «${trozo}» en: ${csp}`);
  }
  for (const prohibido of ["'unsafe-eval'", 'ws:', 'http:', 'https:', '*']) {
    assert.ok(!csp.includes(prohibido), `sobra «${prohibido}» en: ${csp}`);
  }
});

test('CSP de desarrollo', async () => {
  const { cabecerasSeguridad } = await cargarCabeceras();
  const csp = valor(cabecerasSeguridad({ desarrollo: true }), 'Content-Security-Policy');
  assert.ok(csp.includes("'unsafe-eval'"));
  assert.ok(csp.includes("connect-src 'self' ws:"));
  assert.ok(!csp.includes('upgrade-insecure-requests'));
});

test('cabeceras fijas', async () => {
  const { cabecerasSeguridad } = await cargarCabeceras();
  const cabeceras = cabecerasSeguridad({ desarrollo: false });
  assert.equal(valor(cabeceras, 'X-Frame-Options'), 'DENY');
  assert.equal(valor(cabeceras, 'X-Content-Type-Options'), 'nosniff');
  assert.equal(valor(cabeceras, 'Referrer-Policy'), 'strict-origin-when-cross-origin');
  const permisos = valor(cabeceras, 'Permissions-Policy');
  assert.ok(permisos.includes('camera=()'));
  // El panel copia al portapapeles (ContrasenaProvisional y otros): no se restringe.
  assert.ok(!permisos.includes('clipboard-write'));
});

test('la ruta de paginas no captura el proxy (comparador de Next)', async () => {
  const { RUTAS_PAGINA } = await cargarCabeceras();
  // El mismo path-to-regexp que usa Next 14 para evaluar `source` en headers().
  const { pathToRegexp } = require('next/dist/compiled/path-to-regexp');
  const re = pathToRegexp(RUTAS_PAGINA, [], { strict: true, sensitive: false, delimiter: '/' });
  for (const ruta of ['/', '/login', '/dashboard/ventas', '/_next/static/x.js']) {
    assert.ok(re.test(ruta), `deberia casar: ${ruta}`);
  }
  for (const ruta of ['/api/conta/auth/login', '/api/conta/health']) {
    assert.ok(!re.test(ruta), `no deberia casar: ${ruta}`);
  }
});
