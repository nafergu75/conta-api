// ARI-08: fechas de formulación y aprobación por la junta en el Registro Mercantil.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cuerpoFechasCuentas, tituloDeposito } from '../lib/fechasCuentas.ts';

const vacio = { fechaFormulacion: null, fechaAprobacionJunta: null };

test('envía solo las fechas que cambian', () => {
  assert.deepEqual(cuerpoFechasCuentas(vacio, { fechaFormulacion: '', fechaAprobacionJunta: '2027-06-20' }), { fechaAprobacionJunta: '2027-06-20' });
  assert.deepEqual(
    cuerpoFechasCuentas({ fechaFormulacion: '2027-03-15', fechaAprobacionJunta: '2027-06-20' }, { fechaFormulacion: '2027-03-15', fechaAprobacionJunta: '2027-06-20' }),
    {},
  );
});

test('vaciar una fecha la quita (null)', () => {
  assert.deepEqual(cuerpoFechasCuentas({ fechaFormulacion: '2027-03-15', fechaAprobacionJunta: null }, { fechaFormulacion: ' ', fechaAprobacionJunta: '' }), {
    fechaFormulacion: null,
  });
});

test('el depósito dice de dónde sale su plazo', () => {
  assert.match(tituloDeposito('2027-06-20'), /un mes desde la aprobación/);
  assert.match(tituloDeposito(null), /plazo máximo/);
});
