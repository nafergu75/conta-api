// FIS-06 en servicios: con un proveedor de otro país de la UE el formulario ofrece el tipo
// al que se autoliquida (21 % por defecto, 10 % o 4 %) también en servicios. El aviso de
// «proveedor de fuera de España» no puede mandar a marcar la inversión del sujeto pasivo,
// que con un proveedor de la UE no se ofrece: tiene que mandar al selector del tipo.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avisoProveedorExtranjero, rotuloIvaIntra, textoIvaIntraFicha, TIPOS_IVA_INTRA } from '../lib/ivaIntraGasto.ts';

test('el selector ofrece 21, 10 y 4 %, con el 21 % primero (el de por defecto)', () => {
  assert.deepEqual(TIPOS_IVA_INTRA, [21, 10, 4]);
});

test('rótulo: bienes, «adquisición intracomunitaria»; servicios, «IVA que autoliquidas»', () => {
  assert.equal(rotuloIvaIntra('COMPRA'), 'IVA de la adquisición intracomunitaria');
  assert.equal(rotuloIvaIntra('SERVICIO_PROFESIONAL'), 'IVA que autoliquidas');
  assert.equal(rotuloIvaIntra('SUMINISTROS'), 'IVA que autoliquidas');
});

test('proveedor de la UE: el aviso manda al selector del tipo, no a la inversión del sujeto pasivo', () => {
  const t = avisoProveedorExtranjero(true);
  assert.doesNotMatch(t, /inversión del sujeto pasivo/);
  assert.match(t, /otro país de la UE/);
  assert.match(t, /21 %/);
  assert.match(t, /10 % o el 4 %/);
});

test('proveedor de fuera de la UE: el aviso de siempre (inversión del sujeto pasivo y DUA)', () => {
  const t = avisoProveedorExtranjero(false);
  assert.match(t, /^Proveedor de fuera de España: la factura va sin IVA español y sin retención\./);
  assert.match(t, /marca la inversión del sujeto pasivo/);
  assert.match(t, /DUA de importación/);
});

test('ficha: un servicio no se llama «adquisición intracomunitaria»', () => {
  assert.equal(textoIvaIntraFicha('COMPRA', 10), 'IVA de la adquisición intracomunitaria al 10 %');
  assert.equal(textoIvaIntraFicha('SERVICIO_PROFESIONAL', 10), 'IVA autoliquidado al 10 % (servicio de un proveedor de la UE)');
});
