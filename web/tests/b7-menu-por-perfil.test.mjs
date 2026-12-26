// Bloque 7 (hueco H10 y V-07): que ve en el menu cada perfil, ejecutando el
// codigo real (NAV_GROUPS y tieneAlgunPermiso, con el mismo filtro que
// Sidebar.tsx), y que la pantalla de facturas de 2026 pendientes solo pinta lo
// que el servidor da a cada uno. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { NAV_GROUPS, findNavItem, esRutaSoloEspana } from '../components/dashboard/nav.ts';
import { tieneAlgunPermiso } from '../lib/auth.ts';

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8');

// Copia de ROL_PERMISOS (bloque7-backend/src/services/rbac.service.ts) y cuatro accesos a medida.
const PERFILES = {
  admin: ['*'],
  contable: ['contabilidad:read', 'contabilidad:write', 'aeat:read', 'tesoreria:read', 'tesoreria:write', 'impuestos:read', 'impuestos:write', 'compras:read', 'compras:write', 'nominas:read', 'nominas:write'],
  ventas: ['ventas:read', 'ventas:write'],
  'solo-lectura': ['contabilidad:read', 'tesoreria:read', 'aeat:read', 'ventas:read', 'impuestos:read', 'compras:read'],
  'solo tesoreria:read': ['tesoreria:read'],
  'solo compras:read': ['compras:read'],
  'solo nominas:read': ['nominas:read'],
  'solo impuestos:read': ['impuestos:read'],
};

/** El filtro de Sidebar.tsx: permiso de la entrada y, fuera de España, sin lo que solo vale aqui. */
const entradas = (permisos, empresaEspanola = true) =>
  NAV_GROUPS.flatMap((g) => g.items).filter((item) => tieneAlgunPermiso({ permisos }, item.requiredRoles) && !(item.soloEspana && empresaEspanola === false));
const visibles = (permisos, empresaEspanola = true) => entradas(permisos, empresaEspanola).map((i) => i.slug);

const SIEMPRE = ['empresa', 'carmen', 'configuracion'];
const TESORERIA = ['tesoreria', 'tesoreria/cuentas', 'tesoreria/movimientos', 'tesoreria/categorias', 'tesoreria/extractos', 'tesoreria/conciliacion'];
// «Extractos» solo sirve para subir: pide tesoreria:write y quien solo consulta no la ve.
const TESORERIA_LECTURA = TESORERIA.filter((s) => s !== 'tesoreria/extractos');

const MENU = {
  // El administrador de una empresa lo ve todo menos «Empresas y usuarios» (admin:global, de la plataforma).
  admin: [
    '', 'clientes', 'productos', 'facturas', 'proformas', 'ventas/lector-ingresos', 'ventas/pendientes-2026',
    'proveedores', 'compras', 'compras/lector-gastos',
    'movimientos', 'plan-contable', 'motor-contable', 'informes', 'mayor-terceros', 'contabilidad/arranque', 'contabilidad/inmovilizado',
    'contabilidad/puesta-en-marcha', 'contabilidad/cierre-ejercicio', 'cierre-contable',
    ...TESORERIA, 'fiscal', 'registro-mercantil',
    'nominas', 'nominas/importar', 'nominas/empleados', 'nominas/coste',
    'empresa', 'carmen', 'archivo', 'configuracion',
  ],
  // Sin ventas:read ni ventas:write: ni el lector de ventas ni «Cobros pendientes» (los tiene por Contabilidad).
  contable: [
    '', 'clientes', 'productos', 'facturas', 'proformas',
    'proveedores', 'compras', 'compras/lector-gastos',
    'movimientos', 'plan-contable', 'motor-contable', 'informes', 'mayor-terceros', 'contabilidad/arranque', 'contabilidad/inmovilizado',
    'contabilidad/puesta-en-marcha', 'contabilidad/cierre-ejercicio', 'cierre-contable',
    ...TESORERIA, 'fiscal', 'registro-mercantil',
    'nominas', 'nominas/importar', 'nominas/empleados', 'nominas/coste',
    'empresa', 'carmen', 'archivo', 'configuracion',
  ],
  ventas: ['', 'clientes', 'productos', 'facturas', 'proformas', 'ventas/lector-ingresos', 'ventas/pendientes-2026', ...SIEMPRE],
  // Nada de escribir: sin lectores, sin puesta en marcha, sin archivo de cierres y sin nominas.
  'solo-lectura': [
    '', 'clientes', 'productos', 'facturas', 'proformas', 'ventas/pendientes-2026',
    'proveedores', 'compras',
    'movimientos', 'plan-contable', 'motor-contable', 'informes', 'mayor-terceros', 'contabilidad/arranque', 'contabilidad/inmovilizado',
    'contabilidad/cierre-ejercicio',
    ...TESORERIA_LECTURA, 'fiscal', 'registro-mercantil',
    'empresa', 'carmen', 'archivo', 'configuracion',
  ],
  'solo tesoreria:read': ['', ...TESORERIA_LECTURA, ...SIEMPRE],
  'solo compras:read': ['', 'proveedores', 'compras', ...SIEMPRE],
  'solo nominas:read': ['', 'nominas', 'nominas/empleados', 'nominas/coste', ...SIEMPRE],
  'solo impuestos:read': ['', 'fiscal', ...SIEMPRE],
};

