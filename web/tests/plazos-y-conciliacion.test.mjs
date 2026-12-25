// Próximos plazos sin partir un día, y con qué se concilió un movimiento.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cortarPlazos, textoMasPlazos } from '../lib/cortarPlazos.ts';
import { conQueSeConcilio } from '../lib/referenciaConciliacion.ts';

const plazo = (codigo, fecha) => ({ codigo, fecha });
const ENERO = [
  plazo('111', '2027-01-20'),
  plazo('115', '2027-01-20'),
  plazo('123', '2027-01-20'),
  plazo('180', '2027-02-01'),
  plazo('303', '2027-02-01'),
  plazo('349', '2027-02-01'),
  plazo('390', '2027-02-01'),
  plazo('347', '2027-03-01'),
];

test('el 303, el 349 y el 390 no se quedan fuera por vencer el mismo día que el cuarto', () => {
  const { visibles, mas } = cortarPlazos(ENERO, 4, (p) => p.fecha);
  assert.deepEqual(visibles.map((p) => p.codigo), ['111', '115', '123', '180', '303', '349', '390']);
  assert.equal(mas, 1);
});

test('si el corte cae entre dos días, corta ahí; y una lista corta sale entera', () => {
  assert.equal(cortarPlazos(ENERO, 3, (p) => p.fecha).visibles.length, 3);
  assert.deepEqual(cortarPlazos(ENERO.slice(0, 2), 4, (p) => p.fecha), { visibles: ENERO.slice(0, 2), mas: 0 });
  assert.equal(textoMasPlazos(1), 'Hay 1 plazo más');
  assert.equal(textoMasPlazos(5), 'Hay 5 plazos más');
});

test('solo se deshace desde Tesorería lo que no depende de un documento', () => {
  assert.deepEqual(conQueSeConcilio('asiento:a1'), { texto: 'Con un asiento', sePuedeDeshacer: true });
  assert.deepEqual(conQueSeConcilio('subcuenta:626'), { texto: 'Cuenta 626', sePuedeDeshacer: true });
  for (const r of ['cobro:p1', 'factura:f1', 'partida:p1', 'nominas-pago:a', 'ss-pago:a', 'modelo111-pago:a', 'REF BANCO', null]) {
    assert.equal(conQueSeConcilio(r).sePuedeDeshacer, false);
  }
});

test('la conciliación ya no pide escribir el ID de una factura', () => {
  const lee = (f) => readFileSync(new URL(`../app/dashboard/tesoreria/${f}`, import.meta.url), 'utf-8');
  assert.doesNotMatch(lee('conciliacion/page.tsx') + lee('conciliacion/ConciliarModal.tsx'), /ID de la factura/);
});
