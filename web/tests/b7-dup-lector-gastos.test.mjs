// B7-DUP: el lector de gastos dice si la factura ya está grabada y qué coincide.
//  - Duplicada (mismo proveedor y número): bloquea, con el texto del servidor.
//  - Posible repetida (mismo proveedor, importe y fecha con otro número): aviso
//    ámbar que no bloquea, con enlace a la factura grabada.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { textoBloqueoDuplicada, textoDuplicada, textoPosibleRepetida } from '../lib/facturaRepetida.ts';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');

test('la duplicada se cuenta con el texto del servidor (número, proveedor e importe)', () => {
  const mensaje = 'Esta factura ya está grabada (G-1): número de factura repetido (F2026/0012), mismo proveedor (Nombre SL) y mismo importe (1.210,00 €).';
  const d = { facturaId: 'f1', numeroCompleto: 'G-1', coincide: { numero: true, proveedor: true, importe: true }, mensaje };
  assert.equal(textoDuplicada(d), mensaje);
  assert.equal(textoBloqueoDuplicada(d), `${mensaje} No se registra dos veces. Si el número se leyó mal, corrígelo.`);
  // /extraer-ia y un servidor anterior solo mandan el id y el registro.
  assert.equal(textoDuplicada({ facturaId: 'f1', numeroCompleto: 'G-1' }), 'Esta factura ya está grabada (G-1).');
});

test('la posible repetida dice cuál es la grabada, con la fecha y el importe con punto de miles', () => {
  const p = { facturaId: 'f3', numeroCompleto: 'G-3', numeroFacturaProveedor: 'A-77', fecha: '2026-03-04', total: 1210, otras: 0, proveedor: 'Nombre SL' };
  assert.equal(
    textoPosibleRepetida(p),
    'Puede que esta factura ya esté grabada: es del mismo proveedor (Nombre SL), con el mismo importe y la misma fecha que la G-3 (nº A-77, del 04/03/2026, 1.210,00 €).',
  );
  // Sin número en la grabada y con más de una.
  assert.equal(
    textoPosibleRepetida({ ...p, numeroFacturaProveedor: null, otras: 2 }),
    'Puede que esta factura ya esté grabada: es del mismo proveedor (Nombre SL), con el mismo importe y la misma fecha que la G-3 (del 04/03/2026, 1.210,00 €). Hay 2 más con el mismo proveedor, importe y fecha.',
  );
});

test('los tipos: duplicada con lo que coincide y posibleRepetida, en lib/compras.ts', () => {
  const compras = leer('../lib/compras.ts');
  assert.match(compras, /export interface DuplicadaGasto \{[^}]*coincide\?: \{ numero: boolean; proveedor: boolean; importe: boolean \| null \};[^}]*mensaje\?: string;/s);
  assert.match(compras, /export interface PosibleRepetidaGasto \{[^}]*facturaId: string;[^}]*numeroFacturaProveedor: string \| null;[^}]*fecha: string;[^}]*total: number;[^}]*otras: number;/s);
  assert.match(compras, /duplicada: DuplicadaGasto \| null;/);
  assert.match(compras, /posibleRepetida\?: PosibleRepetidaGasto \| null;/);
});

test('la pantalla pinta el texto nuevo del bloqueo y ya no el antiguo', () => {
  const pagina = leer('../app/dashboard/compras/lector-gastos/page.tsx');
  assert.doesNotMatch(pagina, /Ya registraste esta factura/);
  assert.match(pagina, /\{textoDuplicada\(leido\.duplicada\)\}/);
  assert.match(pagina, /mensaje: textoBloqueoDuplicada\(leido\.duplicada\)/);
  // La duplicada sigue bloqueando: sin casilla mientras el número sea el leído.
  assert.match(pagina, /conCasilla=\{!leido\.duplicada \|\| numeroCambiado\}/);
  assert.match(pagina, /sinArreglo=\{leido\.duplicada \? \['numero'\] : \[\]\}/);
});

test('la posible repetida: aviso ámbar con enlace a la grabada, que no bloquea', () => {
  const pagina = leer('../app/dashboard/compras/lector-gastos/page.tsx');
  const trozo = /\{!leido\.duplicada && leido\.posibleRepetida && \(([\s\S]*?)\n {14}\)\}/.exec(pagina)?.[1];
  assert.ok(trozo, 'no está el aviso de la posible repetida');
  assert.match(trozo, /border-amber-200 bg-amber-50/);
  assert.match(trozo, /textoPosibleRepetida\(leido\.posibleRepetida\)/);
  // B7-DUP-R1: no se repite el texto que ya trae el panel.
  assert.match(trozo, /startsWith\('Puede que esta factura ya esté grabada'\)/);
  assert.match(trozo, /href=\{`\/dashboard\/compras\/\$\{leido\.posibleRepetida\.facturaId\}`\}/);
  assert.match(trozo, /si es otra factura, puedes registrarla/);
  // No bloquea: no entra en numeroDuplicado, ni quita la casilla, ni marca el número como sin arreglo.
  assert.doesNotMatch(pagina, /numeroDuplicado=\{\s*leido\.posibleRepetida/);
  assert.doesNotMatch(pagina, /conCasilla=\{[^}]*posibleRepetida/);
  assert.doesNotMatch(pagina, /sinArreglo=\{[^}]*posibleRepetida/);
});
