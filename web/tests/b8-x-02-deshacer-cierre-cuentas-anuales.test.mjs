// B8-X-02: al deshacer el cierre, la pantalla dice cuantas versiones de las
// cuentas anuales han vuelto a borrador. El servidor ya lo devuelve en
// `cuentasAnualesRetiradas`; antes la pantalla no lo leia.
// Se ejecuta con `node --test tests/b8-x-02-deshacer-cierre-cuentas-anuales.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const pagina = readFileSync(web + 'app/dashboard/contabilidad/cierre-ejercicio/page.tsx', 'utf8').replaceAll('\r\n', '\n');

function deshacer() {
  const i = pagina.indexOf('const deshacer = async () => {');
  assert.ok(i >= 0, 'no encuentro deshacer');
  const j = pagina.indexOf('\n  };', i);
  return pagina.slice(i, j);
}

test('B8-X-02: la respuesta del DELETE incluye cuentasAnualesRetiradas (opcional: servidor anterior)', () => {
  assert.match(deshacer(), /apiFetch<\{[^>]*\bcuentasAnualesRetiradas\?: Array<\{ id: string; version: number; estadoAnterior: string; forzada: boolean \}>[^>]*\}>\(companyPath\(`\/periodos\/cierre\?ejercicio=\$\{ejercicio\}`\), \{ method: 'DELETE' \}\)/);
});

test('B8-X-02: el aviso cuenta las versiones que han quedado en borrador, y solo si hay alguna', () => {
  const d = deshacer();
  assert.match(d, /const retiradas = r\.cuentasAnualesRetiradas\?\.length \?\? 0;/);
  assert.match(d, /retiradas > 0\s*\?/);
  assert.match(d, /retiradas === 1 \? '1 versión de las cuentas anuales ha quedado' : `\$\{retiradas\} versiones de las cuentas anuales han quedado`\} en borrador: genera una nueva tras volver a cerrar\./);
  // Va dentro del aviso que se pinta.
  const aviso = d.slice(d.indexOf('setAviso('));
  assert.match(aviso, /asientos anulados\. El ejercicio vuelve a estar abierto\./);
  assert.match(aviso, /avisoCuentas/);
});
