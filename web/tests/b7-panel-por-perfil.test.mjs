// Bloque 7 (panel por perfil): el Resumen no ofrece lo que el acceso no deja
// hacer, no dice «no hay» donde en realidad no se le ensena, y no pide al
// servidor las lecturas que le darian 403.
// Se ejecuta con `node --test tests/b7-panel-por-perfil.test.mjs` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const leer = (f) => readFileSync(web + f, 'utf8').replaceAll('\r\n', '\n');

const panel = leer('app/dashboard/page.tsx');
const cobros = leer('components/dashboard/CobrosClientes.tsx');
const arranque = leer('components/contabilidad/AvisoArranque.tsx');
const antiguos = leer('app/dashboard/movimientos/antiguos/page.tsx');

/** Trozo de `texto` entre dos marcas (falla si falta alguna). */
function trozo(texto, desde, hasta) {
  const i = texto.indexOf(desde);
  assert.ok(i >= 0, `no encuentro «${desde}»`);
  const j = texto.indexOf(hasta, i + desde.length);
  assert.ok(j >= 0, `no encuentro «${hasta}» despues de «${desde}»`);
  return texto.slice(i, j);
}

// ---------------------------------------------------------------------------
// Banderas de acceso del panel: cada una con los permisos que pide el servidor
// ---------------------------------------------------------------------------

const BANDERAS = {
  cobros: ['ventas:read', 'contabilidad:read'],
  aeat: ['impuestos:read'],
  arranque: ['contabilidad:read'],
  nuevaVenta: ['ventas:write'],
  nuevoGasto: ['compras:write'],
  abrirVentas: ['ventas:read', 'contabilidad:read'],
  abrirGastos: ['compras:read', 'contabilidad:read'],
  verifactu: ['ventas:read'],
  impuestosEscribir: ['impuestos:write'],
  leerResumen: ['contabilidad:read', 'tesoreria:read'],
  leerVentasCliente: ['contabilidad:read', 'tesoreria:read', 'ventas:read'],
};

const bloqueAcceso = trozo(panel, 'setAcceso({', '});');

for (const [bandera, permisos] of Object.entries(BANDERAS)) {
  test(`panel: acceso.${bandera} pide ${permisos.join(' o ')}`, () => {
    const decl = new RegExp(`\\b${bandera}: tieneAlgunPermiso\\(user, \\[([^\\]]*)\\]\\)`).exec(bloqueAcceso);
    assert.ok(decl, `no encuentro ${bandera}: tieneAlgunPermiso(user, [...]) en setAcceso`);
    assert.deepEqual(decl[1].split(',').map((p) => p.trim().replaceAll("'", '')), permisos);
  });
}

