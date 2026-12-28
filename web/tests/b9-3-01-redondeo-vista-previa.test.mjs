// D2 (B9-3-01): la vista previa de una factura de venta redondea igual que el
// servidor. Un empate de medio céntimo sube: 21,50 al 21 % son 4,515 → 4,52
// (antes 4,51, porque en coma flotante quedaba en 4,51499...).
//
// lib/divisas.ts es TypeScript sin dependencias de fuera: se transpila aquí
// mismo, junto con lib/moneda.ts, y se ejecuta el cálculo real.
// La pantalla de Nueva factura tenía una copia de la fórmula antigua: se
// comprueba que ya usa la de lib/divisas.ts.
// Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(path.join(tmpdir(), 'b9-3-01-'));
for (const nombre of ['moneda', 'divisas']) {
  const js = ts
    .transpileModule(readFileSync(path.join(raiz, `lib/${nombre}.ts`), 'utf-8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    })
    .outputText.replace(/from ['"]\.\/moneda['"]/g, "from './moneda.mjs'");
  writeFileSync(path.join(dir, `${nombre}.mjs`), js);
}
const { calcularFactura, round2 } = await import(pathToFileURL(path.join(dir, 'divisas.mjs')).href);

const linea = (precioUnitario, extra = {}) => ({ cantidad: 1, precioUnitario, descuentoPorcentaje: 0, tipoIva: 21, tipoRetencion: 0, ...extra });
const doc = (l, simetrico = false) => calcularFactura([l], { tipoCambio: 1, mismaMoneda: true, simetrico }).doc;

test('IVA: 21,50 al 21 % son 4,515 → 4,52 (total 26,02)', () => {
  const t = doc(linea(21.5));
  assert.deepEqual([t.base, t.iva, t.total], [21.5, 4.52, 26.02]);
});

test('IVA: 1.430,50 al 21 % son 300,405 → 300,41', () => {
  assert.equal(doc(linea(1430.5)).iva, 300.41);
});

test('retención: 33,30 al 15 % son 4,995 → 5,00', () => {
  assert.equal(doc(linea(33.3, { tipoRetencion: 15 })).retencion, 5);
});

test('base de línea: 1 × 2,135 son 2,14', () => {
  assert.equal(doc(linea(2.135)).base, 2.14);
});

test('controles: lo que no es empate no se mueve', () => {
  assert.equal(doc(linea(100)).iva, 21);
  assert.equal(doc(linea(1.005)).base, 1.01);
  assert.equal(doc(linea(33.3)).iva, 6.99);
});

test('en negativo sin simétrico se conserva la convención de siempre (mitad hacia arriba)', () => {
  assert.equal(doc(linea(-2.5)).iva, -0.52);
  assert.equal(doc(linea(-21.5)).iva, -4.51);
});

test('en negativo con simétrico (rectificativas): -21,50 al 21 % son -4,52', () => {
  assert.equal(doc(linea(-21.5), true).iva, -4.52);
});

test('lib/divisas.ts exporta su redondeo y ya no usa la fórmula antigua', () => {
  assert.equal(typeof round2, 'function');
  assert.equal(round2(4.515), 4.52);
  assert.doesNotMatch(readFileSync(path.join(raiz, 'lib/divisas.ts'), 'utf-8'), /Number\.EPSILON/);
});

test('Nueva factura: los importes de la pantalla usan el redondeo de lib/divisas.ts, sin copia propia', () => {
  const pagina = readFileSync(path.join(raiz, 'app/dashboard/facturas/nueva/page.tsx'), 'utf-8');
  assert.doesNotMatch(pagina, /Number\.EPSILON/);
  assert.match(pagina, /import \{[^}]*\bround2\b[^}]*\} from '@\/lib\/divisas'/);
});