for (const [perfil, permisos] of Object.entries(PERFILES)) {
  test(`menu de «${perfil}»: la lista exacta de entradas`, () => {
    assert.deepEqual(visibles(permisos), MENU[perfil]);
  });
}

test('«Empresas y usuarios» solo la ve el administrador de la plataforma, no el comodin de una empresa', () => {
  assert.ok(!visibles(['*']).includes('admin'));
  assert.ok(NAV_GROUPS.flatMap((g) => g.items).filter((i) => tieneAlgunPermiso({ esAdminGlobal: true }, i.requiredRoles)).some((i) => i.slug === 'admin'));
});

/**
 * Lo que pide el servidor para la lectura principal de cada pantalla (o para
 * su unica accion, en los lectores), copiado de bloque7-backend/src/routes.
 * [] = no pide permiso de area. Solo las pantallas que ven Ventas y Solo lectura.
 */
const SERVIDOR = {
  '': [], // el panel pide cada bloque por separado y calla los que dan 403
  clientes: ['ventas:read', 'contabilidad:read'], // clientes.routes.ts
  productos: ['ventas:read', 'contabilidad:read'], // productos.routes.ts
  facturas: ['ventas:read', 'contabilidad:read'], // income-invoices.routes.ts
  proformas: ['ventas:read', 'contabilidad:read'],
  'ventas/lector-ingresos': ['ventas:write'], // ingresos-extractor.routes.ts: subir y confirmar
  'ventas/pendientes-2026': ['ventas:read', 'tesoreria:read', 'contabilidad:read'], // partidas.controller.ts: las de cobro
  proveedores: ['compras:read', 'contabilidad:read'], // proveedores.routes.ts
  compras: ['compras:read', 'contabilidad:read'], // expense-invoices.routes.ts
  movimientos: ['contabilidad:read'], // informesContables.routes.ts
  'plan-contable': ['contabilidad:read'], // chart-of-accounts.routes.ts
  'motor-contable': ['contabilidad:read'], // accounting-engine.routes.ts
  informes: ['contabilidad:read'],
  'mayor-terceros': ['contabilidad:read'],
  'contabilidad/arranque': ['contabilidad:read'], // arranque.routes.ts GET /:ejercicio
  'contabilidad/inmovilizado': ['contabilidad:read'], // inmovilizado.routes.ts
  'contabilidad/cierre-ejercicio': ['contabilidad:read'], // periodos.routes.ts GET /cierre
  tesoreria: ['tesoreria:read'], // treasury.routes.ts
  'tesoreria/cuentas': ['tesoreria:read'],
  'tesoreria/movimientos': ['tesoreria:read'],
  'tesoreria/categorias': ['tesoreria:read'],
  'tesoreria/extractos': ['tesoreria:write'], // subir un extracto: treasury.routes.ts POST
  'tesoreria/conciliacion': ['tesoreria:read'],
  fiscal: ['impuestos:read'], // tax-models.routes.ts
  'registro-mercantil': ['contabilidad:read'], // fiscalYears.routes.ts y registroMercantil.routes.ts
  empresa: [], // legalConfig.routes.ts GET /
  carmen: [], // chatAssistant.routes.ts
  archivo: ['contabilidad:read'], // archivo.routes.ts
  configuracion: [], // la portada; cada bloque se ve segun su area
};

