// F5-07: la app no factura el recargo de equivalencia (no lo calcula ni lo
// enseña en las facturas a clientes en ese régimen; decisión del usuario del
// 11-10: no se implementa). La ficha de cliente no tiene ese dato, así que la
// pantalla de nueva factura avisa (sin bloquear) cuando el cliente podría ser
// un minorista en recargo: persona física o entidad en atribución de rentas.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AVISO_SIN_RECARGO_EQUIVALENCIA, avisarSinRecargo, puedeEstarEnRecargo } from '../lib/recargoEquivalencia.ts';

test('puede estar en recargo: personas físicas (DNI, NIE, K/L/M) y entidades en atribución (E, J)', () => {
  for (const nif of ['12345678Z', 'X1234567L', 'Y1234567X', 'Z1234567R', 'K1234567A', 'E12345674', 'J12345674', 'ES12345678Z', ' 12345678z ']) {
    assert.equal(puedeEstarEnRecargo(nif), true, nif);
  }
  for (const nif of ['B12345674', 'A12345674', 'H12345674', 'G12345674', 'ESB12345674', '', null, undefined]) {
    assert.equal(puedeEstarEnRecargo(nif), false, String(nif));
  }
});

test('avisa en facturas nuevas de empresas españolas a esos clientes en España', () => {
  const base = { espanola: true, esRect: false, cliente: { nifCif: '12345678Z', pais: 'ES' } };
  assert.equal(avisarSinRecargo(base), true);
  assert.equal(avisarSinRecargo({ ...base, cliente: { nifCif: '12345678Z' } }), true);
  assert.equal(avisarSinRecargo({ ...base, cliente: { nifCif: 'B12345674', pais: 'ES' } }), false);
  assert.equal(avisarSinRecargo({ ...base, cliente: { nifCif: '12345678Z', pais: 'FR' } }), false);
  assert.equal(avisarSinRecargo({ ...base, espanola: false }), false);
  assert.equal(avisarSinRecargo({ ...base, esRect: true }), false);
  assert.equal(avisarSinRecargo({ ...base, cliente: undefined }), false);
});

test('el texto dice que la app no calcula ni enseña el recargo, sin bloquear', () => {
  assert.match(AVISO_SIN_RECARGO_EQUIVALENCIA, /recargo de equivalencia/);
  assert.match(AVISO_SIN_RECARGO_EQUIVALENCIA, /no calcula ni (enseña|muestra) el recargo/);
});

test('la pantalla de nueva factura enseña el aviso junto al cliente', () => {
  const nueva = readFileSync(new URL('../app/dashboard/facturas/nueva/page.tsx', import.meta.url), 'utf8');
  assert.match(nueva, /avisarSinRecargo\(\{/);
  assert.match(nueva, /\{AVISO_SIN_RECARGO_EQUIVALENCIA\}/);
});
