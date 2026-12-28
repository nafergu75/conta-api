// A-2: el cuadre de «Corregir los datos» del lector de ventas (lib/correccionVenta.ts)
// es el espejo de comprobarTotales del servidor, que desde A-2 redondea como el alta
// (src/domain/importesFactura.ts): la mitad lejos de cero sobre el valor limpio del error
// binario. Con el redondeo antiguo (Math.round(n * 100) / 100), la retención de 33,30 al
// 15 % (4,995) salía 4,99 en la pantalla y el servidor graba 5,00: la pantalla daba por
// bueno un total que el servidor rechaza con NO_CUADRA, y al revés.
//
// lib/correccionVenta.ts es TypeScript: se transpila aquí con lo que importa
// (lib/divisas.ts y lib/moneda.ts de verdad; de lib/lecturas.ts solo usa textos
// de pantalla que el cuadre no toca, y va un doble).
// Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(path.join(tmpdir(), 'a2-cuadre-'));
for (const nombre of ['moneda', 'divisas', 'correccionVenta']) {
  const js = ts
    .transpileModule(readFileSync(path.join(raiz, `lib/${nombre}.ts`), 'utf-8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    })
    .outputText.replace(/from ['"]\.\/(moneda|divisas|lecturas)['"]/g, "from './$1.mjs'");
  writeFileSync(path.join(dir, `${nombre}.mjs`), js);
}
writeFileSync(path.join(dir, 'lecturas.mjs'), "export const claveTexto = (v) => String(v ?? '');\nexport const euros = (n) => String(n);\nexport const fechaLegible = (v) => String(v ?? '');\nexport const porcentaje = (n) => String(n);\n");
const { cuadre } = await import(pathToFileURL(path.join(dir, 'correccionVenta.mjs')).href);
const { calcularFactura } = await import(pathToFileURL(path.join(dir, 'divisas.mjs')).href);

const estado = (base, tipoRetencion, total, tipoIva = 21) => ({
  numero: 'F1',
  fechaEmision: '2026-03-04',
  fechaVencimiento: '',
  concepto: '',
  lineas: [{ clave: 1, descripcion: 'x', base, tipoIva, cuenta: null }],
  tipoRetencion,
  total,
});

test('A-2: retención de 33,30 al 15 % son 4,995 → 5,00, como el alta: cuadra con 35,29', () => {
  const c = cuadre(estado('33,30', '15', '35,29'));
  assert.deepEqual([c.base, c.iva, c.retencion, c.calculado, c.cuadra], [33.3, 6.99, 5, 35.29, true]);
});

test('A-2: con 35,30 (lo que daba el redondeo antiguo) ya no cuadra: sobra un céntimo', () => {
  const c = cuadre(estado('33,30', '15', '35,30'));
  assert.deepEqual([c.cuadra, c.diferencia], [false, 0.01]);
});

test('A-2: en negativo (rectificativa), el espejo: -33,30 al 15 % son -5,00 y cuadra con -35,29', () => {
  const c = cuadre(estado('-33,30', '15', '-35,29'));
  assert.deepEqual([c.retencion, c.calculado, c.cuadra], [-5, -35.29, true]);
});

test('A-2: la retención del cuadre es la del alta (calcularFactura) en bases con empate de medio céntimo', () => {
  for (const [base, ret] of [[33.3, 15], [0.1, 15], [0.3, 15], [0.7, 15], [1.1, 15], [10.5, 19], [21.5, 7], [100, 15], [1234.56, 19]]) {
    const alta = calcularFactura([{ cantidad: 1, precioUnitario: base, descuentoPorcentaje: 0, tipoIva: 21, tipoRetencion: ret }], { tipoCambio: 1, mismaMoneda: true }).doc;
    const c = cuadre(estado(String(base).replace('.', ','), String(ret), '0'));
    assert.equal(c.retencion, alta.retencion, `base ${base} al ${ret} %`);
  }
});

test('A-2: lib/correccionVenta.ts ya no lleva el redondeo antiguo y usa el de lib/divisas.ts', () => {
  const fuente = readFileSync(path.join(raiz, 'lib/correccionVenta.ts'), 'utf-8');
  assert.doesNotMatch(fuente, /Math\.round\(-?n \* 100\) \/ 100/);
  assert.match(fuente, /import \{[^}]*\bround2\b[^}]*\} from '\.\/divisas'/);
});
