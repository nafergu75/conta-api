// D31 (E-1): en una empresa desactivada el servidor responde 409 EMPRESA_DESACTIVADA a
// cualquier escritura, también a un DELETE. Las pantallas que borran un proveedor o un
// trabajador trataban CUALQUIER 409 como «tiene facturas» / «tiene nóminas» y ofrecían
// «Desactivar» o «Dar de baja», que en esa empresa vuelven a dar 409. Con ese código solo
// se enseña el mensaje del servidor, sin la acción alternativa.
// Aquí se prueba la ayuda pura (lib/empresaDesactivada.ts) y, leyendo el código, que las
// tres pantallas deciden con ella. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
const ayuda = () => import('../lib/empresaDesactivada.ts');
/** Un error como los de apiFetch (ApiError: status y detalles). */
const error409 = (detalles) => Object.assign(new Error('x'), { status: 409, detalles });
/** El trozo de `texto` que va desde `desde` hasta `hasta` (sin incluirlo). */
function trozo(texto, desde, hasta) {
  const i = texto.indexOf(desde);
  assert.notEqual(i, -1, `no se encuentra «${desde}»`);
  const j = texto.indexOf(hasta, i + desde.length);
  assert.notEqual(j, -1, `no se encuentra «${hasta}» después de «${desde}»`);
  return texto.slice(i, j);
}

test('un 409 EMPRESA_DESACTIVADA al borrar no ofrece la acción alternativa', async () => {
  const { borradoConAlternativa } = await ayuda();
  assert.equal(borradoConAlternativa(error409({ codigo: 'EMPRESA_DESACTIVADA' })), false);
});

test('el 409 de siempre (tiene facturas, tiene nóminas) la sigue ofreciendo', async () => {
  const { borradoConAlternativa } = await ayuda();
  assert.equal(borradoConAlternativa(error409(undefined)), true);
  assert.equal(borradoConAlternativa(error409({})), true);
  assert.equal(borradoConAlternativa(error409({ codigo: 'OTRO' })), true);
});

test('lo que no es un 409 no ofrece nada', async () => {
  const { borradoConAlternativa } = await ayuda();
  assert.equal(borradoConAlternativa(Object.assign(new Error('x'), { status: 403, detalles: {} })), false);
  assert.equal(borradoConAlternativa(Object.assign(new Error('x'), { status: 500 })), false);
  assert.equal(borradoConAlternativa(new Error('sin red')), false);
  assert.equal(borradoConAlternativa(null), false);
  assert.equal(borradoConAlternativa(undefined), false);
});

test('el listado de proveedores solo ofrece «desactivar» si el 409 no es de empresa desactivada', () => {
  const fuente = leer('../app/dashboard/proveedores/page.tsx');
  const borrar = trozo(fuente, 'const borrar = async', 'const desactivar = async');
  assert.doesNotMatch(borrar, /status === 409/, 'cualquier 409 ofrecía desactivar el proveedor');
  assert.match(borrar, /desactivar: borradoConAlternativa\(e\) && p\.activo !== false \? p : undefined/);
  assert.match(fuente, /import \{ borradoConAlternativa \} from '@\/lib\/empresaDesactivada';/);
});

test('la ficha del proveedor hace lo mismo', () => {
  const fuente = leer('../components/suppliers/SupplierDatosTab.tsx');
  const eliminar = trozo(fuente, 'const handleEliminar = async', 'const es = ');
  assert.doesNotMatch(eliminar, /status === 409/, 'cualquier 409 ofrecía desactivar el proveedor');
  assert.match(eliminar, /setOfrecerDesactivar\(borradoConAlternativa\(err\)\);/);
  assert.match(fuente, /import \{ borradoConAlternativa \} from '@\/lib\/empresaDesactivada';/);
});

test('borrar un trabajador no da por hecho que tiene nóminas con el 409 de empresa desactivada', () => {
  const fuente = leer('../app/dashboard/nominas/empleados/page.tsx');
  const modal = trozo(fuente, 'function BorrarModal(', 'return (');
  assert.doesNotMatch(modal, /status === 409/, 'cualquier 409 marcaba «con nóminas» y ofrecía dar de baja');
  assert.match(modal, /setConNominas\(borradoConAlternativa\(e\)\);/);
  assert.match(fuente, /import \{ borradoConAlternativa \} from '@\/lib\/empresaDesactivada';/);
});
