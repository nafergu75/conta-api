// D5: al registrar desde el lector de gastos, el servidor vuelve a mirar si hay una factura
// parecida ya grabada (mismo proveedor, importe y fecha con otro número). Si la hay y no se ha
// confirmado, responde 400 FALTA_REVISION con `posibleRepetida`. El formulario enseña cuál es, con
// una casilla, y al volver a guardar manda `repetidaVista` con el id de ESA factura: si aparece
// otra parecida distinta, la casilla sale sin marcar.
//
// Lo que decide vive en lib/compras.ts: se transpila aquí y se EJECUTA (como en d6). Del
// formulario se comprueba que usa esas funciones. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(path.join(tmpdir(), 'd5-repetida-'));
for (const nombre of ['cuotaIvaGasto', 'moneda', 'anios', 'compras']) {
  const js = ts
    .transpileModule(readFileSync(path.join(raiz, `lib/${nombre}.ts`), 'utf-8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    })
    .outputText.replace(/from ['"]\.\/(api|cuotaIvaGasto|anios)['"]/g, "from './$1.mjs'");
  writeFileSync(path.join(dir, `${nombre}.mjs`), js);
}
writeFileSync(
  path.join(dir, 'api.mjs'),
  'export class ApiError extends Error { constructor(m, status, detalles) { super(m); this.status = status; this.detalles = detalles; } }\n',
);
const { ApiError } = await import(pathToFileURL(path.join(dir, 'api.mjs')).href);
const lib = await import(pathToFileURL(path.join(dir, 'compras.mjs')).href);

const G3 = { facturaId: 'f3', numeroCompleto: 'G-3', numeroFacturaProveedor: 'A-77', fecha: '2026-03-04', total: 242, otras: 0, proveedor: 'Imprenta Levante SL', mensaje: 'x' };
const falta = (detalles, status = 400) => new ApiError('Marca que has revisado los datos señalados antes de registrar.', status, detalles);

test('reconoce el 400 que pide confirmar una factura parecida, y solo ese', () => {
  assert.deepEqual(lib.repetidaPorConfirmar(falta({ codigo: 'FALTA_REVISION', motivo: 'POSIBLE_REPETIDA', posibleRepetida: G3 })), G3);
  // El «He revisado» de los datos marcados al leer (sin parecida) sigue siendo un error normal.
  assert.equal(lib.repetidaPorConfirmar(falta({ codigo: 'FALTA_REVISION' })), null);
  assert.equal(lib.repetidaPorConfirmar(falta({ codigo: 'FALTA_REVISION', posibleRepetida: { numeroCompleto: 'G-3' } })), null);
  assert.equal(lib.repetidaPorConfirmar(falta({ codigo: 'VALIDACION_LECTURA', posibleRepetida: G3 })), null);
  assert.equal(lib.repetidaPorConfirmar(falta({ codigo: 'FALTA_REVISION', posibleRepetida: G3 }, 409)), null);
  assert.equal(lib.repetidaPorConfirmar(falta(undefined)), null);
  assert.equal(lib.repetidaPorConfirmar(new Error('sin conexión')), null);
});

test('la confirmación va con el id de la factura parecida concreta', () => {
  assert.deepEqual(lib.confirmacionRepetida(G3, 'f3'), { repetidaVista: 'f3' });
  // Sin marcar, o marcada para otra distinta de la que se enseña ahora: no se confirma nada.
  assert.deepEqual(lib.confirmacionRepetida(G3, null), {});
  assert.deepEqual(lib.confirmacionRepetida({ ...G3, facturaId: 'f9' }, 'f3'), {});
  assert.deepEqual(lib.confirmacionRepetida(null, 'f3'), {});
});

test('G1-02: el «He revisado» del panel va con el id de la parecida que se enseñó', () => {
  const aviso = [{ nivel: 'revisar', mensaje: 'x' }];
  assert.deepEqual(lib.repetidaVistaAlLeer(G3, aviso, true), { repetidaVista: 'f3' });
  // Sin marcar, sin parecida, o marcado por otro motivo (el panel no avisaba de ella): no se confirma nada.
  assert.deepEqual(lib.repetidaVistaAlLeer(G3, aviso, false), {});
  assert.deepEqual(lib.repetidaVistaAlLeer(null, aviso, true), {});
  assert.deepEqual(lib.repetidaVistaAlLeer(undefined, undefined, true), {});
  assert.deepEqual(lib.repetidaVistaAlLeer(G3, [{ nivel: 'revisar', mensaje: 'El QR no se lee.' }], true), {});
  assert.deepEqual(lib.repetidaVistaAlLeer({ ...G3, mensaje: undefined }, aviso, true), {});
  // La página lo manda con lo demás de la lectura; lo marcado después en el formulario manda sobre ello.
  const pagina = readFileSync(path.join(raiz, 'app/dashboard/compras/lector-gastos/page.tsx'), 'utf-8');
  assert.match(pagina, /revisado: revisadoEnviado,[\s\S]{0,200}\.\.\.repetidaVistaAlLeer\(leido\.posibleRepetida, infoPanel\.generales, revisado\),/);
});

test('el formulario enseña la parecida con su casilla y manda la confirmación al registrar', () => {
  const form = readFileSync(path.join(raiz, 'components/compras/FormFacturaGasto.tsx'), 'utf-8');
  assert.match(form, /repetidaPorConfirmar\(err\)/);
  // Se manda en el POST del lector.
  assert.match(form, /'\/gastos-extractor\/confirmar'\), \{ method: 'POST', body: JSON\.stringify\(\{ \.\.\.cuerpo, \.\.\.confirmacionRepetida\(repetidaAlGuardar, repetidaVistaId\), \.\.\.ex \}\)/);
  const trozo = /\{repetidaAlGuardar && \(([\s\S]*?)\n {6}\)\}/.exec(form)?.[1];
  assert.ok(trozo, 'no está el aviso de la parecida al guardar');
  assert.match(trozo, /textoPosibleRepetida\(repetidaAlGuardar\)/);
  assert.match(trozo, /href=\{`\/dashboard\/compras\/\$\{encodeURIComponent\(repetidaAlGuardar\.facturaId\)\}`\}/);
  assert.match(trozo, /type="checkbox"/);
  assert.match(trozo, /checked=\{repetidaVistaId === repetidaAlGuardar\.facturaId\}/);
  assert.match(trozo, /He revisado: es otra factura/);
  // Si cambia el proveedor, la fecha o el total, lo confirmado deja de valer.
  assert.match(form, /setRepetidaAlGuardar\(null\);\s*setRepetidaVistaId\(null\);\s*\}, \[proveedorIdActual, fechaEmision, totales\.total\]\);/);
});