test('panel: no hay banderas de acceso sin comprobar en este test', () => {
  const nombres = [...bloqueAcceso.matchAll(/^\s+(\w+): tieneAlgunPermiso\(/gm)].map((m) => m[1]);
  assert.deepEqual(nombres.sort(), Object.keys(BANDERAS).sort());
});

// ---------------------------------------------------------------------------
// 1) A1: «Crear una factura» solo con ventas:write
// ---------------------------------------------------------------------------

test('A1: CobrosClientes recibe puedeCrear (acceso.nuevaVenta) y sin el no pinta «Crear una factura»', () => {
  assert.match(panel, /<CobrosClientes anio=\{selectedYear\} puedeCrear=\{!!acceso\?\.nuevaVenta\} \/>/);
  assert.match(cobros, /export function CobrosClientes\(\{ anio, puedeCrear = false \}: \{ anio: number; puedeCrear\?: boolean \}\)/);
  assert.match(cobros, /\{puedeCrear && \(\s*<Link\s+href="\/dashboard\/facturas\/nueva"[^>]*>\s*Crear una factura\s*<\/Link>\s*\)\}/);
  // El enlace solo aparece una vez, y es el condicionado.
  assert.equal(cobros.split('/dashboard/facturas/nueva').length - 1, 1);
});

// ---------------------------------------------------------------------------
// 2) A3: plazos vencidos sin impuestos:write
// ---------------------------------------------------------------------------

test('A3: sin impuestos:write no se pide marcar como presentados ni «Indica desde cuándo»', () => {
  const aviso = trozo(panel, '{vencidosAeat > 0 && (', '{vencimientosAeat === null ?');
  assert.match(
    aviso,
    /\{acceso\?\.impuestosEscribir\s*\? 'Si los presentó tu gestoría, márcalos como presentados fuera de la app\.'\s*: 'Si ya están presentados, avisa a quien lleva los impuestos para que los marque\.'\}/,
  );
  assert.match(aviso, /\{acceso\?\.impuestosEscribir && \(\s*<p>\s*¿Empezaste a llevar los impuestos[\s\S]*?Indica desde cuándo[\s\S]*?<\/p>\s*\)\}/);
  // Cada invitacion a escribir sale una sola vez (la condicionada).
  assert.equal(aviso.split('márcalos como presentados').length - 1, 1);
  assert.equal(aviso.split('Indica desde cuándo').length - 1, 1);
  // El enlace de lectura a Estado fiscal se queda para todos.
  assert.match(aviso, /Revísalos en Estado fiscal:/);
  assert.match(aviso, /href=\{`\/dashboard\/fiscal\/estado\?ejercicio=\$\{anio\}`\}/);
});

// ---------------------------------------------------------------------------
// 3) A4: boton del aviso de «Traer la contabilidad»
// ---------------------------------------------------------------------------

test('A4: AvisoArranque lee contabilidad:write y admin:empresa al montar, no en el render', () => {
  assert.match(arranque, /traer: tieneAlgunPermiso\(user, \['contabilidad:write'\]\)/);
  assert.match(arranque, /aplicar: tieneAlgunPermiso\(user, \['admin:empresa'\]\)/);
  const efecto = trozo(arranque, 'useEffect(() => {', '}, []);');
  assert.match(efecto, /const user = getUser\(\);/);
  assert.equal(arranque.split('getUser()').length - 1, 1, 'getUser() solo dentro del efecto');
});

test('A4: «Seguir o deshacer» solo con admin:empresa; traer o completar con contabilidad:write; el resto «Ver el estado»', () => {
  assert.match(arranque, /const boton = \(aviso\.nivel === 'A_MEDIAS' \? puede\.aplicar : puede\.traer\) \? estilo\.boton : 'Ver el estado';/);
  // La etiqueta pintada es la calculada y la URL no cambia.
  assert.match(arranque, /href=\{aviso\.enlace\}/);
  assert.match(arranque, /\{boton\} <ArrowRight size=\{16\} \/>/);
  assert.doesNotMatch(arranque, /\{estilo\.boton\} <ArrowRight/);
});

// ---------------------------------------------------------------------------
// 4) A5 + nuevo: frases de nominas segun nominasIncluidas
// ---------------------------------------------------------------------------

test('A5: las frases fijas sobre nóminas solo salen si el resumen no trae nominasIncluidas === false', () => {
  assert.match(panel, /const conNominas = r\?\.nominasIncluidas !== false;/);
  assert.match(panel, /facturas de venta y de gasto\{conNominas \? ' y de las nóminas' : ''\}, cobradas o no\./);
  assert.match(
    panel,
    /\{conNominas\s*\? 'Las gráficas se llenan solas [^']*y las nóminas contabilizadas, cada una en su mes\.'\s*: 'Las gráficas se llenan solas [^']*y las facturas de gasto, cada una en su mes\.'\}/,
  );
  assert.match(panel, /\{conNominas \? ' Los gastos incluyen las nóminas\.' : ''\} El periodo se cambia arriba\./);
  assert.match(panel, /pagadas o no\{conNominas \? ', y las nóminas aparte' : ''\}\. Los abonos/);
  assert.match(panel, /\{conNominas \? 'Las nóminas van en «Personal» y las compras de inmovilizado no cuentan\.' : 'Las compras de inmovilizado no cuentan\.'\}/);
});

test('A5: ninguna frase de nóminas queda fuera del condicional', () => {
  // Las unicas lineas que afirman que hay nominas en las cifras llevan conNominas (o son la fila y el aviso, que ya miran el resumen).
  const frases = ['y de las nóminas', 'nóminas contabilizadas', 'Los gastos incluyen las nóminas', 'las nóminas aparte', 'Las nóminas van en'];
  for (const frase of frases) {
    const lineas = panel.split('\n').filter((l) => l.includes(frase));
    assert.equal(lineas.length, 1, `«${frase}» debe salir una sola vez`);
    assert.match(lineas[0], /conNominas|^\s*\? '/, `«${frase}» sin condicionar`);
  }
});

test('A5: el aviso de gastos sin nóminas vale para cualquier perfil sin datos de personal (no habla solo de Tesorería)', () => {
  const aviso = trozo(panel, '{!r.nominasIncluidas && (', ')}');
  assert.match(aviso, /Los gastos no incluyen las nóminas: tu acceso no incluye los datos de personal\./);
  assert.doesNotMatch(aviso, /Tesorer/);
});

// ---------------------------------------------------------------------------
// 5) A6: «Lo presenta la gestoría» con los años de gestoría de la empresa
// ---------------------------------------------------------------------------

test('A6: la etiqueta de gestoría sale de aniosEmpresa.aniosGestoria, sin leer el arranque', () => {
  assert.match(panel, /gestoria=\{aniosEmpresa\.aniosGestoria\.some\(\(a\) => alerta\.periodo\.endsWith\(` \$\{a\}`\)\)\}/);
  assert.doesNotMatch(panel, /arranqueApi/);
  assert.doesNotMatch(panel, /anioGestoria\b/);
  assert.doesNotMatch(panel, /llevanzaAnterior/);
  // El campo existe en lo que devuelve useAniosEmpresa.
  assert.match(leer('lib/useAniosEmpresa.ts'), /^\s+aniosGestoria,$/m);
});

// ---------------------------------------------------------------------------
// 6) A7: Movimientos antiguos con solo Tesorería
// ---------------------------------------------------------------------------

test('A7: la flecha y el enlace a Movimientos solo con contabilidad:read; sin el, vuelve al Resumen y sin la frase', () => {
  assert.match(antiguos, /setVerMovimientos\(tieneAlgunPermiso\(u, \['contabilidad:read'\]\)\)/);
  assert.match(antiguos, /const \[verMovimientos, setVerMovimientos\] = useState\(false\);/);
  assert.match(antiguos, /href=\{verMovimientos \? '\/dashboard\/movimientos' : '\/dashboard'\}/);
  assert.match(antiguos, /aria-label=\{verMovimientos \? 'Volver a Movimientos' : 'Volver al resumen'\}/);
  assert.match(
    antiguos,
    /ni en la contabilidad\s*\{verMovimientos && \(\s*<>\s*: los cargos y abonos de los asientos están en\{' '\}\s*<Link href="\/dashboard\/movimientos"[^>]*>\s*Movimientos\s*<\/Link>\s*<\/>\s*\)\}/,
  );
  // No queda ningun enlace a /dashboard/movimientos sin condicionar.
  assert.equal(antiguos.split('href="/dashboard/movimientos"').length - 1, 1);
});

// ---------------------------------------------------------------------------
// 7) Con solo Tesorería no se pintan los bloques de detalle como vacíos
// ---------------------------------------------------------------------------

test('solo Tesorería: sin abrirVentas / abrirGastos no se pintan «Análisis de ingresos», «Detalle de gastos» ni «Últimas facturas»', () => {
  assert.match(panel, /const sinDetalleVentas = acceso !== null && !acceso\.abrirVentas;/);
  assert.match(panel, /const sinDetalleGastos = acceso !== null && !acceso\.abrirGastos;/);
  assert.match(panel, /\{!sinDetalleVentas && \(\s*<section aria-labelledby="analisis-ingresos"/);
  assert.match(panel, /\{!sinAccesoResumen && !sinDetalleGastos && \(\s*<section aria-labelledby="detalle-gastos"/);
  assert.match(panel, /\{!\(sinDetalleVentas && sinDetalleGastos\) && \(\s*<section aria-labelledby="ultimas-facturas"/);
  // Sin ninguno de los dos, tampoco el titulo «Clientes y proveedores» con su selector de periodo.
  assert.match(panel, /\{\(\(!sinAccesoResumen && !anioVacio\) \|\| soloVentasPorCliente\) && !\(sinDetalleVentas && sinDetalleGastos\) && \(/);
});

// ---------------------------------------------------------------------------
// 8) A8: no se piden las lecturas que el perfil no puede leer
// ---------------------------------------------------------------------------

test('A8: useLectura no pide la ruta con activa=false (queda en sinAcceso) y espera con null (sigue en cargando)', () => {
  assert.match(panel, /function useLectura<T>\(ruta: string, activa: boolean \| null = true\): Lectura<T> \{/);
  const cuerpo = trozo(panel, 'function useLectura<T>(', 'const reintentar');
  // Arranca en 'cargando': con null no se toca, asi siguen los esqueletos del primer render.
  assert.match(cuerpo, /useState<[^(]*\(\{ estado: 'cargando', datos: null, error: null \}\)/);
  const efecto = trozo(cuerpo, 'useEffect(() => {', 'apiFetch<T>(');
  assert.match(efecto, /if \(activa === null\) return;\s*if \(activa === false\) \{\s*setS\(\{ estado: 'sinAcceso', datos: null, error: null \}\);\s*return;\s*\}/);
  assert.match(cuerpo, /\}, \[ruta, intento, activa\]\);/);
  // El 403 del servidor sigue pasando a 'sinAcceso'.
  assert.match(cuerpo, /e\.status === 403\) setS\(\{ estado: 'sinAcceso'/);
});

test('A8: cada lectura del panel va con el permiso de su ruta en el servidor', () => {
  assert.match(panel, /const leerResumen = acceso \? acceso\.leerResumen : null;/);
  assert.match(panel, /const leerVentasCliente = acceso \? acceso\.leerVentasCliente : null;/);
  const RUTAS = {
    'summary': 'leerResumen',
    'fiscal': 'leerResumen',
    'by-category': 'leerResumen',
    'by-month': 'leerResumen',
    'ultimas-facturas': 'leerResumen',
    'gastos-por-proveedor': 'leerResumen',
    'ingresos-por-cliente': 'leerVentasCliente',
  };
  const llamadas = [...panel.matchAll(/useLectura<[^>]+>\(`\/movements\/stats\/([a-z-]+)\?[^`]*`(?:, (\w+))?\)/g)];
  assert.equal(llamadas.length, Object.keys(RUTAS).length);
  for (const [, ruta, bandera] of llamadas) assert.equal(bandera, RUTAS[ruta], `/movements/stats/${ruta}`);
});

test('A8: el perfil Ventas conserva su bloque: sinAccesoResumen, soloVentasPorCliente y la moneda de la empresa', () => {
  assert.match(panel, /const sinAccesoResumen = resumen\.estado === 'sinAcceso';/);
  assert.match(panel, /const soloVentasPorCliente = sinAccesoResumen && clientes\.estado !== 'sinAcceso';/);
  assert.match(panel, /if \(!soloVentasPorCliente \|\| monedaEmpresa\) return;/);
  assert.match(panel, /companyPath\('\/legal-config'\)/);
});
