// Inmovilizado: «10.000» se guardaba como 10 €, un porcentaje mal escrito llegaba
// vacío al servidor (en un terreno, 0 % sin decir nada) y la fecha de una baja no se
// podía corregir, aunque el aviso de bienes repetidos lo pide.
// Se ejecuta el código de verdad de lib/arranque.ts, transpilado a una carpeta temporal.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(path.join(tmpdir(), 'inmov-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

/** Solo las funciones que leen lo escrito: no dependen del resto del fichero. */
const fuente = readFileSync(path.join(web, 'lib/arranque.ts'), 'utf8');
const trozo = (nombre) => {
  const i = fuente.indexOf(`export function ${nombre}(`);
  assert.ok(i >= 0, `falta ${nombre} en lib/arranque.ts`);
  return fuente.slice(i, fuente.indexOf('\n}', i) + 2);
};
const cargar = async (...nombres) => {
  const f = path.join(tmp, `${nombres.join('-')}.mjs`);
  writeFileSync(f, ts.transpileModule(nombres.map(trozo).join('\n'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  return import(pathToFileURL(f).href);
};
const pagina = readFileSync(path.join(web, 'app/dashboard/contabilidad/inmovilizado/page.tsx'), 'utf8');

test('leerImporte: el punto de miles no es un decimal', async () => {
  const { leerImporte } = await cargar('leerImporte');
  const casos = { '10.000': 10000, '1.250.000': 1250000, '-3.000': -3000, '10.000 €': 10000, '1.250,30': 1250.3, '1250.30': 1250.3, '0.500': 0.5, '12.5': 12.5, '-80': -80, 1234: 1234 };
  for (const [texto, n] of Object.entries(casos)) assert.equal(leerImporte(texto), n, texto);
  for (const texto of ['', 'mil', '3000 eur', '1.2.3']) assert.equal(leerImporte(texto), null, texto);
});

test('leerPorcentaje: admite el símbolo; vacío es null y lo que no se entiende, NaN', async () => {
  const { leerPorcentaje } = await cargar('leerPorcentaje');
  const casos = { '3%': 3, '3 %': 3, '12,5': 12.5, '33.334': 33.334, 0: 0, '': null, '  ': null };
  for (const [texto, n] of Object.entries(casos)) assert.equal(leerPorcentaje(texto), n, texto);
  for (const texto of ['tres', '3-4', '%']) assert.ok(Number.isNaN(leerPorcentaje(texto)), texto);
});

test('la ficha no guarda lo que no entiende: lo dice y no envía nada', () => {
  const guardar = pagina.slice(pagina.indexOf('const guardar = async'), pagina.indexOf("method: 'PUT'"));
  assert.match(guardar, /leerPorcentaje\(f\.coeficiente\)/);
  assert.match(guardar, /No entiendo/);
  assert.ok(guardar.indexOf('No entiendo') < guardar.indexOf('setOcupado(true)'), 'se comprueba antes de enviar');
  assert.ok(guardar.includes("'valorResidual'") && guardar.includes("'amortAcumuladaInicial'") && guardar.includes("'coste'"));
});

test('la fecha de una baja se puede corregir, con la que tiene puesta', () => {
  assert.match(pagina, /window\.prompt\([^;]*a\.fechaBaja \?\? hoyEspana\(\)\)/);
  assert.match(pagina, /\{!a\.activo && a\.fechaBaja && \(\s*<button[^]*?darDeBaja\(a\)[^]*?Cambiar la fecha de baja\s*<\/button>/);
});
