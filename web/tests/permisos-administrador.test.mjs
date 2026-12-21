// Bloque 5 (permisos): dar de alta o cambiar cuentas bancarias, cerrar o deshacer
// el cierre del ejercicio y cambiar los datos de la empresa los hace solo el
// administrador de la empresa (el servidor pide admin:empresa). La web enseña
// esos botones y campos con el mismo permiso, para no ofrecer lo que dará 403.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const leer = (f) => readFileSync(web + f, 'utf8');

/** [fichero, variable] que decide si se enseña la accion: debe pedir admin:empresa. */
const SOLO_ADMINISTRADOR = [
  // Cuentas bancarias
  ['app/dashboard/tesoreria/cuentas/page.tsx', 'puedeCrear'],
  ['app/dashboard/configuracion/page.tsx', 'altaCuentas'],
  ['app/dashboard/configuracion/facturacion/page.tsx', 'altaCuentas'],
  ['components/CobrosFactura.tsx', 'puedeCrearBanco'],
  ['app/dashboard/nominas/comun.tsx', 'puedeAltaCuenta'],
  ['app/dashboard/contabilidad/arranque/DatosAMano.tsx', 'puedeCuentas'],
  // Cierre y deshacer cierre del ejercicio
  ['app/dashboard/contabilidad/cierre-ejercicio/page.tsx', 'puedeCerrar'],
  // Datos de la empresa (PUT /legal-config)
  ['app/dashboard/empresa/page.tsx', 'puedeEditar'],
  ['app/dashboard/registro-mercantil/DatosMemoria.tsx', 'puedeDatosEmpresa'],
];

for (const [fichero, variable] of SOLO_ADMINISTRADOR) {
  test(`${fichero}: ${variable} pide admin:empresa`, () => {
    const codigo = leer(fichero);
    const decl = new RegExp(`\\b${variable}\\b\\]?\\s*=\\s*(?:useState\\(\\s*\\(\\)\\s*=>\\s*)?tieneAlgunPermiso\\([^,]+,\\s*\\[([^\\]]*)\\]`).exec(codigo);
    assert.ok(decl, `no encuentro ${variable} = tieneAlgunPermiso(...) en ${fichero}`);
    assert.equal(decl[1].trim(), "'admin:empresa'");
  });
}

test('la memoria solo guarda los datos de la sociedad si es el administrador', () => {
  const codigo = leer('app/dashboard/registro-mercantil/DatosMemoria.tsx');
  assert.match(codigo, /if \(puedeDatosEmpresa\) await guardarDatosEmpresa\(/);
});

test('el contable sigue viendo cerrar meses: la página de cierre separa leer y cerrar', () => {
  const codigo = leer('app/dashboard/contabilidad/cierre-ejercicio/page.tsx');
  assert.doesNotMatch(codigo, /tieneAlgunPermiso\([^)]*\['contabilidad:write'\]\)/);
});
