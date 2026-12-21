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

// FIS-04 (manual de IVA 2026 de la AEAT): con el % por línea, en el 303 va la base de la
// parte deducible y el resto de la base va en la casilla 232 del 390; no la base entera.
test('texto de ayuda: parte deducible de la base y del IVA en el 303, el resto de la base en la 232 del 390', async () => {
  const { AYUDA_IVA_DEDUCIBLE } = await import('../lib/ivaDeducibleGasto.ts');
  assert.equal(typeof AYUDA_IVA_DEDUCIBLE, 'string');
  assert.doesNotMatch(AYUDA_IVA_DEDUCIBLE, /base va entera/);
  assert.match(AYUDA_IVA_DEDUCIBLE, /parte deducible/);
  assert.match(AYUDA_IVA_DEDUCIBLE, /232/);
});
