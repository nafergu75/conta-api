// B8-IMP-05: la pantalla de trabajadores ensena la marca `datoIlegible` que ya
// manda el listado. Antes la ficha parecia simplemente sin NAF («—»), el
// formulario se abria con los campos vacios y el aviso llegaba con el 409 al
// guardar.
// Se ejecuta con `node --test tests/b8-imp-05-empleado-dato-ilegible.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const leer = (f) => readFileSync(web + f, 'utf8').replaceAll('\r\n', '\n');
const comun = leer('app/dashboard/nominas/comun.tsx');
const pagina = leer('app/dashboard/nominas/empleados/page.tsx');

function trozo(texto, desde, hasta) {
  const i = texto.indexOf(desde);
  assert.ok(i >= 0, `no encuentro «${desde}»`);
  const j = texto.indexOf(hasta, i + desde.length);
  assert.ok(j >= 0, `no encuentro «${hasta}» despues de «${desde}»`);
  return texto.slice(i, j);
}

test('B8-IMP-05: la interfaz Empleado conoce datoIlegible', () => {
  const interfaz = trozo(comun, 'export interface Empleado {', '\n}');
  assert.match(interfaz, /\n  datoIlegible\?: true;/);
});

test('B8-IMP-05: el listado etiqueta la ficha ilegible junto al nombre y no pinta «—» en el NAF', () => {
  const fila = trozo(pagina, 'items.map((e) => (', '</tr>');
  assert.match(fila, /\{e\.datoIlegible && \(\s*<span className="ml-2 rounded bg-amber-50 px-1\.5 py-0\.5 text-xs font-medium text-amber-700"[^>]*>\s*Datos protegidos ilegibles\s*<\/span>\s*\)\}/);
  // La etiqueta va en la celda del nombre, antes del NIF.
  assert.ok(fila.indexOf('Datos protegidos ilegibles') < fila.indexOf('{e.nif}'));
  // Sin NAF por ilegible no es lo mismo que sin NAF.
  assert.match(fila, /\{e\.naf \?\? \(e\.datoIlegible \? 'No se puede leer' : '—'\)\}/);
});

test('B8-IMP-05: el formulario de una ficha ilegible avisa arriba y no deja guardar', () => {
  const modal = trozo(pagina, 'function EmpleadoModal(', '\nfunction BajaModal(');
  assert.match(modal, /const ilegible = empleado\?\.datoIlegible === true;/);
  const form = trozo(modal, '<form onSubmit={guardar}', '</form>');
  const iAviso = form.indexOf('{ilegible && (');
  assert.ok(iAviso >= 0, 'falta el aviso');
  assert.ok(iAviso < form.indexOf('id="em-nif"'), 'el aviso va arriba, antes de los campos');
  assert.match(form, /\{ilegible && \(\s*<Alerta tipo="aviso">[\s\S]*?No se pueden leer los datos protegidos de este trabajador[\s\S]*?<\/Alerta>\s*\)\}/);
  assert.match(form, /<button type="submit" disabled=\{guardando \|\| ilegible\} className=\{boton\}>/);
  // Y tampoco se envia con Intro.
  assert.match(modal, /e\.preventDefault\(\);\s*if \(ilegible\) return;/);
});
