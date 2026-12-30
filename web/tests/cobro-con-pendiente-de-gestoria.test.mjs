// Una venta que la gestoría trajo entre los pendientes: lo que está allí se cobra
// allí, y la factura solo propone (y deja registrar) el resto, que es lo que
// acepta el servidor. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { registrableAqui } from '../lib/cobroGestoria.ts';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const gestoria = (importe, cobrableAqui) => ({ partidaId: 'p', numeroDocumento: 'F-1', importe, cobrableAqui });

test('sin pendiente de la gestoría, todo lo pendiente', () => {
  assert.deepEqual(registrableAqui(1210, 1210), { doc: 1210, cuenta: 1210 });
});

test('recibo de 2025 devuelto: aquí solo lo devuelto', () => {
  assert.deepEqual(registrableAqui(1210, 1210, gestoria(210, 1000)), { doc: 1000, cuenta: 1000 });
});

test('todo está en el pendiente: aquí no se registra nada', () => {
  assert.deepEqual(registrableAqui(210, 210, gestoria(210, 0)), { doc: 0, cuenta: 0 });
  assert.deepEqual(registrableAqui(0, 0, gestoria(0, 0)), { doc: 0, cuenta: 0 });
});

test('nunca más de lo pendiente, y en divisa la parte proporcional', () => {
  assert.deepEqual(registrableAqui(100, 100, gestoria(0, 150)), { doc: 100, cuenta: 100 });
  assert.deepEqual(registrableAqui(200, 180, gestoria(90, 100)), { doc: 100, cuenta: 90 });
});

test('la ficha usa ese importe en el botón y en el diálogo, y dice dónde está el resto', () => {
  const f = readFileSync(path.join(raiz, 'components/CobrosFactura.tsx'), 'utf-8');
  assert.match(f, /registrable\.doc > 0 && admiteCobros/);
  assert.match(f, /pendiente=\{registrable\.doc\}/);
  assert.match(f, /href="\/dashboard\/ventas\/pendientes-2026"/);
});
