// Bloque 7, C4: las pantallas que usan /cuentas-linea piden el MISMO permiso que el servidor.
// El servidor decide por tipo (cuentasLinea.service, PERMISOS_CUENTA_LINEA): crear una
// subcuenta de gasto pide compras:write o contabilidad:write; de venta o servicio,
// ventas:write o contabilidad:write; y bajo una cuenta de uso contable (706, 708, 709 en
// ventas), contabilidad:write. Si la web ofrece «Crear subcuenta» con otra lista, o enseña
// el botón a quien el servidor va a dar 403, este test se pone en rojo.
// El contrato del servidor va escrito aquí; el servidor lo prueba por su lado
// (b7-c4-cuentas-linea-por-perfil.db.test.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const leer = (f) => readFileSync(web + f, 'utf8').replace(/\r\n/g, '\n');

const selector = leer('components/contabilidad/CuentaLinea.tsx');
const facturaNueva = leer('app/dashboard/facturas/nueva/page.tsx');
const lectorIngresos = leer('app/dashboard/ventas/lector-ingresos/page.tsx');
const correccionVenta = leer('components/lector/CorreccionVenta.tsx');
const formGasto = leer('components/compras/FormFacturaGasto.tsx');
const subcuentas = leer('lib/subcuentas.ts');

// El contrato del servidor (lo fija por la app real src/tests/b7-c4-cuentas-linea-por-perfil.db.test.ts).
const CREAR = { gasto: ['compras:write', 'contabilidad:write'], venta: ['ventas:write', 'contabilidad:write'] };
const USO_CONTABLE_VENTA = ['706', '708', '709'];
const PERMISO_USO_CONTABLE = ['contabilidad:write'];

const lista = (texto) => [...texto.matchAll(/'([^']+)'/g)].map((m) => m[1]);

/** Tipo de cuenta con el que la pantalla pide el catálogo y permisos con los que ofrece crear. */
function contratoDePantalla(codigo, variable) {
  const cat = new RegExp(`const ${variable} = useCuentasLinea\\('(\\w+)'`).exec(codigo);
  assert.ok(cat, `no encuentro useCuentasLinea en ${variable}`);
  const crear = /const puedeCrearCuenta = tieneAlgunPermiso\(getUser\(\), \[([^\]]+)\]\);/.exec(codigo);
  assert.ok(crear, 'no encuentro puedeCrearCuenta');
  // Una sola definición por pantalla: no hay otra lista que pise a esta.
  assert.equal(codigo.match(/const puedeCrearCuenta =/g).length, 1);
  return { tipo: cat[1], crear: lista(crear[1]) };
}

test('C4: «Nueva factura» pide cuentas de venta y ofrece crear con ventas:write o contabilidad:write', () => {
  assert.deepEqual(contratoDePantalla(facturaNueva, 'catalogoCuentas'), { tipo: 'venta', crear: CREAR.venta });
});

test('C4: el lector de ventas pide cuentas de venta y ofrece crear con ventas:write o contabilidad:write', () => {
  assert.deepEqual(contratoDePantalla(lectorIngresos, 'catalogo'), { tipo: 'venta', crear: CREAR.venta });
});

test('C4: la factura de gasto pide cuentas de gasto y ofrece crear con compras:write o contabilidad:write', () => {
  assert.deepEqual(contratoDePantalla(formGasto, 'catalogo'), { tipo: 'gasto', crear: CREAR.gasto });
});

test('C4: cada pantalla pasa ese permiso al selector, y con el mismo tipo con el que pidió el catálogo', () => {
  // Todas las veces que se pinta <CuentaLinea …> lleva puedeCrear={puedeCrearCuenta}: ningún `true` suelto.
  const usos = (codigo) => [...codigo.matchAll(/<CuentaLinea\b[\s\S]*?\/>/g)].map((m) => m[0]);
  const todos = [
    ['facturas/nueva', facturaNueva, /tipo=(\{[^}]*\}|"venta"|"servicio")/],
    ['lector-ingresos', lectorIngresos, /tipo=(\{[^}]*\}|"venta"|"servicio")/],
    ['CorreccionVenta', correccionVenta, /tipo=(\{[^}]*\}|"venta"|"servicio")/],
    ['FormFacturaGasto', formGasto, /tipo="gasto"/],
  ];
  let total = 0;
  for (const [nombre, codigo, tipo] of todos) {
    for (const uso of usos(codigo)) {
      total += 1;
      assert.match(uso, /puedeCrear=\{puedeCrearCuenta\}/, `${nombre}: un selector sin puedeCrear={puedeCrearCuenta}`);
      assert.match(uso, tipo, `${nombre}: tipo inesperado en el selector`);
      assert.doesNotMatch(uso, nombre === 'FormFacturaGasto' ? /tipo="(venta|servicio)"/ : /tipo="gasto"/, `${nombre}: tipo cruzado`);
    }
  }
  assert.ok(total >= 4, `esperaba al menos cuatro selectores y hay ${total}`);
  // El lector de ventas se lo pasa a la corrección tal cual.
  assert.match(lectorIngresos, /puedeCrearCuenta=\{puedeCrearCuenta\}/);
});

