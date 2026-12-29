// La papelera de Clientes no hacía nada: el botón no tenía acción. Ahora borra como la de
// Proveedores: pregunta, borra y, si el servidor dice que no (409: tiene facturas o movimientos),
// ofrece desactivarlo. Un cliente desactivado deja de salir al facturar y se vuelve a activar
// en su ficha. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
/** El trozo de `texto` que va desde `desde` hasta `hasta` (sin incluirlo). */
function trozo(texto, desde, hasta) {
  const i = texto.indexOf(desde);
  assert.notEqual(i, -1, `no se encuentra «${desde}»`);
  const j = texto.indexOf(hasta, i + desde.length);
  assert.notEqual(j, -1, `no se encuentra «${hasta}» después de «${desde}»`);
  return texto.slice(i, j);
}

const LISTADO = '../app/dashboard/clientes/page.tsx';

test('la papelera pregunta y borra el cliente de esa tarjeta', () => {
  const fuente = leer(LISTADO);
  const borrar = trozo(fuente, 'const borrar = async', 'const desactivar = async');
  assert.match(borrar, /if \(!confirm\(/);
  assert.match(borrar, /companyPath\(`\/clientes\/\$\{encodeURIComponent\(c\.id\)\}`\), \{ method: 'DELETE' \}/);
  assert.match(fuente, /onClick=\{\(\) => borrar\(cliente\)\}/);
});

test('solo la ve quien puede escribir en ventas', () => {
  const tarjeta = trozo(leer(LISTADO), 'filtered.map((cliente) => (', '<Trash size={16} />');
  const guarda = tarjeta.lastIndexOf('{puedeCrear && (');
  assert.ok(guarda > 0 && guarda < tarjeta.lastIndexOf('<button'), 'la papelera no está dentro de {puedeCrear && ( … )}');
});

test('con facturas ofrece desactivarlo, salvo si la desactivada es la empresa', () => {
  const fuente = leer(LISTADO);
  const borrar = trozo(fuente, 'const borrar = async', 'const desactivar = async');
  assert.match(borrar, /desactivar: borradoConAlternativa\(e\) && c\.activo !== false \? c : undefined/);
  const desactivar = trozo(fuente, 'const desactivar = async', 'const filtered');
  assert.match(desactivar, /method: 'PUT', body: JSON\.stringify\(\{ activo: false \}\)/);
});

test('el desactivado se distingue en el listado y se vuelve a activar en su ficha', () => {
  assert.match(leer(LISTADO), /cliente\.activo === false && <span[^>]*>Inactivo<\/span>/);
  const ficha = leer('../app/dashboard/clientes/[id]/DatosFiscalesCliente.tsx');
  assert.match(ficha, /activo: cliente\.activo !== false,/);
  assert.match(ficha, /type="checkbox" checked=\{d\.activo\}/);
});

test('al facturar no salen los desactivados, salvo el que ya tiene la factura', async () => {
  assert.ok(existsSync(new URL('../lib/clientes.ts', import.meta.url)), 'falta lib/clientes.ts');
  const { clientesParaFacturar } = await import('../lib/clientes.ts');
  const lista = [{ id: 'a' }, { id: 'b', activo: false }, { id: 'c', activo: true }];
  assert.deepEqual(clientesParaFacturar(lista, '').map((c) => c.id), ['a', 'c']);
  assert.deepEqual(clientesParaFacturar(lista, 'b').map((c) => c.id), ['a', 'b', 'c']);
  assert.match(leer('../app/dashboard/facturas/nueva/page.tsx'), /const seleccionables = clientesParaFacturar\(clientes, clienteId\);/);
  assert.match(leer('../app/dashboard/facturas/nueva/page.tsx'), /\{seleccionables\.map\(\(c\) => \(/);
});

test('el lector de ventas solo ofrece clientes activos', () => {
  assert.match(leer('../components/lector/AvisoTerceroNuevo.tsx'), /\/clientes\/buscar\?activos=true&limit=8/);
});

test('se piden todos los clientes, no solo la primera página (el servidor da 200 como mucho)', async () => {
  const { todosLosClientes } = await import('../lib/clientes.ts');
  const todos = Array.from({ length: 405 }, (_, i) => ({ id: `c${i}` }));
  const pedidas = [];
  const pedir = async (consulta) => {
    pedidas.push(consulta);
    const p = new URLSearchParams(consulta);
    const desde = Number(p.get('offset') ?? 0);
    return { items: todos.slice(desde, desde + Math.min(Number(p.get('limit')), 200)), total: todos.length };
  };
  assert.deepEqual((await todosLosClientes(pedir)).map((c) => c.id), todos.map((c) => c.id));
  assert.equal(pedidas.length, 3);
  // Uno que se repite entre páginas (alta de otro mientras se carga) sale una vez, y una página vacía no deja el bucle abierto.
  assert.equal((await todosLosClientes(async (c) => ({ items: c.includes('offset=0') ? [{ id: 'a' }, { id: 'b' }] : [], total: 9 }))).length, 2);
  assert.deepEqual(await todosLosClientes(async () => [{ id: 'a' }]), [{ id: 'a' }]);
  for (const ruta of ['clientes', 'facturas', 'facturas/nueva']) {
    const fuente = leer(`../app/dashboard/${ruta}/page.tsx`);
    assert.match(fuente, /todosLosClientes</, ruta);
    assert.doesNotMatch(fuente, /\/clientes\?limit=/, ruta);
  }
});
