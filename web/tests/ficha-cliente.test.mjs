/**
 * Importes de la ficha del cliente (lib/fichaCliente.ts): los calcula el
 * servidor con las reglas del panel. La pantalla no suma ni decide el estado
 * por su cuenta, que es como se equivocaba con los cobros parciales, las
 * facturas sustituidas y los abonos.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cifrasCuadran, claseEstadoCobro, porcentajeCobrado } from '../lib/fichaCliente.ts';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const ficha = leer('../app/dashboard/clientes/[id]/page.tsx');

test('el porcentaje es lo cobrado de lo que se debía cobrar', () => {
  assert.equal(porcentajeCobrado({ cobrado: 900, pendiente: 310 }), 74);
  assert.equal(porcentajeCobrado({ cobrado: 0, pendiente: 100 }), 0);
  assert.equal(porcentajeCobrado({ cobrado: 100, pendiente: 0 }), 100);
  // Sin nada que cobrar, y con solo la devolución de un abono en el periodo.
  assert.equal(porcentajeCobrado({ cobrado: 0, pendiente: 0 }), 0);
  assert.equal(porcentajeCobrado({ cobrado: -48.4, pendiente: 0 }), 0);
  assert.equal(porcentajeCobrado({ cobrado: -10, pendiente: 5 }), 0);
  // Queda algo pendiente: nunca 100.
  assert.equal(porcentajeCobrado({ cobrado: 9999, pendiente: 1 }), 99);
});

test('cada estado con su color, y uno desconocido en neutro', () => {
  assert.match(claseEstadoCobro('Cobrada'), /emerald/);
  assert.match(claseEstadoCobro('Vencida'), /rose/);
  assert.match(claseEstadoCobro('Cobrada en parte'), /amber/);
  assert.match(claseEstadoCobro('Pendiente de cobro'), /amber/);
  assert.match(claseEstadoCobro('Rectificativa'), /violet/);
  assert.match(claseEstadoCobro('Sustituida'), /slate/);
  assert.match(claseEstadoCobro('Anulada'), /slate/);
});

test('la ficha enseña los totales y el estado del servidor, sin sumar por su cuenta', () => {
  assert.doesNotMatch(ficha, /reduce\(|'PAID'|'Pagada'/);
  for (const t of ['facturado', 'cobrado', 'pendiente']) assert.match(ficha, new RegExp(`totales\\.${t}`));
  assert.match(ficha, /\{factura\.estado\}/);
  assert.match(ficha, /importe\(factura\.pendiente\)/);
});

test('los importes van en la moneda de la empresa, no siempre en euros', () => {
  assert.doesNotMatch(ficha, /currency: 'EUR'|\(€\)/);
  assert.match(ficha, /formatoImporte\(n, datos\?\.monedaCuenta\)/);
});

test('solo dice «Cliente no encontrado» si no existe; si falla la carga, dice el fallo', () => {
  assert.match(ficha, /\{error \?\? 'Cliente no encontrado'\}/);
});

test('con un año elegido, si un abono de otra fecha descuadra las tres cifras, lo explica', () => {
  assert.equal(cifrasCuadran({ facturado: 1210, cobrado: 0, pendiente: 1089 }), false);
  assert.equal(cifrasCuadran({ facturado: 0.3, cobrado: 0.1, pendiente: 0.2 }), true);
  assert.match(ficha, /selectedYear !== null && !cifrasCuadran\(totales\)/);
});