for (const perfil of ['ventas', 'solo-lectura']) {
  test(`el menu de «${perfil}» no ofrece pantallas que el servidor le prohibe`, () => {
    const permisos = PERFILES[perfil];
    for (const item of entradas(permisos)) {
      const pide = SERVIDOR[item.slug];
      assert.ok(pide, `falta «${item.slug}» en la tabla SERVIDOR de este test`);
      assert.ok(tieneAlgunPermiso({ permisos }, pide), `«${item.label}» (${item.slug}) pide ${pide.join(' o ')} y ${perfil} no lo tiene`);
      // Y la entrada no deja pasar con un permiso que el servidor no acepta
      // (modificar un area incluye verla: x:write vale donde se pide x:read).
      for (const r of item.requiredRoles ?? []) {
        const vale = pide.length === 0 || pide.includes(r) || (r.endsWith(':write') && pide.includes(r.replace(':write', ':read')));
        assert.ok(vale, `«${item.label}» se ofrece con ${r}, pero el servidor pide ${pide.join(' o ')}`);
      }
    }
  });
}

test('V-07: Ventas llega por el menu a los cobros pendientes de 2026 (entrada propia, sin consulta en la ruta)', () => {
  const grupo = NAV_GROUPS.find((g) => g.title === 'Ventas');
  const item = grupo.items.find((i) => i.slug === 'ventas/pendientes-2026');
  assert.ok(item, 'falta la entrada en el grupo Ventas');
  assert.equal(item.label, 'Cobros pendientes de 2026');
  assert.deepEqual(item.requiredRoles, ['ventas:read']);
  assert.equal(item.soloEspana, true);
  assert.doesNotMatch(item.slug, /[?#]/); // Sidebar marca la entrada con pathname === href
  assert.equal(findNavItem('ventas/pendientes-2026'), item);
  assert.ok(esRutaSoloEspana('/dashboard/ventas/pendientes-2026'));
  // Fuera de España no sale; y Ventas sigue sin «Traer la contabilidad de 2026».
  assert.ok(!visibles(PERFILES.ventas, false).includes('ventas/pendientes-2026'));
  assert.ok(!visibles(PERFILES.ventas).includes('contabilidad/arranque'));
});

test('V-07: la ruta existe, pinta solo los cobros y lee la sesion tras montar', () => {
  const ruta = 'app/dashboard/ventas/pendientes-2026/page.tsx';
  assert.ok(existsSync(new URL(`../${ruta}`, import.meta.url)), `falta ${ruta}`);
  const pagina = leer(ruta);
  assert.match(pagina, /<Pendientes solo="COBRO" \/>/);
  assert.match(pagina, /Cobros pendientes de \{A\}/);
  assert.doesNotMatch(pagina, /Traer la contabilidad de \{/);
  assert.match(pagina, /useEffect\(\(\) => \{\s*setUser\(getUser\(\)\);/);
  assert.doesNotMatch(pagina, /const user = getUser\(\)/);
  assert.match(pagina, /tieneAlgunPermiso\(user, \['ventas:read', 'tesoreria:read', 'contabilidad:read'\]\)/);
});

test('V-07: sin contabilidad:read, la pagina de arranque no pone el titulo ni el texto de subir ficheros', () => {
  const pagina = leer('app/dashboard/contabilidad/arranque/page.tsx');
  assert.match(pagina, /\{puedeLeer \? `Traer la contabilidad de \$\{A\}` : `Facturas de \$\{A\} pendientes`\}/);
  assert.match(pagina, /\{puedeLeer && \(\s*<p className="mt-2 text-slate-600">\s*Sube de una vez los ficheros/);
});

test('pendientes de 2026: las cifras de cobro y las de pago, cada una con sus permisos', () => {
  const fuente = leer('app/dashboard/contabilidad/arranque/Pendientes.tsx');
  assert.match(fuente, /const verCobros = solo !== 'PAGO' && tieneAlgunPermiso\(user, \['ventas:read', 'tesoreria:read', 'contabilidad:read'\]\)/);
  assert.match(fuente, /const verPagos = solo !== 'COBRO' && tieneAlgunPermiso\(user, \['compras:read', 'tesoreria:read', 'contabilidad:read'\]\)/);
  assert.match(fuente, /\{verCobros && <Cifra titulo="Por cobrar"/);
  assert.match(fuente, /\{verCobros && <Cifra titulo="Facturas por cobrar"/);
  assert.match(fuente, /\{verPagos && <Cifra titulo="Por pagar"/);
  assert.match(fuente, /\{verPagos && <Cifra titulo="Facturas por pagar"/);
  // Ninguna casilla se pinta sin condicion.
  assert.doesNotMatch(fuente, /^\s*<Cifra /m);
});

test('pendientes de 2026: con un solo tipo no hay desplegable «Qué» y se pide ese tipo', () => {
  const fuente = leer('app/dashboard/contabilidad/arranque/Pendientes.tsx');
  assert.match(fuente, /const tipoFijo = verCobros && !verPagos \? 'COBRO' : verPagos && !verCobros \? 'PAGO' : ''/);
  assert.match(fuente, /\{!tipoFijo && \(\s*<label[^>]*>\s*Qué\s*<select/);
  assert.match(fuente, /partidasApi\.listar\(\{ tipo: tipoFijo \|\| tipo,/);
});

test('pendientes de 2026: cobrar, pagar y anular solo con tesoreria:write (lo que pide el servidor)', () => {
  const fuente = leer('app/dashboard/contabilidad/arranque/Pendientes.tsx');
  assert.match(fuente, /const puedeEscribir = tieneAlgunPermiso\(user, \['tesoreria:write'\]\)/);
  assert.match(fuente, /\{puedeEscribir && \(p\.estado === 'PENDIENTE' \|\| p\.estado === 'PARCIAL'\) && \(\s*<button[^>]*onClick=\{\(\) => setLiquidando\(p\)\}/);
  assert.match(fuente, /\{puedeEscribir && l\.estado === 'ACTIVO' && \(/);
  // Las cuentas del banco solo se piden para cobrar o pagar.
  assert.match(fuente, /if \(!puedeEscribir\) return;\s*apiFetch<CuentaBancaria\[\]>\(companyPath\('\/treasury\/bank-accounts'\)\)/);
});

test('IBAN: llega tapado del servidor y se pinta tal cual, sin otra mascara encima', () => {
  const pendientes = leer('app/dashboard/contabilidad/arranque/Pendientes.tsx');
  const datos = leer('app/dashboard/contabilidad/arranque/DatosAMano.tsx');
  assert.match(pendientes, /\{c\.bancoNombre \|\| 'Banco'\} · \{c\.iban\}/);
  assert.match(datos, /\{c\.bancoNombre \|\| 'Cuenta'\} · \{c\.iban\}/);
  // «ES** **** **** 1332» va entero en una linea (antes break-all lo partia por cualquier sitio).
  assert.match(datos, /<span className="whitespace-nowrap font-mono">\{b\.cuenta\}<\/span>/);
  for (const fuente of [pendientes, datos]) {
    assert.doesNotMatch(fuente, /iban\.(slice|substring|replace)\(|cuenta\.(slice|substring|replace)\(|[•]{2}/);
  }
});
