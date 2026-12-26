// Bloque 7 (repaso, zona compras y fiscal): un enlace o boton solo se ofrece a
// quien puede entrar en la pantalla de destino (el permiso de su entrada en
// components/dashboard/nav.ts) o hacer la accion. Al resto, el aviso sin enlace.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const leer = (f) => readFileSync(web + f, 'utf8').replace(/\r\n/g, '\n');

const avisos = leer('app/dashboard/fiscal/components/AvisosModelo.tsx');
const proveedor = leer('components/suppliers/SupplierFacturasTab.tsx');
const gasto = leer('app/dashboard/compras/[id]/page.tsx');
const lector = leer('app/dashboard/compras/lector-gastos/page.tsx');
const nav = leer('components/dashboard/nav.ts');

/** Permisos que pide en el menu la entrada con ese slug. */
const permisosMenu = (slug) => {
  const m = new RegExp(`slug: '${slug}',[\\s\\S]*?requiredRoles: \\[([^\\]]*)\\]`).exec(nav);
  assert.ok(m, `no encuentro ${slug} en nav.ts`);
  return m[1];
};

test('fe-enlaces-111-ir-a-nominas: «Ir a Nóminas» solo con nominas:read, leido tras montar', () => {
  assert.equal(permisosMenu('nominas'), "'nominas:read'");
  assert.match(avisos, /\[puedeNominas, setPuedeNominas\] = useState\(false\)/);
  assert.match(avisos, /useEffect\(\(\) => setPuedeNominas\(tieneAlgunPermiso\(getUser\(\), \['nominas:read'\]\)\), \[\]\)/);
  assert.match(avisos, /\{conNominas && puedeNominas && \(\s*<Link href=\{mes \? `\/dashboard\/nominas\?/);
  // No queda el enlace sin condicion de permiso, y el texto del aviso se sigue pintando.
  assert.doesNotMatch(avisos, /\{conNominas && \(/);
  assert.match(avisos, /<span>\{a\}<\/span>/);
});

test('fe-enlaces-proveedor-registrar-gasto: «Registrar una factura de gasto» solo con compras:write', () => {
  assert.match(proveedor, /\[puedeRegistrar, setPuedeRegistrar\] = useState\(false\)/);
  assert.match(proveedor, /useEffect\(\(\) => setPuedeRegistrar\(tieneAlgunPermiso\(getUser\(\), \['compras:write'\]\)\), \[\]\)/);
  assert.match(proveedor, /\{puedeRegistrar && \(\s*<Link href="\/dashboard\/compras\/nueva"[^>]*>\s*Registrar una factura de gasto\s*<\/Link>\s*\)\}/);
  assert.equal(proveedor.split('/dashboard/compras/nueva').length, 2, 'un solo enlace a compras/nueva');
  assert.match(proveedor, /Este proveedor aún no tiene facturas de gasto\./);
});

test('fe-enlaces-gasto-ver-303: «Ver el 303» solo con los permisos de Modelos fiscales', () => {
  assert.equal(permisosMenu('fiscal'), "'impuestos:read', 'impuestos:write'");
  assert.match(gasto, /const veImpuestos = tieneAlgunPermiso\(user, \['impuestos:read', 'impuestos:write'\]\);/);
  assert.match(gasto, /\{gasto\.rectificar303\.enlace && veImpuestos && \(\s*<Link href=\{gasto\.rectificar303\.enlace\}/);
  // El texto del aviso no depende del permiso.
  assert.match(gasto, /\{gasto\.rectificar303 && !anulada && \([\s\S]*?<p>\{gasto\.rectificar303\.aviso\}<\/p>/);
});

test('fe-enlaces-lector-gastos-nominas: «Ve a Nóminas» solo con nominas:read; al resto, a quién pasárselo', () => {
  assert.match(lector, /const puedeNominas = tieneAlgunPermiso\(getUser\(\), \['nominas:read'\]\);/);
  assert.match(
    lector,
    /\{puedeNominas \? \(\s*<>\s*<Link href="\/dashboard\/nominas"[^>]*>\s*Ve a Nóminas\s*<\/Link>[\s\S]*?<\/>\s*\) : \(\s*'Pásaselo a quien lleva las nóminas de la empresa\.'\s*\)\}/,
  );
  assert.equal(lector.split('href="/dashboard/nominas"').length, 2, 'un solo enlace a Nóminas');
});

test('fe-enlaces-gasto-ver-303: el formulario de gasto tampoco enlaza el 303 sin Impuestos', () => {
  const f = readFileSync(new URL('../components/compras/FormFacturaGasto.tsx', import.meta.url), 'utf8');
  assert.match(f, /veImpuestos = tieneAlgunPermiso\(getUser\(\), \['impuestos:read', 'impuestos:write'\]\)/);
  assert.match(f, /conflicto\.rectificar303\.enlace && veImpuestos && \(/);
});
