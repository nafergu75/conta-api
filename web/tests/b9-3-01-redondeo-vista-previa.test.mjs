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
const { calcularFactura, cuotaDeBase, round2 } = await import(pathToFileURL(path.join(dir, 'divisas.mjs')).href);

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

// A-1: esta prueba fijaba «-0,525 → -0,52» y «-4,515 → -4,51» (mitad hacia arriba en negativo).
// Con esa convención y D2, una línea de 21,50 (IVA 4,52) y su descuento de -21,50 (IVA -4,51)
// dejaban un céntimo de IVA. Ahora la mitad va lejos de cero, como en el servidor.
test('en negativo, la mitad va lejos de cero también sin `simetrico`: -0,525 → -0,53 y -4,515 → -4,52', () => {
  assert.equal(doc(linea(-2.5)).iva, -0.53);
  assert.equal(doc(linea(-21.5)).iva, -4.52);
});

const totalesDe = (lineas, extra = {}) => {
  const { doc: d } = calcularFactura(lineas, { tipoCambio: 1, mismaMoneda: true, ...extra });
  return [d.base, d.iva, d.retencion, d.total];
};

test('A-1: 100,00 + 21,50 − 21,50 al 21 % da IVA 21,00 y total 121,00', () => {
  assert.deepEqual(totalesDe([linea(100), linea(21.5), linea(-21.5)]), [100, 21, 0, 121]);
});

test('A-1: 21,50 − 21,50 al 21 % da 0 / 0 / 0', () => {
  assert.deepEqual(totalesDe([linea(21.5), linea(-21.5)]), [0, 0, 0, 0]);
});

test('A-1: plantilla A (cuota por tipo): −1.430,50 al 21 % son −300,41, como 1.430,50 da 300,41', () => {
  assert.equal(cuotaDeBase(1430.5, 21), 300.41);
  assert.equal(cuotaDeBase(-1430.5, 21), -300.41);
  assert.equal(totalesDe([linea(-1430.5)], { cuotaPorTipo: true })[1], -300.41);
});

/** Generador pseudoaleatorio reproducible (mulberry32), el de las pruebas del servidor. */
function aleatorio(semilla) {
  let a = semilla;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const elegir = (r, valores) => valores[Math.floor(r() * valores.length)];
function facturaAleatoria(r) {
  return Array.from({ length: 1 + Math.floor(r() * 6) }, () => {
    const precio = Math.round(r() * 1_000_000) / 10_000;
    return {
      cantidad: elegir(r, [1, 2, 3, 0.5, 1.25, 7, -1]),
      // Tres de cada diez, en empate de medio céntimo.
      precioUnitario: r() < 0.3 ? Math.round(precio * 100) / 100 + 0.005 : precio,
      descuentoPorcentaje: elegir(r, [0, 0, 5, 10, 12.5, 33]),
      tipoIva: elegir(r, [0, 4, 5, 10, 21]),
      tipoRetencion: elegir(r, [0, 0, 7, 15, 19]),
    };
  });
}

test('A-1: 2.000 facturas aleatorias con el espejo negativo de todas sus líneas quedan a 0 (factura y contravalor)', () => {
  const r = aleatorio(20261228);
  for (let k = 0; k < 2000; k++) {
    const lineas = facturaAleatoria(r);
    const conEspejo = [...lineas, ...lineas.map((l) => ({ ...l, cantidad: -l.cantidad }))];
    const enDivisa = k % 4 === 0;
    const res = calcularFactura(conEspejo, { tipoCambio: enDivisa ? 1.149 : 1, mismaMoneda: !enDivisa, cuotaPorTipo: k % 3 === 0 });
    for (const t of [res.doc, res.cuenta]) assert.deepEqual([t.base, t.iva, t.retencion, t.total], [0, 0, 0, 0], `factura ${k}`);
  }
});

test('A-1: 2.000 facturas aleatorias sin negativos dan lo mismo que con la regla de D2 (mitad hacia arriba)', () => {
  // La regla de D2 tal como quedó al principio.
  const d2 = (n) => {
    const x = Math.round(Number((n * 100).toPrecision(15))) / 100;
    return x === 0 ? 0 : x;
  };
  const r = aleatorio(28122026);
  for (let k = 0; k < 2000; k++) {
    const lineas = facturaAleatoria(r).map((l) => ({ ...l, cantidad: Math.abs(l.cantidad) }));
    let [base, iva, ret] = [0, 0, 0];
    for (const l of lineas) {
      const pvp = d2(l.cantidad * l.precioUnitario);
      const b = d2(pvp - d2((pvp * l.descuentoPorcentaje) / 100));
      base = d2(base + b);
      iva = d2(iva + d2((b * l.tipoIva) / 100));
      ret = d2(ret + d2((b * l.tipoRetencion) / 100));
    }
    assert.deepEqual(totalesDe(lineas), [base, iva, ret, d2(base + iva - ret)], `factura ${k}`);
  }
});

test('A-1: Nueva factura calcula el IEEPNR con la mitad lejos de cero también en una factura normal', () => {
  const pagina = readFileSync(path.join(raiz, 'app/dashboard/facturas/nueva/page.tsx'), 'utf-8');
  assert.match(pagina, /calcularIeepnr\(kg, tipoIeepnr, \{ simetrico: true \}\)/);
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
