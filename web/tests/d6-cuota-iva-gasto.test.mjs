// D6 (B9-3-02): cuota de IVA exacta del proveedor en las facturas de gasto.
// Una línea de 21,50 € al 21 % da 4,51 €, pero el proveedor pone 4,52 € y cobra 26,02 €.
// El formulario deja escribir la cuota por línea (vacía = la calculada) y la manda como
// `cuotaIva`; el servidor la admite con 2 céntimos de margen sobre la calculada.
// Aquí se prueba la ayuda pura (lib/cuotaIvaGasto.ts) y que el formulario, el cálculo de
// totales y la pantalla de corregir la usan. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';
import { cuotaIvaAlCorregir, cuotaIvaCalculada, faltaEnCuotaIva, ivaDeLinea, MARGEN_CUOTA_IVA_CENT } from '../lib/cuotaIvaGasto.ts';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');

// C-D6-1: lo que hace el formulario con la cuota se ejecuta, no se busca en el texto.
// lib/cuotaIvaGasto.ts, lib/moneda.ts, lib/anios.ts y lib/compras.ts se transpilan aquí mismo (como en
// b9-3-01-redondeo-vista-previa.test.mjs); de lib/api.ts solo hace falta la clase del error.
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = mkdtempSync(path.join(tmpdir(), 'd6-cuota-'));
for (const nombre of ['cuotaIvaGasto', 'moneda', 'anios', 'compras']) {
  const js = ts
    .transpileModule(readFileSync(path.join(raiz, `lib/${nombre}.ts`), 'utf-8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    })
    .outputText.replace(/from ['"]\.\/(api|cuotaIvaGasto|anios)['"]/g, "from './$1.mjs'");
  writeFileSync(path.join(dir, `${nombre}.mjs`), js);
}
writeFileSync(path.join(dir, 'api.mjs'), 'export class ApiError extends Error {}\n');
const traer = (nombre) => import(pathToFileURL(path.join(dir, `${nombre}.mjs`)).href);
const ayuda = await traer('cuotaIvaGasto');
const { parseImporte } = await traer('moneda');
const { calcularLinea, calcularTotales } = await traer('compras');

/** Los valores de una línea del formulario, montados como en FormFacturaGasto.tsx (`valores`). */
const valorDeLinea = (l, signo) => ({
  cantidad: parseImporte(l.cantidad),
  precioUnitario: signo * parseImporte(l.precio) + 0,
  descuentoPorcentaje: l.descuento,
  tipoIva: l.tipoIva,
  tipoRetencion: 0,
  ...ayuda.cuotaIvaEscrita(l, signo, parseImporte),
});
const lineaForm = (extra = {}) => ({ descripcion: 'Género', cantidad: '1', precio: '21,50', descuento: 0, tipoIva: 21, cuotaIva: '', ...extra });

test('la cuota calculada: base × tipo con el redondeo del servidor (y su espejo en negativo)', () => {
  assert.equal(cuotaIvaCalculada(21.5, 21), 4.51);
  assert.equal(cuotaIvaCalculada(-21.5, 21), -4.51);
  assert.equal(cuotaIvaCalculada(100.05, 10), 10.01);
  assert.equal(cuotaIvaCalculada(21.5, 0), 0);
});

test('el IVA de la línea es la cuota escrita si la hay; si no, la calculada', () => {
  assert.equal(ivaDeLinea(4.51, 4.52), 4.52);
  assert.equal(ivaDeLinea(4.51, undefined), 4.51);
  assert.equal(ivaDeLinea(4.51, null), 4.51);
  // Una cuota que no se lee (NaN) no rompe el total: se avisa al guardar.
  assert.equal(ivaDeLinea(4.51, NaN), 4.51);
  assert.equal(ivaDeLinea(-4.51, -4.52), -4.52);
});

test('al corregir: la cuota solo se rellena si la guardada no es base × tipo', () => {
  assert.equal(cuotaIvaAlCorregir({ baseLine: 21.5, tipoIva: 21, ivaImporte: 4.52 }), 4.52);
  assert.equal(cuotaIvaAlCorregir({ baseLine: 21.5, tipoIva: 21, ivaImporte: 4.51 }), undefined);
  assert.equal(cuotaIvaAlCorregir({ baseLine: -21.5, tipoIva: 21, ivaImporte: -4.52 }), -4.52);
  assert.equal(cuotaIvaAlCorregir({ baseLine: -21.5, tipoIva: 21, ivaImporte: -4.51 }), undefined);
  // Sin IVA (exenta, inversión del sujeto pasivo, intracomunitaria): nunca hay cuota escrita.
  assert.equal(cuotaIvaAlCorregir({ baseLine: 100, tipoIva: 0, ivaImporte: 0 }), undefined);
});

test('la comprobación del formulario es la del servidor: 2 céntimos, sin cero ni signo contrario', () => {
  assert.equal(MARGEN_CUOTA_IVA_CENT, 2);
  assert.equal(faltaEnCuotaIva(4.52, 4.51), null);
  assert.equal(faltaEnCuotaIva(4.53, 4.51), null);
  assert.equal(faltaEnCuotaIva(4.49, 4.51), null);
  assert.equal(faltaEnCuotaIva(-4.52, -4.51), null);
  const fuera = faltaEnCuotaIva(4.54, 4.51);
  assert.match(fuera, /4,51 €/);
  assert.match(fuera, /2 céntimos/);
  assert.ok(faltaEnCuotaIva(4.48, 4.51));
  // Línea sin IVA: no admite cuota escrita (un 0 no molesta).
  assert.match(faltaEnCuotaIva(0.01, 0), /no lleva IVA/);
  assert.equal(faltaEnCuotaIva(0, 0), null);
  // Con IVA, ni cero ni de signo contrario, aunque quepa en el margen.
  assert.ok(faltaEnCuotaIva(0, 0.01));
  assert.ok(faltaEnCuotaIva(-0.01, 0.01));
  assert.ok(faltaEnCuotaIva(NaN, 4.51));
});

test('C-D6-3: con tipo de IVA mayor que 0 y cuota calculada 0,00 €, el aviso no dice que la línea no lleva IVA', () => {
  // 0,02 € al 21 % (o un descuento del 100 %): la calculada redondea a 0,00 y no admite cuota escrita.
  const aviso = faltaEnCuotaIva(0.01, cuotaIvaCalculada(0.02, 21), 21);
  assert.doesNotMatch(aviso, /no lleva IVA/);
  assert.match(aviso, /La cuota de IVA calculada de esta línea es 0,00 €/);
  assert.match(aviso, /no admite una cuota escrita/);
  assert.equal(faltaEnCuotaIva(0, 0, 21), null);
  // Al 0 % (o sin decir el tipo) se conserva el aviso de siempre.
  assert.match(faltaEnCuotaIva(0.01, 0, 0), /no lleva IVA/);
  // El formulario pasa el tipo de la línea.
  assert.match(leer('../components/compras/FormFacturaGasto.tsx'), /faltaEnCuotaIva\(signo \* escrita, cuotaCalculada\(i\), lineas\[i\]\.tipoIva\)/);
});

test('C-D6-1: la cuota escrita se manda con el signo de la línea, y solo si hay algo escrito en una línea con IVA', () => {
  assert.deepEqual(ayuda.cuotaIvaEscrita(lineaForm({ cuotaIva: '4,52' }), 1, parseImporte), { cuotaIva: 4.52 });
  // Abono por diferencias: se escribe en positivo y «Reduce el importe» le pone el signo menos (el servidor da 400 si llega +4,52 con precio -21,50).
  assert.deepEqual(ayuda.cuotaIvaEscrita(lineaForm({ cuotaIva: '4,52' }), -1, parseImporte), { cuotaIva: -4.52 });
  // Vacía, con espacios o en una línea al 0 %: no va en el cuerpo.
  assert.deepEqual(ayuda.cuotaIvaEscrita(lineaForm(), 1, parseImporte), {});
  assert.deepEqual(ayuda.cuotaIvaEscrita(lineaForm({ cuotaIva: '   ' }), -1, parseImporte), {});
  assert.deepEqual(ayuda.cuotaIvaEscrita(lineaForm({ tipoIva: 0, cuotaIva: '4,52' }), 1, parseImporte), {});
  // Lo que no se lee llega como NaN (se avisa al guardar), y un 0 en un abono no sale como -0.
  assert.ok(Number.isNaN(ayuda.cuotaIvaEscrita(lineaForm({ cuotaIva: 'abc' }), 1, parseImporte).cuotaIva));
  assert.ok(Object.is(ayuda.cuotaIvaEscrita(lineaForm({ cuotaIva: '0' }), -1, parseImporte).cuotaIva, 0));
});

test('C-D6-1: el total de la línea y de la factura salen de la cuota escrita (21,50 al 21 % con «4,52»: 26,02)', () => {
  const con = valorDeLinea(lineaForm({ cuotaIva: '4,52' }), 1);
  assert.deepEqual(calcularLinea(con), { base: 21.5, iva: 4.52, retencion: 0 });
  const t = calcularTotales([con]);
  assert.deepEqual([t.base, t.iva, t.total], [21.5, 4.52, 26.02]);
  assert.deepEqual(t.ivaPorTipo, [{ tipo: 21, base: 21.5, cuota: 4.52 }]);
  // En un abono (signo -1): -4,52 y -26,02.
  const abono = valorDeLinea(lineaForm({ cuotaIva: '4,52' }), -1);
  assert.equal(abono.precioUnitario, -21.5);
  assert.equal(abono.cuotaIva, -4.52);
  const ta = calcularTotales([abono]);
  assert.deepEqual([ta.base, ta.iva, ta.total], [-21.5, -4.52, -26.02]);
  // Sin cuota escrita, o al 0 %: la calculada, y el cuerpo va sin cuotaIva.
  const sin = valorDeLinea(lineaForm(), 1);
  assert.ok(!('cuotaIva' in sin));
  assert.deepEqual([calcularTotales([sin]).iva, calcularTotales([sin]).total], [4.51, 26.01]);
  const exenta = valorDeLinea(lineaForm({ tipoIva: 0, cuotaIva: '4,52' }), 1);
  assert.ok(!('cuotaIva' in exenta));
  assert.deepEqual([calcularTotales([exenta]).iva, calcularTotales([exenta]).total], [0, 21.5]);
  // Dos líneas, cada una con su cuota.
  const dos = calcularTotales([con, valorDeLinea(lineaForm({ precio: '10', cuotaIva: '2,11' }), 1)]);
  assert.deepEqual([dos.base, dos.iva, dos.total], [31.5, 6.63, 38.13]);
});

test('C-D6-1: cambiar cantidad, precio, descuento o tipo vacía la cuota escrita; lo demás la conserva', () => {
  const l = lineaForm({ clave: 7, cuotaIva: '4,52' });
  assert.deepEqual([...ayuda.CAMBIA_LA_CUOTA_IVA], ['cantidad', 'precio', 'descuento', 'tipoIva']);
  assert.deepEqual(ayuda.conCambiosDeLinea(l, { precio: '30' }), { ...l, precio: '30', cuotaIva: '' });
  assert.deepEqual(ayuda.conCambiosDeLinea(l, { cantidad: '2' }), { ...l, cantidad: '2', cuotaIva: '' });
  assert.deepEqual(ayuda.conCambiosDeLinea(l, { descuento: 10 }), { ...l, descuento: 10, cuotaIva: '' });
  assert.deepEqual(ayuda.conCambiosDeLinea(l, { tipoIva: 10 }), { ...l, tipoIva: 10, cuotaIva: '' });
  // La descripción, la retención o la propia cuota no la vacían.
  assert.deepEqual(ayuda.conCambiosDeLinea(l, { descripcion: 'Portes' }), { ...l, descripcion: 'Portes' });
  assert.deepEqual(ayuda.conCambiosDeLinea(l, { tipoRetencion: 15 }), { ...l, tipoRetencion: 15 });
  assert.deepEqual(ayuda.conCambiosDeLinea(l, { cuotaIva: '4,53' }), { ...l, cuotaIva: '4,53' });
  // Si el mismo cambio trae precio y cuota (una lectura), manda la cuota que trae.
  assert.deepEqual(ayuda.conCambiosDeLinea(l, { precio: '30', cuotaIva: '6,31' }), { ...l, precio: '30', cuotaIva: '6,31' });
  // No toca la línea que recibe.
  assert.equal(l.cuotaIva, '4,52');
});

test('C-D6-1: la cuota de la original que trae el abono espejo va en positivo, y solo si es la escrita', () => {
  assert.equal(ayuda.cuotaIvaEnPositivo({ baseLine: 21.5, tipoIva: 21, ivaImporte: 4.52 }), 4.52);
  // Línea guardada de un abono: base -21,50 e IVA -4,52 → el campo se abre con 4,52.
  assert.equal(ayuda.cuotaIvaEnPositivo({ baseLine: -21.5, tipoIva: 21, ivaImporte: -4.52 }), 4.52);
  assert.equal(ayuda.cuotaIvaEnPositivo({ baseLine: 21.5, tipoIva: 21, ivaImporte: 4.51 }), undefined);
  assert.equal(ayuda.cuotaIvaEnPositivo({ baseLine: -21.5, tipoIva: 21, ivaImporte: -4.51 }), undefined);
  assert.equal(ayuda.cuotaIvaEnPositivo({ baseLine: 100, tipoIva: 0, ivaImporte: 0 }), undefined);
});

test('el formulario usa esa ayuda (no una copia): campo «Cuota de IVA» por línea y enlace del error del servidor', () => {
  const form = leer('../components/compras/FormFacturaGasto.tsx');
  assert.match(form, /id=\{`fg-lcuota-\$\{l\.clave\}`\}/);
  assert.match(form, /Cuota de IVA/);
  // El error del servidor (lineas.N.cuotaIva) lleva al campo.
  assert.match(form, /cuotaIva: 'fg-lcuota'/);
  // Las tres piezas probadas arriba son las que llama el formulario, y no queda copia de su lógica.
  assert.match(form, /\.\.\.cuotaIvaEscrita\(l, signo, parseImporte\)/);
  assert.match(form, /conCambiosDeLinea\(l, cambios\)/);
  assert.match(form, /cuotaIva: numeroATexto\(cuotaIvaEnPositivo\(l\)\)/);
  assert.doesNotMatch(form, /parseImporte\(l\.cuotaIva\)/);
  assert.doesNotMatch(form, /CAMBIA_LA_CUOTA\.some/);
  // Se manda solo la escrita.
  assert.match(form, /valores\[i\]\.cuotaIva !== undefined \? \{ cuotaIva: valores\[i\]\.cuotaIva \} : \{\}/);
  assert.match(form, /faltaEnCuotaIva\(/);
});

test('la pantalla de corregir conserva la cuota escrita (el servidor rehace las líneas al guardar)', () => {
  const pagina = leer('../app/dashboard/compras/[id]/editar/page.tsx');
  assert.match(pagina, /cuotaIvaAlCorregir\(l\)/);
  const cuerpo = leer('../lib/rectificativasGasto.ts');
  assert.match(cuerpo, /export interface LineaCuerpo \{[^}]*cuotaIva\?: number;/s);
});
