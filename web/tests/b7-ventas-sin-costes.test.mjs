// Bloque 7 (zona ventas): quien solo vende no ve el coste de los productos ni la
// subcuenta contable del banco, y no se le manda a Tesoreria si no puede entrar.
// El servidor ya no da precioCompra sin compras:read ni contabilidad:read, y
// GET /bancos/cuentas da el IBAN tapado, subcuentaValida siempre y subcuentaCodigo
// solo a Tesoreria o Contabilidad. Aqui se comprueba que la web va a la par.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const leer = (f) => readFileSync(web + f, 'utf8').replace(/\r\n/g, '\n');

const modal = leer('app/dashboard/productos/ProductoModal.tsx');
const productos = leer('app/dashboard/productos/page.tsx');
const cobros = leer('components/CobrosFactura.tsx');
const nominas = leer('app/dashboard/nominas/comun.tsx');
const facturacion = leer('app/dashboard/configuracion/facturacion/page.tsx');

const VE_COSTE = /\[veCoste\] = useState\(\(\) => tieneAlgunPermiso\(getUser\(\), \['compras:read', 'contabilidad:read'\]\)\)/;

/** Saca del codigo fuente una funcion flecha de una linea (const nombre = (...) => ...;) y la devuelve ejecutable. */
const funcion = (codigo, nombre, previo = '') => {
  const m = new RegExp(`const ${nombre} = \\(((?:[^(){}]|\\{[^}]*\\})*)\\) =>\\s*([^;]+);`).exec(codigo);
  assert.ok(m, `no encuentro ${nombre}`);
  const args = m[1].replace(/:\s*(\{[^}]*\}|\w+)/g, '');
  return new Function(`${previo}; return (${args}) => ${m[2]};`)();
};

// ---- V-01: precio de compra y margen ----
test('V-01: el modal de producto decide si se ve el coste con compras:read o contabilidad:read', () => {
  assert.match(modal, VE_COSTE);
});

test('V-01: el campo «Precio de compra» y el margen solo se pintan con veCoste', () => {
  assert.match(modal, /\{veCoste && \(\s*<div className="md:col-span-2">\s*<label htmlFor="p-compra"[\s\S]*?Margen:[\s\S]*?<\/div>\s*\)\}/);
});

test('V-01: sin ver el coste no se manda la clave precioCompra (un null lo borraria)', () => {
  assert.match(modal, /\.\.\.\(veCoste \? \{ precioCompra: [^}]+\} : \{\}\)/);
  // No queda la clave suelta en el cuerpo.
  assert.doesNotMatch(modal, /^\s*precioCompra: f\.precioCompra === ''/m);
});

test('V-01: la ayuda de importar solo nombra la columna de coste a quien ve el coste', () => {
  assert.match(productos, VE_COSTE);
  assert.match(productos, /\{veCoste \? ' · Precio de compra' : ''\}/);
  assert.doesNotMatch(productos, /Tipo \(producto\/servicio\) · Precio de compra/);
});

// ---- V-03: subcuenta del banco ----
test('V-03: el aviso de subcuenta incorrecta sale de subcuentaValida, con la regla antigua de reserva', () => {
  const esSubcuentaDeBanco = funcion(cobros, 'esSubcuentaDeBanco');
  const noVale = funcion(cobros, 'subcuentaNoVale', `const esSubcuentaDeBanco = ${esSubcuentaDeBanco}`);
  // Lo que manda el servidor a Ventas: solo el si/no.
  assert.equal(noVale({ subcuentaValida: true }), false);
  assert.equal(noVale({ subcuentaValida: false }), true);
  // Manda el si/no aunque venga el codigo.
  assert.equal(noVale({ subcuentaValida: false, subcuentaCodigo: '57200001' }), true);
  assert.equal(noVale({ subcuentaValida: true, subcuentaCodigo: '0001' }), false);
  // Compatibilidad: sin subcuentaValida y con codigo, la regla de siempre.
  assert.equal(noVale({ subcuentaCodigo: '0001' }), true);
  assert.equal(noVale({ subcuentaCodigo: '57200001' }), false);
  // Sin ninguno de los dos no se avisa (no se sabe).
  assert.equal(noVale({}), false);
  assert.match(cobros, /const subcuentaMala = !!cuentaElegida && subcuentaNoVale\(cuentaElegida\)/);
});

test('V-03: el desplegable del cobro pinta «(572…)» solo si llega subcuentaCodigo', () => {
  assert.match(cobros, /\{c\.subcuentaCodigo \? ` \(\$\{c\.subcuentaCodigo\}\)` : ''\}/);
  assert.doesNotMatch(cobros, /\(\{c\.subcuentaCodigo\}\)/);
});

