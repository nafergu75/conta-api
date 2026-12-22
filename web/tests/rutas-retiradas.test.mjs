// Bloque 5 (rutas): el servidor retiro rutas sin uso. La web no puede llamarlas
// ni anunciarlas (components/dashboard/nav.ts enseña los endpoints de cada pantalla).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));

/** Rutas retiradas del servidor (las de /companies/:id/... sin el prefijo). */
const RETIRADAS = [
  /\/recalculate\b/,
  /\/send-email\b/,
  /\/make-recurring\b/,
  /['"`]\/users\b/,
  /['"`]\/reports\//,
  /\/tax\/vat\//,
  /\/tax\/retentions\//,
  /['"`]\/sugerencias\//,
  /\/ocr\/status\b/,
  // Bandeja OCR de iLovePDF (SOB-04 / SOB-09): /ocr/... y /ocr/analytics/... fuera del servidor.
  /\/ocr\//,
  /\/analytics\/(kpis|timeline|distribution|global)\b/,
  /['"`]\/plantillas\b/,
  /\/plan-contable\/base\b/,
];

function fuentes(dir) {
  return readdirSync(dir).flatMap((f) => {
    if (f === 'node_modules' || f.startsWith('.')) return [];
    const ruta = join(dir, f);
    return statSync(ruta).isDirectory() ? fuentes(ruta) : /\.(ts|tsx)$/.test(f) ? [ruta] : [];
  });
}

test('la web no llama ni anuncia rutas retiradas del servidor', () => {
  const usos = ['app', 'components', 'lib'].flatMap((d) => fuentes(join(web, d))).flatMap((f) => {
    const codigo = readFileSync(f, 'utf8');
    return RETIRADAS.filter((r) => r.test(codigo)).map((r) => `${f.slice(web.length)}: ${r}`);
  });
  assert.deepEqual(usos, []);
});

test('SOB-04: la Bandeja OCR de iLovePDF ya no esta en la web', () => {
  const quedan = ['app/dashboard/ocr', 'components/dashboard/AvisoPantallaRetirada.tsx'].filter((r) => existsSync(join(web, r)));
  assert.deepEqual(quedan, []);
  // lucide-react solo lo usaban esas pantallas.
  const pkg = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8'));
  assert.equal({ ...pkg.dependencies, ...pkg.devDependencies }['lucide-react'], undefined);
});
