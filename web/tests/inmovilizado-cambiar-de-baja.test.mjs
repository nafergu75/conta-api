/**
 * Al repetir la carga de la gestoria, si un bien dado de baja viene con otra amortizacion, la app
 * pide corregir su ficha. Con «Ver tambien los dados de baja» salia sin ningun boton: no se podia.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pagina = readFileSync(new URL('../app/dashboard/contabilidad/inmovilizado/page.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('un bien de baja sin amortización apuntada se puede cambiar', () => {
  assert.match(pagina, /\{a\.editable && \(a\.activo \|\| a\.fechaBaja\) && \(\s*<button[^]*?Cambiar\s*<\/button>/);
});

test('dar de baja, solo a los que están en uso', () => {
  assert.match(pagina, /\{a\.activo && \(\s*<button[^]*?Dar de baja\s*<\/button>/);
});

test('las fichas que retiró otra carga (sin fecha de baja) no se tocan', () => {
  assert.doesNotMatch(pagina, /\{a\.editable && \(\s*<button/);
});
