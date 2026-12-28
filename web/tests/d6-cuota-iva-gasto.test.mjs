// D6 (B9-3-02): cuota de IVA exacta del proveedor en las facturas de gasto.
// Una línea de 21,50 € al 21 % da 4,51 €, pero el proveedor pone 4,52 € y cobra 26,02 €.
// El formulario deja escribir la cuota por línea (vacía = la calculada) y la manda como
// `cuotaIva`; el servidor la admite con 2 céntimos de margen sobre la calculada.
// Aquí se prueba la ayuda pura (lib/cuotaIvaGasto.ts) y que el formulario, el cálculo de
// totales y la pantalla de corregir la usan. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cuotaIvaAlCorregir, cuotaIvaCalculada, faltaEnCuotaIva, ivaDeLinea, MARGEN_CUOTA_IVA_CENT } from '../lib/cuotaIvaGasto.ts';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');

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

test('el cálculo de totales del formulario (lib/compras.ts) usa la cuota escrita de la línea', () => {
  const compras = leer('../lib/compras.ts');
  assert.match(compras, /export interface LineaParaCalculo \{[^}]*cuotaIva\?: number;/s);
  assert.match(compras, /iva: ivaDeLinea\(cuotaIvaCalculada\(base, l\.tipoIva\), l\.cuotaIva\)/);
});

test('el formulario: campo «Cuota de IVA» por línea, se manda solo si se escribe y se vacía al cambiar la base o el tipo', () => {
  const form = leer('../components/compras/FormFacturaGasto.tsx');
  assert.match(form, /id=\{`fg-lcuota-\$\{l\.clave\}`\}/);
  assert.match(form, /Cuota de IVA/);
  // Se manda solo la escrita.
  assert.match(form, /valores\[i\]\.cuotaIva !== undefined \? \{ cuotaIva: valores\[i\]\.cuotaIva \} : \{\}/);
  // El error del servidor (lineas.N.cuotaIva) lleva al campo.
  assert.match(form, /cuotaIva: 'fg-lcuota'/);
  // Cambiar cantidad, precio, descuento o tipo vacía la cuota escrita (quedaría vieja y el servidor daría 400).
  assert.match(form, /CAMBIA_LA_CUOTA\.some\(\(k\) => k in cambios\)/);
  assert.match(form, /faltaEnCuotaIva\(/);
});

test('la pantalla de corregir conserva la cuota escrita (el servidor rehace las líneas al guardar)', () => {
  const pagina = leer('../app/dashboard/compras/[id]/editar/page.tsx');
  assert.match(pagina, /cuotaIvaAlCorregir\(l\)/);
  const cuerpo = leer('../lib/rectificativasGasto.ts');
  assert.match(cuerpo, /export interface LineaCuerpo \{[^}]*cuotaIva\?: number;/s);
});
