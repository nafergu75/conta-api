// B8-CIE-17-R1: una version de cuentas anuales retirada al deshacer el cierre
// (dataJson.cierreDeshecho) conserva dataJson.xbrl, pero el backend ya no la
// sirve (409). La pantalla no debe pintar un boton «XBRL» que siempre falla.
// D11: tampoco se pinta en ningún borrador (el servidor responde 409): el XBRL es el fichero
// que se importa en el programa del Registro y se descarga cuando las cuentas están listas.
// La regla vive en lib/cuentasAnuales.ts (puedeDescargarXbrl) y aquí se EJECUTA; de la página
// se comprueba que el botón se pinta con ella.
// Se ejecuta con `node --test tests/b8-cie-17-xbrl-version-retirada.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as cuentas from '../lib/cuentasAnuales.ts';

const web = fileURLToPath(new URL('../', import.meta.url));
const pagina = readFileSync(web + 'app/dashboard/registro-mercantil/page.tsx', 'utf8').replaceAll('\r\n', '\n');

function trozo(texto, desde, hasta) {
  const i = texto.indexOf(desde);
  assert.ok(i >= 0, `no encuentro «${desde}»`);
  const j = texto.indexOf(hasta, i + desde.length);
  assert.ok(j >= 0, `no encuentro «${hasta}» despues de «${desde}»`);
  return texto.slice(i, j);
}

// La condicion que pinta el boton, tal como esta escrita en la pantalla: la ayuda de lib/.
function condicionBotonXbrl() {
  const iUrl = pagina.indexOf('/annual-accounts/${c.id}/xbrl');
  assert.ok(iUrl >= 0, 'no encuentro el boton XBRL');
  const antes = pagina.slice(0, iUrl);
  const iCond = antes.lastIndexOf('{puedeDescargarXbrl(');
  assert.ok(iCond >= 0, 'el boton XBRL no se pinta con puedeDescargarXbrl');
  const fin = antes.indexOf(' && (\n', iCond);
  assert.ok(fin >= 0, 'no encuentro el final de la condicion');
  // Entre la condicion y el boton no hay otra cosa que el propio <button>.
  assert.match(antes.slice(fin), /^ && \(\n\s*<button\n\s*onClick=\{\(\) => descargar\(`xbrl-\$\{c\.id\}`, `$/);
  return antes.slice(iCond + 1, fin);
}

const sePinta = (c) => Boolean(new Function('c', 'puedeDescargarXbrl', `return (${condicionBotonXbrl()});`)(c, cuentas.puedeDescargarXbrl));

test('B8-CIE-17-R1: el tipo de dataJson conoce cierreDeshecho', () => {
  const tipo = trozo(pagina, '  dataJson?: {', '\n  } | null;');
  assert.match(tipo, /\n    cierreDeshecho\?: unknown;/);
});

test('B8-CIE-17-R1: una version retirada con XBRL guardado no pinta el boton', () => {
  assert.equal(sePinta({ modelo: 'ABREVIADO', status: 'DRAFT', dataJson: { xbrl: '<xbrl/>', cierreDeshecho: { fecha: '2026-12-01' } } }), false);
  assert.equal(sePinta({ modelo: 'PYMES', status: 'READY', dataJson: { xbrl: '<xbrl/>', cierreDeshecho: true } }), false);
});

test('D11: un borrador con XBRL guardado no pinta el boton', () => {
  assert.equal(sePinta({ modelo: 'ABREVIADO', status: 'DRAFT', dataJson: { xbrl: '<xbrl/>' } }), false);
  assert.equal(sePinta({ modelo: 'PYMES', status: 'DRAFT', dataJson: { xbrl: '<xbrl/>', bloqueos: ['La memoria tiene 1 dato(s) pendiente(s): plantilla media.'] } }), false);
});

test('D11: lista, presentada o resuelta por el Registro, con XBRL, lo ofrece', () => {
  for (const status of ['READY', 'FILED', 'APROBADO', 'DEFECTOS', 'RECHAZADO']) {
    assert.equal(sePinta({ modelo: 'ABREVIADO', status, dataJson: { xbrl: '<xbrl/>' } }), true, status);
  }
});

test('D11: sin estado conocido no se ofrece (el servidor decide; la pantalla no promete)', () => {
  assert.equal(sePinta({ modelo: 'ABREVIADO', dataJson: { xbrl: '<xbrl/>' } }), false);
});

test('D11: a un borrador con XBRL guardado la pantalla le dice cuándo se podrá descargar', () => {
  assert.equal(cuentas.xbrlPendienteDeLista({ modelo: 'PYMES', status: 'DRAFT', dataJson: { xbrl: '<xbrl/>' } }), true);
  assert.equal(cuentas.xbrlPendienteDeLista({ modelo: 'PYMES', status: 'DRAFT', dataJson: { xbrl: '<xbrl/>', cierreDeshecho: true } }), false);
  assert.equal(cuentas.xbrlPendienteDeLista({ modelo: 'PYMES', status: 'DRAFT', dataJson: { xbrl: null, xbrlNoGenerado: 'no cuadra' } }), false);
  assert.equal(cuentas.xbrlPendienteDeLista({ modelo: 'PYMES', status: 'READY', dataJson: { xbrl: '<xbrl/>' } }), false);
  assert.equal(cuentas.xbrlPendienteDeLista({ modelo: 'NORMAL', status: 'DRAFT', dataJson: { xbrl: '<xbrl/>' } }), false);
  assert.match(pagina, /\{xbrlPendienteDeLista\(c\) && \(/);
  assert.match(pagina, /XBRL: cuando estén listas/);
});

test('G5-R3: el listado ya no trae el XML de un borrador, solo si lo tiene (tieneXbrl)', () => {
  const borrador = { modelo: 'PYMES', status: 'DRAFT', dataJson: { xbrl: null, tieneXbrl: true } };
  assert.equal(cuentas.xbrlPendienteDeLista(borrador), true);
  assert.equal(sePinta(borrador), false);
  assert.equal(cuentas.xbrlPendienteDeLista({ ...borrador, dataJson: { xbrl: null, tieneXbrl: false } }), false);
  assert.equal(cuentas.xbrlPendienteDeLista({ ...borrador, dataJson: { xbrl: null, tieneXbrl: true, cierreDeshecho: true } }), false);
});

test('B8-CIE-17-R1: sin XBRL, sin dataJson o en modelo NORMAL sigue sin boton', () => {
  assert.equal(sePinta({ modelo: 'ABREVIADO', status: 'READY', dataJson: { xbrl: null } }), false);
  assert.equal(sePinta({ modelo: 'ABREVIADO', status: 'READY', dataJson: null }), false);
  assert.equal(sePinta({ modelo: 'NORMAL', status: 'READY', dataJson: { xbrl: '<xbrl/>' } }), false);
});
