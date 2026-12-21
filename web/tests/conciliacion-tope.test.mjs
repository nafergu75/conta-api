// CAL-13: la API devuelve como mucho 1000 movimientos por cuenta en
// GET /treasury/bank-accounts/:id/movements (los mas recientes). La pantalla de
// conciliacion sigue recibiendo un array y avisa cuando llega al tope.
// Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pagina = readFileSync(path.join(raiz, 'app/dashboard/tesoreria/conciliacion/page.tsx'), 'utf-8');

test('la conciliacion usa el mismo tope que el servidor (1000)', () => {
  assert.match(pagina, /const TOPE_MOVIMIENTOS = 1000;/);
});

test('avisa cuando la lista llega al tope', () => {
  assert.match(pagina, /movimientos\.length >= TOPE_MOVIMIENTOS/);
  assert.match(pagina, /movimientos más recientes/);
});
