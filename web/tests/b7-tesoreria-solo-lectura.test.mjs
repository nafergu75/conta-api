// Bloque 7 (Tesoreria en solo lectura): quien solo tiene tesoreria:read no ve
// acciones que el servidor rechazaria con 403 (subir extractos, conciliar,
// deshacer), y si la lectura falla no se pintan tarjetas a cero ni «No hay
// cuentas bancarias». Se ejecuta con node:test, leyendo el codigo fuente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raiz = new URL('../app/dashboard/tesoreria/', import.meta.url);
const leer = (f) => readFileSync(new URL(f, raiz), 'utf8').replace(/\r\n/g, '\n');

const ESCRIBIR = /tieneAlgunPermiso\(\s*(?:getUser\(\)|user)\s*,\s*\['tesoreria:write'\]\s*\)/;

/** La sesion se lee tras montar (estado + useEffect), no durante el render. */
function leeLaSesionTrasMontar(codigo, variable) {
  const setter = `set${variable[0].toUpperCase()}${variable.slice(1)}`;
  assert.match(codigo, new RegExp(`const \\[${variable}, ${setter}\\] = useState\\(false\\)`));
  assert.match(codigo, new RegExp(`useEffect\\(\\(\\) => \\{\\s*${setter}\\(tieneAlgunPermiso\\(getUser\\(\\), \\['tesoreria:write'\\]\\)\\);`));
}

