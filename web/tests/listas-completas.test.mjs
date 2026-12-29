// El servidor da 200 filas por petición como mucho, aunque se le pidan 1000. El desplegable de
// productos de una factura (y antes el de clientes) se quedaba en las 200 primeras, sin avisar.
// Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const cargar = async () => {
  assert.ok(existsSync(new URL('../lib/paginas.ts', import.meta.url)), 'falta lib/paginas.ts');
  return (await import('../lib/paginas.ts')).todasLasPaginas;
};
const filas = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}` }));
const ids = (xs) => xs.map((x) => x.id);
/** Un servidor como el real: 200 como mucho, con el total. `antes` se llama con cada desplazamiento. */
const servidor = (estado, antes = () => {}) => async (consulta) => {
  const p = new URLSearchParams(consulta);
  const desde = Number(p.get('offset'));
  antes(desde);
  return { items: estado.filas.slice(desde, desde + Math.min(Number(p.get('limit')), 200)), total: estado.filas.length };
};

test('trae todas las filas, en su orden y con las peticiones justas', async () => {
  const todasLasPaginas = await cargar();
  for (const [n, peticiones] of [[0, 1], [1, 1], [200, 1], [201, 2], [405, 3], [3000, 15]]) {
    const pedidas = [];
    const estado = { filas: filas(n) };
    const r = await todasLasPaginas(servidor(estado, (d) => pedidas.push(d)));
    assert.deepEqual(ids(r), ids(estado.filas), `${n} filas`);
    assert.equal(pedidas.length, peticiones, `${n} filas`);
  }
});

test('no pide más de cuatro a la vez', async () => {
  const todasLasPaginas = await cargar();
  const pedir = servidor({ filas: filas(3000) });
  let ahora = 0;
  let maximo = 0;
  await todasLasPaginas(async (c) => {
    maximo = Math.max(maximo, ++ahora);
    await new Promise((r) => setTimeout(r, 2));
    ahora--;
    return pedir(c);
  });
  assert.ok(maximo > 1 && maximo <= 4, `a la vez: ${maximo}`);
});

test('si alguien borra o da de alta mientras se carga, no falta ninguna ni sale repetida', async () => {
  const todasLasPaginas = await cargar();
  const cambios = {
    borra: (f) => f.filter((x) => x.id !== 'p10'),
    'da de alta': (f) => [{ id: 'nuevo' }, ...f],
    // Cambia un código y la fila salta al principio: el total no cambia.
    'mueve una fila': (f) => [f[1450], ...f.filter((x) => x.id !== 'p1450')],
  };
  // El cambio llega en el primer lote de cuatro peticiones o en el segundo.
  for (const [nombre, cambio] of Object.entries(cambios)) for (const cuando of [200, 1000]) {
    const estado = { filas: filas(1500) };
    let hecho = false;
    const r = await todasLasPaginas(
      servidor(estado, (desde) => {
        if (desde >= cuando && !hecho) {
          hecho = true;
          estado.filas = cambio(estado.filas);
        }
      }),
    );
    assert.deepEqual(ids(r), ids(estado.filas), `${nombre}, ${cuando}`);
  }
});

test('conserva el orden aunque las respuestas lleguen al revés, y vale si el servidor da menos de 200', async () => {
  const todasLasPaginas = await cargar();
  const todas = filas(950);
  const pedir = async (tope, consulta) => {
    const desde = Number(new URLSearchParams(consulta).get('offset'));
    await new Promise((r) => setTimeout(r, (1000 - desde) / 50));
    return { items: todas.slice(desde, desde + tope), total: todas.length };
  };
  for (const tope of [200, 50]) assert.deepEqual(ids(await todasLasPaginas((c) => pedir(tope, c))), ids(todas), `de ${tope} en ${tope}`);
});

test('una fila que viene en dos páginas sale una vez', async () => {
  const todasLasPaginas = await cargar();
  const r = await todasLasPaginas(async (c) => ({ items: c.includes('offset=0') ? filas(200) : [{ id: 'p199' }, { id: 'p200' }], total: 202 }));
  assert.deepEqual(ids(r), ids(filas(201)));
});

test('si falla una petición, falla todo: nunca una lista a medias', async () => {
  const todasLasPaginas = await cargar();
  const pedir = servidor({ filas: filas(1500) });
  for (const falla of [0, 400, 1200]) {
    await assert.rejects(todasLasPaginas((c) => (c.endsWith(`offset=${falla}`) ? Promise.reject(new Error('corte')) : pedir(c))), /corte/, `en ${falla}`);
  }
});

test('siempre termina: total que no cuadra, total que cambia sin parar o respuesta sin paginar', async () => {
  const todasLasPaginas = await cargar();
  assert.deepEqual(ids(await todasLasPaginas(async (c) => ({ items: c.includes('offset=0') ? [{ id: 'a' }, { id: 'b' }] : [], total: 9 }))), ['a', 'b']);
  let total = 400;
  assert.equal((await todasLasPaginas(async (c) => ({ items: filas(400).slice(Number(new URLSearchParams(c).get('offset')))
    .slice(0, 200), total: ++total }))).length, 400);
  assert.deepEqual(await todasLasPaginas(async () => [{ id: 'a' }]), [{ id: 'a' }]);
});

test('cada listado, con sus parámetros y su tope: facturas (500), gastos (100) y sin total (200)', async () => {
  const m = await import('../lib/paginas.ts');
  assert.ok(m.POR_SALTO && m.POR_PAGINA, 'faltan las formas de pedir facturas y gastos');
  const casos = [
    [m.POR_SALTO, 1200, ['?take=500&skip=0', '?take=500&skip=500', '?take=500&skip=1000']],
    [m.POR_PAGINA, 230, ['?limit=100&page=1', '?limit=100&page=2', '?limit=100&page=3']],
  ];
  for (const [forma, n, esperadas] of casos) {
    const todas = filas(n);
    const pedidas = [];
    const r = await m.todasLasPaginas(async (c) => {
      pedidas.push(c);
      const p = new URLSearchParams(c);
      const tope = Number(p.get('take') ?? p.get('limit'));
      const desde = p.has('skip') ? Number(p.get('skip')) : (Number(p.get('page')) - 1) * tope;
      return { items: todas.slice(desde, desde + tope), total: n };
    }, forma);
    assert.deepEqual(ids(r), ids(todas));
    assert.deepEqual(pedidas, esperadas);
  }
});

test('un listado sin total (una lista a secas) se pide hasta que viene una página corta', async () => {
  const todasLasPaginas = await cargar();
  for (const [n, peticiones] of [[0, 1], [199, 1], [200, 2], [450, 3]]) {
    const todas = filas(n);
    let pedidas = 0;
    const r = await todasLasPaginas(async (c) => {
      pedidas++;
      const desde = Number(new URLSearchParams(c).get('offset'));
      return todas.slice(desde, desde + 200);
    });
    assert.deepEqual(ids(r), ids(todas), `${n} filas`);
    assert.equal(pedidas, peticiones, `${n} filas`);
  }
  // Un servidor que no pagina y lo da todo de una vez: no se queda pidiendo.
  let veces = 0;
  assert.equal((await todasLasPaginas(async () => (veces++, filas(700)))).length, 700);
  assert.ok(veces <= 2, `pedido ${veces} veces`);
});

test('ficha del cliente, proformas, abonos y movimientos antiguos piden la lista entera', () => {
  // La ficha pide sus facturas enteras de una vez, con los totales ya hechos por el servidor.
  assert.match(leer('../app/dashboard/clientes/[id]/page.tsx'), /apiFetch<CobrosDelCliente>\(companyPath\(`\/clientes\/\$\{encodeURIComponent\(clienteId\)\}\/cobros\$\{q\}`\)\)/);
  assert.match(
    leer('../app/dashboard/proformas/page.tsx'),
    /todasLasPaginas<Proforma>\(\(consulta\) => apiFetch\(companyPath\(`\/income-invoices\$\{consulta\}&estadoDocumento=PROFORMA`\)\), POR_SALTO\)/,
  );
  const abono = leer('../components/compras/AplicacionesAbono.tsx');
  assert.match(abono, /`\/expense-invoices\$\{consulta\}&supplierId=\$\{encodeURIComponent\(gasto\.supplier\.id\)\}&tipo=facturas&pago=por_pagar`/);
  assert.match(abono, /POR_PAGINA,/);
  assert.match(leer('../app/dashboard/movimientos/antiguos/page.tsx'), /todasLasPaginas<Movement>\(\(consulta\) => apiFetch\(companyPath\(`\/movements\$\{consulta\}&\$\{params\}`\)\)\)/);
  for (const ruta of ['app/dashboard/clientes/[id]/page.tsx', 'app/dashboard/proformas/page.tsx', 'components/compras/AplicacionesAbono.tsx', 'app/dashboard/movimientos/antiguos/page.tsx']) {
    assert.doesNotMatch(leer(`../${ruta}`), /take=500|take: '500'|limit=100|limit: '100'/, ruta);
  }
});

test('si no se cargan las facturas del cliente, la ficha lo dice en vez de enseñar cero euros', () => {
  const ficha = leer('../app/dashboard/clientes/[id]/page.tsx');
  assert.doesNotMatch(ficha, /\.catch\(\(\) => \(\{ items: \[\]/);
  assert.match(ficha, /setErrorFacturas\(errorMessage\(e\)\)/);
  assert.match(ficha, /\{errorFacturas \? \(/);
});

test('si una lista no se carga, la pantalla no dice que está vacía ni enseña la de antes', () => {
  const ficha = leer('../app/dashboard/clientes/[id]/page.tsx');
  assert.match(ficha, /setCargandoFacturas\(true\);\n    setErrorFacturas\(''\);/);
  const antiguos = leer('../app/dashboard/movimientos/antiguos/page.tsx');
  assert.match(antiguos, /setLoading\(true\);\n    setError\(null\);/);
  assert.match(antiguos, /setMovements\(\[\]\);/);
  assert.match(antiguos, /\{!error && \(/);
  assert.match(antiguos, /\{loading \? '…' : eur\(totals\.net\)\}/);
  assert.match(leer('../app/dashboard/proformas/page.tsx'), /\{!error && \(/);
  const abono = leer('../components/compras/AplicacionesAbono.tsx');
  assert.match(abono, /setSinLeer\(true\);\n        setDestino\(''\);/);
  assert.match(abono, /facturas\.length === 0 && !sinLeer/);
  assert.match(abono, /if \(!destino\) return setError\('Elige a qué factura se aplica\.'\);/);
});

test('en movimientos antiguos, una carga lenta no pisa la del filtro elegido después', () => {
  const fuente = leer('../app/dashboard/movimientos/antiguos/page.tsx');
  assert.match(fuente, /const esta = \+\+carga\.current;/);
  assert.match(fuente, /if \(esta !== carga\.current\) return;/);
});

test('clientes y productos se piden enteros en cada pantalla que los necesita', () => {
  for (const ruta of ['clientes', 'facturas', 'facturas/nueva']) {
    const fuente = leer(`../app/dashboard/${ruta}/page.tsx`);
    assert.match(fuente, /todasLasPaginas<Cliente>\(\(consulta\) => apiFetch\(companyPath\(`\/clientes\$\{consulta\}`\)\)\)/, ruta);
    assert.doesNotMatch(fuente, /limit=1000/, ruta);
  }
  assert.match(leer('../app/dashboard/facturas/nueva/page.tsx'), /todasLasPaginas<Producto>\(\(consulta\) => apiFetch\(companyPath\(`\/productos\$\{consulta\}`\)\)\)/);
  // También los de baja: el desplegable solo enseña el que ya tiene la línea (un borrador anterior).
  assert.match(leer('../components/ventas/OpcionesProducto.tsx'), /\.filter\(\(p\) => !p\.bloqueado \|\| p\.id === elegido\)/);
  assert.match(leer('../components/ventas/OpcionesProducto.tsx'), /p\.bloqueado \? ' \(de baja\)' : ''/);
});

test('si no se cargan los productos, la factura lo dice en vez de enseñar el desplegable vacío', () => {
  const fuente = leer('../app/dashboard/facturas/nueva/page.tsx');
  assert.match(fuente, /setSinProductos\(prod === null\)/);
  assert.match(fuente, /\{sinProductos && \(/);
});

test('las tres plantillas usan el mismo desplegable, que no se repinta en cada tecla', () => {
  assert.ok(existsSync(new URL('../components/ventas/OpcionesProducto.tsx', import.meta.url)), 'falta OpcionesProducto');
  assert.match(leer('../components/ventas/OpcionesProducto.tsx'), /export default memo\(/);
  for (const ruta of ['app/dashboard/facturas/nueva/page.tsx', 'components/ventas/LineasEnvases.tsx', 'components/ventas/LineasCeramica.tsx']) {
    assert.match(leer(`../${ruta}`), /<OpcionesProducto productos=\{productos\} elegido=\{l\.productoServicioId\} \/>/, ruta);
  }
});
