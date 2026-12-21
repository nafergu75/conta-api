// FIS-18: junto al vencimiento de un modelo, hasta qué día se puede domiciliar
// el pago. El servidor solo manda la fecha cuando es segura (si no, no viene).
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoDomiciliacion } from '../lib/domiciliacion.ts';

test('un modelo pendiente con fecha: «si lo domicilias, hasta el dd/mm/aaaa»', () => {
  assert.equal(textoDomiciliacion({ estado: 'vigente', fechaDomiciliacion: '2027-04-15' }, '2027-04-01'), 'si lo domicilias, hasta el 15/04/2027');
  assert.equal(textoDomiciliacion({ estado: 'vigente', fechaDomiciliacion: '2027-04-15' }, '2027-04-15'), 'si lo domicilias, hasta el 15/04/2027');
});

test('sin fecha, pasada, vencido, presentado u omitido: nada', () => {
  assert.equal(textoDomiciliacion({ estado: 'vigente' }, '2027-04-01'), null);
  assert.equal(textoDomiciliacion({ estado: 'vigente', fechaDomiciliacion: '2027-04-15' }, '2027-04-16'), null);
  for (const estado of ['expirado', 'presentado', 'omitido']) {
    assert.equal(textoDomiciliacion({ estado, fechaDomiciliacion: '2027-04-15' }, '2027-04-01'), null);
  }
});
