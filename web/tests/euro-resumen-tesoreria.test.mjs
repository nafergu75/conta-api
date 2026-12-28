// EURO (resumen de tesorería): el «Saldo combinado» se rotulaba siempre en euros,
// aunque la contabilidad de la empresa vaya en otra moneda. El resumen del servidor
// trae ahora `moneda` (la de la contabilidad) y la pantalla pinta el saldo con ella,
// con el formato del resto de la aplicación (lib/moneda.ts). La cifra no cambia.
//
// lib/moneda.ts es TypeScript sin dependencias de fuera: se transpila aquí mismo y
// se ejecuta el formato real. De la pantalla se comprueba que lo usa con la moneda
// del resumen y que ya no tiene el euro fijo.
// Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(path.join(tmpdir(), 'euro-tesoreria-'));
const js = ts.transpileModule(readFileSync(path.join(raiz, 'lib/moneda.ts'), 'utf-8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
writeFileSync(path.join(dir, 'moneda.mjs'), js);
const { formatoImporte } = await import(pathToFileURL(path.join(dir, 'moneda.mjs')).href);

const pagina = readFileSync(path.join(raiz, 'app/dashboard/tesoreria/page.tsx'), 'utf-8');

test('el formato de la aplicación rotula el saldo en la moneda que se le pasa', () => {
  assert.equal(formatoImporte(1234.5, 'USD'), '1.234,50\u00a0US$');
  assert.equal(formatoImporte(1234.5, 'EUR'), '1.234,50\u00a0€');
  // Sin moneda (un servidor anterior al cambio): euros, como hasta ahora.
  assert.equal(formatoImporte(1234.5, undefined), '1.234,50\u00a0€');
});

test('la pantalla ya no lleva el euro fijo', () => {
  assert.doesNotMatch(pagina, /currency:\s*'EUR'/);
  assert.doesNotMatch(pagina, /eur\.format\(/);
});

test('la pantalla pinta el saldo combinado con la moneda del resumen', () => {
  assert.match(pagina, /import \{[^}]*\bformatoImporte\b[^}]*\} from '@\/lib\/moneda'/);
  assert.match(pagina, /formatoImporte\(resumen\?\.saldoTotal \|\| 0, resumen\?\.moneda \?\? 'EUR'\)/);
});
