// B8-DUP-01: el alta y la corrección a mano de una factura de gasto avisan de la
// posible repetida (mismo proveedor, importe y fecha con otro número), igual que
// el lector. Solo es un aviso ámbar con enlace: no bloquea ni cambia lo que se guarda.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rutaPosibleRepetida } from '../lib/facturaRepetida.ts';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
const BASE = { modo: 'alta', proveedorId: 'p1', fecha: '2026-03-04', total: 242, numero: ' B-01 ' };

test('la consulta lleva proveedor, fecha, total a pagar y número; al corregir, la propia factura', () => {
  assert.equal(rutaPosibleRepetida(BASE), '/expense-invoices/posible-repetida?supplierId=p1&fecha=2026-03-04&total=242.00&numero=B-01');
  assert.equal(rutaPosibleRepetida({ ...BASE, numero: '' }), '/expense-invoices/posible-repetida?supplierId=p1&fecha=2026-03-04&total=242.00');
  assert.equal(
    rutaPosibleRepetida({ ...BASE, modo: 'editar', facturaId: 'f 9', total: 1210.1 }),
    '/expense-invoices/posible-repetida?supplierId=p1&fecha=2026-03-04&total=1210.10&numero=B-01&excluirId=f+9',
  );
  // Un abono se compara con su total en negativo.
  assert.match(rutaPosibleRepetida({ ...BASE, total: -60.5 }), /&total=-60\.50&/);
});

test('no se consulta en el lector, ni sin proveedor dado de alta, fecha o total', () => {
  assert.equal(rutaPosibleRepetida({ ...BASE, modo: 'lector' }), null);
  assert.equal(rutaPosibleRepetida({ ...BASE, proveedorId: null }), null);
  assert.equal(rutaPosibleRepetida({ ...BASE, fecha: '' }), null);
  assert.equal(rutaPosibleRepetida({ ...BASE, fecha: '04/03/2026' }), null);
  assert.equal(rutaPosibleRepetida({ ...BASE, total: 0 }), null);
  assert.equal(rutaPosibleRepetida({ ...BASE, total: NaN }), null);
});

test('el formulario consulta con retardo y solo con la ruta de rutaPosibleRepetida', () => {
  const form = leer('../components/compras/FormFacturaGasto.tsx');
  assert.match(form, /rutaPosibleRepetida\(\{\s*modo,\s*proveedorId: proveedorIdActual,/);
  const efecto = /\/\/ B8-DUP-01[\s\S]*?\}, \[rutaRepetida\]\);/.exec(form)?.[0];
  assert.ok(efecto, 'no está el efecto de la posible repetida');
  assert.match(efecto, /if \(!rutaRepetida\) return;/);
  assert.match(efecto, /setTimeout\(/);
  assert.match(efecto, /apiFetch<[^>]*>\(companyPath\(rutaRepetida\)\)/);
  assert.match(efecto, /clearTimeout\(/);
  // Si la consulta falla no se dice nada: es solo un aviso.
  assert.match(efecto, /\.catch\(\(\) => /);
  assert.doesNotMatch(efecto, /setError\(/);
});

test('pinta el recuadro ámbar con el texto del lector y el enlace a la grabada, sin bloquear', () => {
  const form = leer('../components/compras/FormFacturaGasto.tsx');
  const trozo = /\{posibleRepetida && \(([\s\S]*?)\n {6}\)\}/.exec(form)?.[1];
  assert.ok(trozo, 'no está el aviso de la posible repetida');
  assert.match(trozo, /border-amber-200 bg-amber-50/);
  assert.match(trozo, /textoPosibleRepetida\(posibleRepetida\)/);
  assert.match(trozo, /href=\{`\/dashboard\/compras\/\$\{encodeURIComponent\(posibleRepetida\.facturaId\)\}`\}/);
  assert.match(trozo, /Si es otra factura, puedes guardarla/);
  // No bloquea: ni entra en el motivo del bloqueo ni desactiva el botón.
  assert.match(form, /const motivoBloqueo = bloqueoDuplicada \?\? bloqueado \?\? faltaAltaProveedor;/);
  assert.doesNotMatch(form, /disabled=\{[^}]*posibleRepetida/);
});
