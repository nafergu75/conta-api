// F5-06: una simplificada (F2) de más de 400 € con IVA se guarda y se emite,
// pero avisa: en la pantalla antes de guardar y, tras guardar o emitir, en la
// ficha (el aviso SIMPLIFICADA_MAS_DE_400 que manda el servidor).
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AVISO_SIMPLIFICADA_400, avisosParaLaFicha, simplificadaPasaDe400 } from '../lib/simplificada.ts';

const base = { tipoFactura: 'F2', esRect: false, espanola: true, totalConIva: 484, limite: 3000 };

test('avisa entre 400 € y 3.000 € con IVA, solo en simplificadas de empresas españolas', () => {
  assert.equal(simplificadaPasaDe400(base), true);
  assert.equal(simplificadaPasaDe400({ ...base, totalConIva: 400 }), false);
  assert.equal(simplificadaPasaDe400({ ...base, totalConIva: 400.01 }), true);
  // Por encima de 3.000 € ya sale el bloqueo (rojo), no este aviso.
  assert.equal(simplificadaPasaDe400({ ...base, totalConIva: 3000.01 }), false);
  assert.equal(simplificadaPasaDe400({ ...base, tipoFactura: 'F1' }), false);
  assert.equal(simplificadaPasaDe400({ ...base, esRect: true }), false);
  assert.equal(simplificadaPasaDe400({ ...base, espanola: false }), false);
  assert.equal(simplificadaPasaDe400({ ...base, totalConIva: null }), false);
});

test('a la ficha van todos los avisos de una rectificativa y, en una factura, el de la simplificada', () => {
  const avisos = [
    { codigo: 'IEEPNR_VENTA_FUERA', mensaje: 'x' },
    { codigo: AVISO_SIMPLIFICADA_400, mensaje: 'y' },
  ];
  assert.deepEqual(avisosParaLaFicha(true, avisos), avisos);
  assert.deepEqual(avisosParaLaFicha(false, avisos), [avisos[1]]);
  assert.deepEqual(avisosParaLaFicha(false, undefined), []);
});

test('la pantalla de nueva factura enseña el aviso y guarda el del servidor para la ficha', () => {
  const nueva = readFileSync(new URL('../app/dashboard/facturas/nueva/page.tsx', import.meta.url), 'utf8');
  assert.match(nueva, /simplificadaPasaDe400\(/);
  assert.match(nueva, /simplificadaMasDe400\s*\?/);
  assert.doesNotMatch(nueva, /if \(esRect\) guardarAvisosVenta\(/);
  assert.equal((nueva.match(/guardarAvisosVenta\([^)]*avisosParaLaFicha\(esRect, /g) ?? []).length, 3);
});