test('C4: el selector solo enseña «Crear subcuenta» con puedeCrear, y el alta solo se monta desde ahí', () => {
  // El botón que abre el alta está dentro de la rama de puedeCrear.
  const rama = /\{puedeCrear \? \(\s*<button[\s\S]*?onClick=\{\(\) => setCreando\(true\)\}[\s\S]*?<\/button>\s*\) : \(/.exec(selector);
  assert.ok(rama, 'el botón de crear ya no depende de puedeCrear');
  // Y es el único sitio que abre el alta.
  assert.equal(selector.match(/setCreando\(true\)/g).length, 1);
});

test('C4: las peticiones del selector van a las cuatro rutas del servidor con el tipo de la pantalla', () => {
  assert.match(subcuentas, /companyPath\(`\/cuentas-linea\?tipo=\$\{tipo\}\$\{rectificativa \? '&rectificativa=1' : ''\}`\)/);
  assert.match(subcuentas, /companyPath\(`\/cuentas-linea\/nombres\?tipo=\$\{tipo\}&codigos=/);
  assert.match(selector, /companyPath\(`\/cuentas-linea\/siguiente\?tipo=\$\{tipo\}&madre=/);
  assert.match(selector, /companyPath\('\/cuentas-linea'\),\s*\{\s*method: 'POST'/);
});

// ---- Cuentas de uso contable de ventas (706, 708, 709): crear bajo ellas es de Contabilidad «Modificar» ----

const mLleva = /const llevaContabilidad = tieneAlgunPermiso\(getUser\(\), \[([^\]]+)\]\);/.exec(selector);
const mUso = /const USO_CONTABLE_VENTA = \[([^\]]+)\];/.exec(selector);
const mEs = /const esUsoContableVenta = \(codigo: string, tipo: TipoCuentaLinea\) =>\s*([^;]+);/.exec(selector);
const mMadres = /const madres = useMemo\(\s*\(\) =>\s*\(catalogo\.listado\?\.cuentas \?\? \[\]\)\.filter\(\s*\(c\) => ([\s\S]*?),?\s*\),\s*\[catalogo\.listado, longitud, llevaContabilidad, tipo\],/.exec(selector);

test('C4: la web usa la misma lista de uso contable de ventas y el mismo permiso que el servidor', () => {
  assert.ok(mLleva && mUso, 'no encuentro llevaContabilidad o USO_CONTABLE_VENTA');
  assert.deepEqual(lista(mLleva[1]), PERMISO_USO_CONTABLE);
  assert.deepEqual(lista(mUso[1]), USO_CONTABLE_VENTA);
});

test('C4: bajo la 706, la 708 y la 709 solo cuelga subcuentas quien lleva la contabilidad (lo que el servidor contesta con 403)', () => {
  assert.ok(mEs && mMadres, 'no encuentro esUsoContableVenta o el filtro de madres');
  const esUsoContableVenta = new Function('USO_CONTABLE_VENTA', `return (codigo, tipo) => ${mEs[1]};`)(lista(mUso[1]));
  const madres = (cuentas, { llevaContabilidad, tipo, longitud = 8 }) =>
    cuentas.filter(new Function('longitud', 'llevaContabilidad', 'tipo', 'esUsoContableVenta', `return (c) => ${mMadres[1]};`)(longitud, llevaContabilidad, tipo, esUsoContableVenta)).map((c) => c.codigo);

  // Lista de una rectificativa tal como la da el servidor a Ventas (708 marcada) y a Contabilidad (sin marca).
  const paraVentas = [{ codigo: '700' }, { codigo: '70000001' }, { codigo: '705' }, { codigo: '708', crearSubcuenta: false }, { codigo: '709', crearSubcuenta: false }];
  const paraContable = [{ codigo: '700' }, { codigo: '70000001' }, { codigo: '705' }, { codigo: '708' }, { codigo: '709' }];
  assert.deepEqual(madres(paraVentas, { llevaContabilidad: false, tipo: 'venta' }), ['700', '705']);
  assert.deepEqual(madres(paraContable, { llevaContabilidad: true, tipo: 'venta' }), ['700', '705', '708', '709']);
  // Aunque el servidor dejara de marcarlas, la web no las ofrece de madre a quien no lleva la contabilidad.
  assert.deepEqual(madres(paraContable, { llevaContabilidad: false, tipo: 'venta' }), ['700', '705']);
  // Y si el servidor la marca, ni siquiera con el permiso en la sesión guardada.
  assert.deepEqual(madres(paraVentas, { llevaContabilidad: true, tipo: 'venta' }), ['700', '705']);
  // En gastos la lista de ventas no pinta nada: una 708x de gasto no existe y no se filtra por ahí.
  assert.equal(esUsoContableVenta('70800001', 'venta'), true);
  assert.equal(esUsoContableVenta('706', 'servicio'), true);
  assert.equal(esUsoContableVenta('700', 'venta'), false);
  assert.equal(esUsoContableVenta('708', 'gasto'), false);
  assert.deepEqual(madres([{ codigo: '628' }, { codigo: '62800001' }], { llevaContabilidad: false, tipo: 'gasto' }), ['628']);
});