test('A2 · portada: «Subir extractos» solo con tesoreria:write y Conciliación en modo consulta', () => {
  const codigo = leer('page.tsx');
  leeLaSesionTrasMontar(codigo, 'puedeEscribir');
  assert.match(codigo, /\{puedeEscribir && \(\s*<Link\s+href=\{`\/dashboard\/tesoreria\/extractos`\}/);
  assert.match(codigo, /\{puedeEscribir \? 'Reconciliar movimientos' : '[^']+'\}/);
});

test('A2 · conciliación: onConciliar y onDeshacer solo con tesoreria:write, y subtítulo de consulta', () => {
  const codigo = leer('conciliacion/page.tsx');
  leeLaSesionTrasMontar(codigo, 'puedeConciliar');
  assert.match(codigo, /onConciliar=\{\s*puedeConciliar\s*\?[\s\S]*?:\s*undefined\s*\}/);
  assert.match(codigo, /onDeshacer=\{puedeConciliar \? [^\n]+ : undefined\}/);
  assert.match(codigo, /\{puedeConciliar\s*\? 'Reconcilia movimientos[^']*'\s*: 'Consulta [^']+'\}/);
});

test('A2 · extractos: sin tesoreria:write, aviso de solo consulta en vez del formulario', () => {
  const codigo = leer('extractos/page.tsx');
  leeLaSesionTrasMontar(codigo, 'puedeSubir');
  const aviso = codigo.indexOf('if (!puedeSubir) {');
  const formulario = codigo.indexOf('<UploadExtractoForm');
  assert.ok(aviso > 0, 'falta la salida de solo lectura');
  assert.ok(aviso < formulario, 'el aviso de solo lectura va antes del formulario');
  assert.match(codigo.slice(aviso, formulario), /solo de consulta/);
});

test('NUEVO · cobros y pagos: «Sube un extracto» solo con puedeEditar', () => {
  const codigo = leer('movimientos/page.tsx');
  assert.match(codigo, /puedeEditar = tieneAlgunPermiso\(getUser\(\), \['tesoreria:write'\]\)/);
  assert.match(codigo, /puedeEditar && <Link href="\/dashboard\/tesoreria\/extractos"[^>]*>Sube un extracto<\/Link>/);
});

test('NUEVO · tarjeta de cuenta: «Conciliar» solo con tesoreria:write; si no, «Ver movimientos»', () => {
  const tarjeta = leer('components/CuentaBancariaCard.tsx');
  assert.match(tarjeta, /puedeConciliar = false,/);
  assert.match(tarjeta, /\{puedeConciliar \? 'Conciliar' : 'Ver movimientos'\}/);
  const cuentas = leer('cuentas/page.tsx');
  assert.match(cuentas, new RegExp(`const puedeConciliar = ${ESCRIBIR.source}`));
  assert.match(cuentas, /puedeConciliar=\{puedeConciliar\}/);
});

for (const [fichero, titulo] of [
  ['page.tsx', 'Tesorería'],
  ['extractos/page.tsx', 'Subir extractos'],
  ['conciliacion/page.tsx', 'Conciliación bancaria'],
]) {
  test(`A9 · ${fichero}: un 403 de la lectura pinta PantallaSinAcceso`, () => {
    const codigo = leer(fichero);
    assert.match(codigo, /import \{ mensajeSinAcceso, PantallaSinAcceso \} from '@\/components\/dashboard\/SinAcceso';/);
    assert.match(codigo, /const sin = mensajeSinAcceso\(error\);\s*if \(sin\) setSinAcceso\(sin\);/);
    assert.match(codigo, new RegExp(`if \\(sinAcceso\\) return <PantallaSinAcceso titulo="${titulo}" mensaje=\\{sinAcceso\\} />;`));
  });
}

test('A9 · portada: con otro error se pinta el error y no las tarjetas a cero', () => {
  const codigo = leer('page.tsx');
  const salida = codigo.indexOf('if (errorCarga) {');
  const tarjetas = codigo.indexOf('Resumen de métricas');
  assert.ok(salida > 0 && salida < tarjetas, 'el error corta antes de las tarjetas');
  assert.match(codigo.slice(salida, tarjetas), /role="alert"[^>]*>\s*\{errorCarga\}/);
  // Y despues de esa salida ya no queda otro sitio que pinte el error junto a las tarjetas.
  assert.doesNotMatch(codigo.slice(tarjetas), /errorCarga/);
});

test('NUEVO · extractos: con otro error se pinta el error y no «No hay cuentas bancarias»', () => {
  const codigo = leer('extractos/page.tsx');
  const salida = codigo.indexOf('if (errorCarga) {');
  const sinCuentas = codigo.indexOf('if (!cuentas.length) {');
  assert.ok(salida > 0 && salida < sinCuentas, 'el error corta antes del aviso de «no hay cuentas»');
  assert.match(codigo.slice(salida, sinCuentas), /role="alert"[^>]*>\s*\{errorCarga\}/);
});

test('NUEVO · conciliación: si las cuentas no cargan, no se dice «No hay cuentas bancarias»', () => {
  const codigo = leer('conciliacion/page.tsx');
  assert.match(codigo, /else \{\s*setErrorCarga\(errorMessage\(error\)\);\s*setFalloCuentas\(true\);\s*\}/);
  assert.match(codigo, /\{falloCuentas \? null : cuentas\.length === 0 \? \(/);
});

test('IBAN: el servidor ya lo manda tapado; la web no le pone otra máscara encima', () => {
  // Donde se pinta entero, tal cual llega («ES** **** **** 1332»).
  assert.match(leer('components/CuentaBancariaCard.tsx'), />\{iban\}<\/p>/);
  assert.match(leer('conciliacion/page.tsx'), /\{cuenta\.bancoNombre \|\| 'Cuenta'\} - \{cuenta\.iban\}/);
  assert.match(leer('extractos/page.tsx'), /\{cuenta\.bancoNombre \|\| 'Cuenta'\} - \{cuenta\.iban\}/);
  // Donde se abrevia, «···» y las cuatro ultimas cifras, que el tapado respeta.
  const movimientos = leer('movimientos/page.tsx');
  assert.equal(movimientos.match(/···\{[\w.]+\.iban\.slice\(-4\)\}/g)?.length, 2);
  assert.equal('ES** **** **** 1332'.slice(-4), '1332');
  // Ninguna pantalla de Tesoreria fabrica asteriscos ni «···» delante del IBAN completo.
  for (const f of ['components/CuentaBancariaCard.tsx', 'conciliacion/page.tsx', 'extractos/page.tsx', 'movimientos/page.tsx', 'cuentas/page.tsx']) {
    assert.doesNotMatch(leer(f), /···\s*\{[\w.]*iban\}|\*{4}/, f);
  }
});
