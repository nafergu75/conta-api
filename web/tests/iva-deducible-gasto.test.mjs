// FIS-04 (rev): el formulario de gasto manda el % de IVA deducible aunque sea 100
// en un abono o rectificativa y al editar, para que el servidor no herede el de la original.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enviaPorcentajeDeducible } from '../lib/ivaDeducibleGasto.ts';

const alta = { rectificativa: false, editando: false };

test('factura normal: el 100 no se manda; otro % sí', () => {
  assert.equal(enviaPorcentajeDeducible({ porcentajeDeducible: 100 }, alta), false);
  assert.equal(enviaPorcentajeDeducible({ porcentajeDeducible: 50 }, alta), true);
  assert.equal(enviaPorcentajeDeducible({ porcentajeDeducible: 0 }, alta), true);
});

test('abono: una línea nueva al 100 se manda (si no, hereda el 50 de la original)', () => {
  assert.equal(enviaPorcentajeDeducible({ porcentajeDeducible: 100 }, { rectificativa: true, editando: false }), true);
});

test('al editar: el 100 se manda aunque la línea no venga marcada de la original', () => {
  assert.equal(enviaPorcentajeDeducible({ porcentajeDeducible: 100 }, { rectificativa: true, editando: true }), true);
  assert.equal(enviaPorcentajeDeducible({ porcentajeDeducible: 100 }, { rectificativa: false, editando: true }), true);
});

test('copiada de la original: se manda siempre', () => {
  assert.equal(enviaPorcentajeDeducible({ porcentajeDeducible: 100, deducibleDeOriginal: true }, alta), true);
});
