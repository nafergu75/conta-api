// Lo que ya se cobró, se pagó o se devolvió en la app antes de traer la contabilidad: la lista y el
// detalle dicen qué pasó, sin signo menos, y en qué ficha está. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { yaMovido } from '../lib/yaMovido.ts';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eur = (n) => `${n} €`;

test('cobrado o pagado: en la ficha de la factura o en la de su rectificativa', () => {
  const venta = yaMovido({ tipo: 'COBRO', enFactura: 210 }, eur);
  assert.equal(venta.corto, '210 € ya cobrados en la app');
  assert.match(venta.largo, /^210 € ya se cobraron .* en Ventas, en la ficha de la factura o en la de su rectificativa\.$/);
  const compra = yaMovido({ tipo: 'PAGO', enFactura: 210 }, eur);
  assert.equal(compra.corto, '210 € ya pagados en la app');
  assert.match(compra.largo, /^210 € ya se pagaron .* en Compras, /);
});

test('una devolución no se anuncia como un cobro ni sale en negativo, y está en el abono', () => {
  const venta = yaMovido({ tipo: 'COBRO', enFactura: -121 }, eur);
  assert.equal(venta.corto, '121 € ya devueltos al cliente');
  assert.match(venta.largo, /^121 € ya se devolvieron al cliente .* en Ventas, en la ficha del abono\.$/);
  const compra = yaMovido({ tipo: 'PAGO', enFactura: -50 }, eur);
  assert.equal(compra.corto, '50 € ya devueltos por el proveedor');
  assert.match(compra.largo, /^50 € ya los devolvió el proveedor.* en Compras, en la ficha del abono\.$/);
});

test('sin nada antes (o con un servidor que aún no lo manda), no sale nada', () => {
  assert.equal(yaMovido({ tipo: 'COBRO', enFactura: 0 }, eur), null);
  assert.equal(yaMovido({ tipo: 'COBRO' }, eur), null);
});

test('la lista y el detalle usan ese texto', () => {
  const f = readFileSync(path.join(raiz, 'app/dashboard/contabilidad/arranque/Pendientes.tsx'), 'utf-8');
  assert.equal(f.match(/yaMovido\(/g)?.length, 2);
  assert.doesNotMatch(f, /en la propia factura/);
});
