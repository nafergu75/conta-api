// VFIS-N1 (rev): al abrir un DUA para corregirlo, la cuota solo se rellena si el DUA
// puso una distinta de base × tipo. Si se rellenara siempre, al cambiar la base el
// formulario mandaría la cuota vieja y el servidor daría 400 («La cuota no cuadra»).
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cuotaDuaAlCorregir } from '../lib/duaGasto.ts';

test('cuota igual a base × tipo: no se rellena (se recalcula al cambiar la base)', () => {
  assert.equal(cuotaDuaAlCorregir({ baseImportacion: 1250, tipoIva: 21, ivaImporte: 262.5 }), undefined);
  assert.equal(cuotaDuaAlCorregir({ baseImportacion: 100.05, tipoIva: 10, ivaImporte: 10.01 }), undefined);
});

test('cuota distinta (la que puso el DUA): se conserva', () => {
  assert.equal(cuotaDuaAlCorregir({ baseImportacion: 1250, tipoIva: 21, ivaImporte: 262.52 }), 262.52);
});

test('sin base guardada: se conserva la cuota', () => {
  assert.equal(cuotaDuaAlCorregir({ baseImportacion: null, tipoIva: 21, ivaImporte: 50 }), 50);
});
