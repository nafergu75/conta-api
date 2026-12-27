// B8-CIE-17-R1: una version de cuentas anuales retirada al deshacer el cierre
// (dataJson.cierreDeshecho) conserva dataJson.xbrl, pero el backend ya no la
// sirve (409). La pantalla no debe pintar un boton «XBRL» que siempre falla.
// Se ejecuta con `node --test tests/b8-cie-17-xbrl-version-retirada.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const pagina = readFileSync(web + 'app/dashboard/registro-mercantil/page.tsx', 'utf8').replaceAll('\r\n', '\n');

function trozo(texto, desde, hasta) {
  const i = texto.indexOf(desde);
  assert.ok(i >= 0, `no encuentro «${desde}»`);
  const j = texto.indexOf(hasta, i + desde.length);
  assert.ok(j >= 0, `no encuentro «${hasta}» despues de «${desde}»`);
  return texto.slice(i, j);
}

// La condicion que pinta el boton, tal como esta escrita en la pantalla.
function condicionBotonXbrl() {
  const iUrl = pagina.indexOf('/annual-accounts/${c.id}/xbrl');
  assert.ok(iUrl >= 0, 'no encuentro el boton XBRL');
  const antes = pagina.slice(0, iUrl);
  const iCond = antes.lastIndexOf('{c.modelo');
  assert.ok(iCond >= 0, 'no encuentro la condicion del boton XBRL');
  const fin = antes.indexOf(' && (\n', iCond);
  assert.ok(fin >= 0, 'no encuentro el final de la condicion');
  return antes.slice(iCond + 1, fin);
}

const sePinta = (c) => Boolean(new Function('c', `return (${condicionBotonXbrl()});`)(c));

test('B8-CIE-17-R1: el tipo de dataJson conoce cierreDeshecho', () => {
  const tipo = trozo(pagina, '  dataJson?: {', '\n  } | null;');
  assert.match(tipo, /\n    cierreDeshecho\?: unknown;/);
});

test('B8-CIE-17-R1: una version retirada con XBRL guardado no pinta el boton', () => {
  assert.equal(sePinta({ modelo: 'ABREVIADO', dataJson: { xbrl: '<xbrl/>', cierreDeshecho: { fecha: '2026-12-01' } } }), false);
  assert.equal(sePinta({ modelo: 'PYMES', dataJson: { xbrl: '<xbrl/>', cierreDeshecho: true } }), false);
});

test('B8-CIE-17-R1: una version vigente con XBRL lo sigue ofreciendo', () => {
  assert.equal(sePinta({ modelo: 'ABREVIADO', dataJson: { xbrl: '<xbrl/>' } }), true);
});

test('B8-CIE-17-R1: sin XBRL, sin dataJson o en modelo NORMAL sigue sin boton', () => {
  assert.equal(sePinta({ modelo: 'ABREVIADO', dataJson: { xbrl: null } }), false);
  assert.equal(sePinta({ modelo: 'ABREVIADO', dataJson: null }), false);
  assert.equal(sePinta({ modelo: 'NORMAL', dataJson: { xbrl: '<xbrl/>' } }), false);
});
