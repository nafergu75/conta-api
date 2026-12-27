// Bloque 7 (repaso de ventas): la ficha de la factura no enlaza a pantallas que
// el perfil no puede abrir, los listados de Facturas, Proformas y Clientes no
// ofrecen el alta a quien no tiene ventas:write, y «Cobros pendientes» no promete
// cobrar a quien no lleva Tesoreria.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const leer = (f) => readFileSync(web + f, 'utf8').replace(/\r\n/g, '\n');

const avisos = leer('app/dashboard/facturas/[id]/AvisosFactura.tsx');
const facturas = leer('app/dashboard/facturas/page.tsx');
const proformas = leer('app/dashboard/proformas/page.tsx');
const clientes = leer('app/dashboard/clientes/page.tsx');
const pendientes = leer('app/dashboard/contabilidad/arranque/Pendientes.tsx');

// El permiso se lee tras montar (estado + efecto), no durante el render del servidor.
const PUEDE_CREAR =
  /const \[puedeCrear, setPuedeCrear\] = useState\(false\);\s*useEffect\(\(\) => \{\s*setPuedeCrear\(tieneAlgunPermiso\(getUser\(\), \['ventas:write'\]\)\);\s*\}, \[\]\);/;

/** Cuantas veces sale el boton y cuantas de ellas va dentro de una condicion con puedeCrear. */
const botones = (codigo, etiqueta) => {
  const total = codigo.split(`/> ${etiqueta}\n`).length - 1;
  const guardados = [...codigo.matchAll(new RegExp(`\\{[^{}\\n]*puedeCrear && \\(\\s*<button\\s[^<]*<Plus [^<]*/> ${etiqueta}\\s*</button>\\s*\\)\\}`, 'g'))].length;
  return { total, guardados };
};

// ---- fe-enlaces-avisos-factura-registro-mercantil ----
test('avisos de la factura: los datos y el logo de la empresa llevan a Mi empresa, no a Registro Mercantil', () => {
  assert.doesNotMatch(avisos, /\/dashboard\/registro-mercantil/);
  for (const codigo of ['EMISOR_DENOMINACION', 'EMISOR_NIF', 'EMISOR_DOMICILIO', 'EMISOR_LOGO']) {
    assert.match(avisos, new RegExp(`${codigo}: \\{ texto: '[^']*', href: '/dashboard/empresa', `), codigo);
  }
});

// ---- fe-enlaces-avisos-factura-tesoreria ----
test('avisos de la factura: el enlace a Cuentas bancarias pide tesoreria:read o tesoreria:write, leido tras montar', () => {
  assert.match(
    avisos,
    /const \[puedeIrATesoreria, setPuedeIrATesoreria\] = useState\(false\);\s*useEffect\(\(\) => \{\s*setPuedeIrATesoreria\(tieneAlgunPermiso\(getUser\(\), \['tesoreria:read', 'tesoreria:write'\]\)\);\s*\}, \[\]\);/,
  );
  assert.match(avisos, /const sinTesoreria = a === 'CUENTA_BANCARIA' && !puedeIrATesoreria;/);
  assert.match(avisos, /\{t\.href && !sinTesoreria && \(\s*<Link href=\{t\.href\}/);
});

test('avisos de la factura: sin Tesoreria, el aviso de la cuenta dice que la dé de alta el administrador', () => {
  assert.match(avisos, /\{sinTesoreria \? CUENTA_BANCARIA_SIN_TESORERIA : t\.texto\}/);
  const m = /const CUENTA_BANCARIA_SIN_TESORERIA =\s*'([^']*)';/.exec(avisos);
  assert.ok(m, 'no encuentro el texto de quien no entra en Tesorería');
  assert.match(m[1], /pide al administrador que la dé de alta/);
  assert.doesNotMatch(m[1], /Tesorería|da de alta tu cuenta/);
});

// ---- fe-enlaces-altas-ventas-sin-escritura ----
test('listado de facturas: «Nueva factura» (cabecera y lista vacia) solo con ventas:write', () => {
  assert.match(facturas, PUEDE_CREAR);
  assert.deepEqual(botones(facturas, 'Nueva factura'), { total: 2, guardados: 2 });
});

test('listado de proformas: «Nueva proforma» (cabecera y lista vacia) solo con ventas:write', () => {
  assert.match(proformas, PUEDE_CREAR);
  assert.deepEqual(botones(proformas, 'Nueva proforma'), { total: 2, guardados: 2 });
});

test('listado de clientes: «Nuevo cliente» (cabecera y lista vacia) solo con ventas:write', () => {
  assert.match(clientes, PUEDE_CREAR);
  assert.deepEqual(botones(clientes, 'Nuevo cliente'), { total: 2, guardados: 2 });
});

// ---- fe-correccion-02 ----
test('pendientes: «se cobran aquí o en la conciliación» solo se le dice a quien tiene tesoreria:write', () => {
  assert.match(pendientes, /const puedeEscribir = tieneAlgunPermiso\(user, \['tesoreria:write'\]\);/);
  const m = /\{puedeEscribir\s*\? `([^`]*)`\s*: `([^`]*)`\}/.exec(pendientes);
  assert.ok(m, 'la frase no depende de puedeEscribir');
  assert.match(m[1], /aquí o casándolas en la conciliación del banco\./);
  // A quien solo consulta se le dice quien las cobra o las paga, sin prometerle la accion.
  assert.doesNotMatch(m[2], /aquí o|conciliación|Se cobran|Se pagan/);
  assert.match(m[2], /'Las cobra' : tipoFijo === 'PAGO' \? 'Las paga' : 'Las cobra y las paga'\} quien lleva Tesorería; aquí ves lo que queda pendiente\./);
  // La frase ya no queda suelta fuera de la condicion.
  assert.equal(pendientes.split('casándolas en la conciliación del banco').length - 1, 1);
});