test('V-03: el IBAN tapado se pinta con sus cuatro ultimas cifras, sin doble mascara', () => {
  const pintar = (iban) => iban.slice(-4).padStart(8, '•');
  assert.match(cobros, /\{c\.iban\.slice\(-4\)\.padStart\(8, '•'\)\}/);
  assert.equal(pintar('ES** **** **** 1332'), '••••1332');
});

test('V-03: el error y el aviso no citan el codigo de la subcuenta cuando no llega', () => {
  assert.match(cobros, /const codigoMala = subcuentaMala \? cuentaElegida\?\.subcuentaCodigo : undefined/);
  assert.match(cobros, /codigoMala \? `La cuenta elegida tiene la subcuenta «\$\{codigoMala\}», que no es de bancos\.` : 'La subcuenta contable de la cuenta elegida no es de bancos\.'/);
  assert.match(cobros, /\{codigoMala\s*\? `Esta cuenta tiene la subcuenta «\$\{codigoMala\}»[^`]*`\s*: 'La subcuenta contable de esta cuenta no es de bancos y no se puede apuntar ahí\.'\}/);
  assert.doesNotMatch(cobros, /«\$?\{subcuentaMala\}»/);
});

// ---- V-06: enlace y textos de Tesoreria ----
test('V-06: el enlace a Tesoreria > Cuentas bancarias del aviso pide tesoreria:read o tesoreria:write', () => {
  assert.match(cobros, /\[puedeIrATesoreria\] = useState\(\(\) => tieneAlgunPermiso\(getUser\(\), \['tesoreria:read', 'tesoreria:write'\]\)\)/);
  assert.match(cobros, /\{puedeIrATesoreria \? \(\s*<>\s*Cámbiala por una 572 en\{' '\}\s*<Link href=\{RUTA_CUENTAS_BANCARIAS\}[\s\S]*?<\/>\s*\) : \(\s*'Pide al administrador que la corrija o elige otra\.'\s*\)\}/);
});

test('V-06: el error al guardar no manda a Tesoreria a quien no puede entrar', () => {
  assert.match(cobros, /puedeIrATesoreria \? 'Cámbiala en Tesorería > Cuentas bancarias o elige otra\.' : 'Pide al administrador que la corrija o elige otra\.'/);
});

test('V-06: sin cuentas bancarias, «créalas en Tesorería» solo se le dice a quien puede darlas de alta', () => {
  assert.match(cobros, /\{puedeCrearBanco \? t\.sinBancos : SIN_BANCOS_SIN_ALTA\}/);
  assert.match(cobros, /const SIN_BANCOS_SIN_ALTA = 'No hay cuentas bancarias activas: pide al administrador que dé de alta la cuenta del banco\.'/);
});

test('V-06: quien no puede dar de alta la cuenta no recibe el enlace a Tesoreria', () => {
  // El enlace del alta solo queda dentro del formulario (rama puedeCrear).
  const sinPermiso = /\) : \(\s*<p className="mt-2 text-xs text-amber-800">([\s\S]*?)<\/p>/.exec(cobros);
  assert.ok(sinPermiso, 'no encuentro el texto de quien no puede dar de alta la cuenta');
  assert.doesNotMatch(sinPermiso[1], /\{enlace\}|Tesorería/);
  assert.match(sinPermiso[1], /Pide al administrador de la empresa que dé de alta la cuenta del banco\./);
});

// ---- Nominas ----
test('nominas: el desplegable de pago pinta solo las cuatro ultimas cifras del IBAN', () => {
  assert.doesNotMatch(nominas, /slice\(-8\)/);
  assert.match(nominas, /••••\{c\.iban\.replace\(\/\\s\/g, ''\)\.slice\(-4\)\}/);
  assert.equal('ES** **** **** 1332'.replace(/\s/g, '').slice(-4), '1332');
});

test('nominas: la subcuenta del banco solo se pinta si llega', () => {
  assert.match(nominas, /\{c\.subcuentaCodigo \? ` \(\$\{c\.subcuentaCodigo\}\)` : ''\}/);
  assert.doesNotMatch(nominas, /\(\{c\.subcuentaCodigo\}\)/);
  assert.match(nominas, /subcuentaCodigo\?: string;/);
});

// ---- Ajustes de facturacion (comprobacion, sin cambio) ----
test('facturacion: el IBAN tapado se lee igual en el desplegable y en la vista previa', () => {
  const ibanLegible = funcion(facturacion, 'ibanLegible');
  assert.equal(ibanLegible('ES** **** **** 1332'), 'ES** **** **** 1332');
  assert.equal(ibanLegible('ES9121000418450200051332'), 'ES91 2100 0418 4502 0005 1332');
});
