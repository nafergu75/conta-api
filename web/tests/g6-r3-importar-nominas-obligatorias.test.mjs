// G6-R3: desde D46 el servidor rechaza el fichero de nóminas sin las columnas de
// Seguridad Social del trabajador, IRPF y Seguridad Social de la empresa. La ayuda
// de la pantalla de importar tiene que decir que también hacen falta.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const pagina = readFileSync(new URL('../app/dashboard/nominas/importar/page.tsx', import.meta.url), 'utf8');

test('G6-R3: la ayuda de importar nombra todas las columnas obligatorias', () => {
  const frase = /Hacen falta como mínimo[^.<]*\./.exec(pagina)?.[0];
  assert.ok(frase, 'la pantalla dice qué columnas hacen falta');
  for (const columna of [/\bNIF\b/, /\bbruto\b/, /\blíquido\b/, /\bSS del trabajador\b/, /\bIRPF\b/, /\bSS de la empresa\b/]) {
    assert.match(frase, columna);
  }
});
