// Bloque 7, tanda C1: regresión de los arreglos del frontend que no tenían test
// o solo uno de «existe» (PR 20 y 21): el cableado de los plazos del panel y de
// Estado fiscal, el contador de movimientos de las cuentas, las llamadas y el
// botón de la conciliación, y el margen de las cuatro secciones.
//
// Aquí no se lee el fuente buscando palabras: se EJECUTA. Cada fichero se
// transpila con el paquete typescript a una carpeta temporal y se monta con un
// React de mentira (estado, efectos y JSX como árbol de objetos, sin navegador).
// Lo que no se nombra en `sustitutos` se cambia por un sustituto vacío; lo que
// va como 'real' es el código de producción. Así se puede pulsar el botón del
// modal o el «Deshacer» de la tabla y mirar qué se le pide al servidor.
// Se ejecuta con `node --test tests/b7-c1-arreglos-frontend.test.mjs`.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(path.join(tmpdir(), 'b7c1-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

// ---------------------------------------------------------------------------
// React de mentira: lo justo para montar un componente y volver a pintarlo
// ---------------------------------------------------------------------------

const REACT_FALSO = `
let actual = null;
const mismas = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
function hueco(ini) {
  if (!actual) throw new Error('hook fuera de montar()');
  const k = actual.i++;
  if (!(k in actual.huecos)) actual.huecos[k] = ini();
  return actual.huecos[k];
}
export function useState(ini) {
  const h = hueco(() => ({ v: typeof ini === 'function' ? ini() : ini }));
  return [h.v, (v) => { h.v = typeof v === 'function' ? v(h.v) : v; }];
}
export function useRef(v) { return hueco(() => ({ current: v })); }
export function useMemo(f, deps) {
  const h = hueco(() => ({}));
  if (!mismas(h.deps, deps)) { h.v = f(); h.deps = deps; }
  return h.v;
}
export const useCallback = (f, deps) => useMemo(() => f, deps);
export function useEffect(f, deps) {
  const h = hueco(() => ({}));
  if (deps && mismas(h.deps, deps)) return;
  h.deps = deps;
  actual.efectos.push(() => { if (h.limpiar) h.limpiar(); const l = f(); h.limpiar = typeof l === 'function' ? l : undefined; });
}
export const useLayoutEffect = useEffect;
export const useId = () => hueco(() => 'id-falso');
export const Fragment = Symbol.for('b7c1.fragmento');
export function Suspense() { return null; }
export const jsx = (type, props, key) => ({ $$b7c1: true, type, props: props ?? {}, key });
export const jsxs = jsx;
/** Monta un componente (sin desplegar a sus hijos). pintar() lo ejecuta y lanza los efectos que toquen. */
export function montar(Comp, props = {}) {
  const inst = { huecos: [], i: 0, efectos: [], arbol: undefined };
  inst.pintar = () => {
    const antes = actual;
    actual = inst; inst.i = 0; inst.efectos = [];
    try { inst.arbol = Comp(props); } finally { actual = antes; }
    for (const e of inst.efectos) e();
    return inst.arbol;
  };
  return inst;
}
`;
writeFileSync(path.join(tmp, 'react-falso.mjs'), REACT_FALSO);
const URL_REACT = pathToFileURL(path.join(tmp, 'react-falso.mjs')).href;
const { montar } = await import(URL_REACT);

// ---------------------------------------------------------------------------
// «Mundo»: los ficheros de producción transpilados, con sus imports resueltos
// ---------------------------------------------------------------------------

globalThis.__b7c1 ??= {};
let mundos = 0;

/**
 * sustitutos: { '@/lib/api': { apiFetch, … } | 'real' }. Las claves van siempre
 * con «@/», también las de los imports relativos ('./api' desde lib → '@/lib/api').
 */
function crearMundo(sustitutos = {}) {
  const id = `m${++mundos}`;
  const dir = path.join(tmp, id);
  mkdirSync(dir);
  globalThis.__b7c1[id] = sustitutos;
  const hechos = new Map();
  let n = 0;

  const clave = (spec, desde) =>
    spec.startsWith('@/') ? spec : spec.startsWith('.') ? `@/${path.posix.normalize(path.posix.join(path.posix.dirname(desde.slice(2)), spec))}` : spec;

  const fichero = (k) => {
    for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
      const f = path.join(web, k.slice(2) + ext);
      if (existsSync(f)) return f;
    }
    throw new Error(`No existe el fuente de ${k}`);
  };

  function sustituto(k, clausula) {
    const m = /^(?:([\w$]+)\s*,?\s*)?(?:\{([\s\S]*)\})?$/.exec(clausula.trim());
    if (!m) throw new Error(`Import que este test no sabe sustituir: ${clausula} de ${k}`);
    const nombres = (m[2] ?? '').split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean);
    const lineas = [
      `const m = globalThis.__b7c1[${JSON.stringify(id)}][${JSON.stringify(k)}] ?? {};`,
      `const falso = (nombre) => Object.defineProperty(() => null, 'name', { value: nombre });`,
      ...nombres.map((x) => `export const ${x} = ${JSON.stringify(x)} in m ? m[${JSON.stringify(x)}] : falso(${JSON.stringify(x)});`),
    ];
    if (m[1]) lineas.push(`export default 'default' in m ? m.default : falso(${JSON.stringify(m[1])});`);
    const destino = path.join(dir, `s${++n}.mjs`);
    writeFileSync(destino, lineas.join('\n'));
    return pathToFileURL(destino).href;
  }

  function compilar(k) {
    if (hechos.has(k)) return hechos.get(k);
    const destino = path.join(dir, `f${++n}.mjs`);
    const url = pathToFileURL(destino).href;
    hechos.set(k, url);
    const origen = fichero(k);
    let js = ts.transpileModule(readFileSync(origen, 'utf-8'), {
      fileName: origen,
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
    js = js.replace(/^import\s+([^'"]*?)\s+from\s+(['"])([^'"]+)\2/gm, (_, clausula, __, spec) => {
      if (spec === 'react' || spec === 'react/jsx-runtime') return `import ${clausula} from '${URL_REACT}'`;
      const kk = clave(spec, k);
      return `import ${clausula} from '${sustitutos[kk] === 'real' ? compilar(kk) : sustituto(kk, clausula)}'`;
    });
    writeFileSync(destino, js);
    return url;
  }

  return { importar: (k) => import(compilar(k)) };
}

// ---------------------------------------------------------------------------
// Mirar el árbol
// ---------------------------------------------------------------------------

const esNodo = (x) => !!x && typeof x === 'object' && x.$$b7c1 === true;

function* recorrer(x) {
  if (Array.isArray(x)) for (const y of x) yield* recorrer(y);
  else if (esNodo(x)) {
    yield x;
    for (const v of Object.values(x.props)) yield* recorrer(v);
  }
}
const buscar = (arbol, cumple) => [...recorrer(arbol)].filter(cumple);
const deTipo = (arbol, nombre) => buscar(arbol, (x) => x.type === nombre || (typeof x.type === 'function' && x.type.name === nombre));

function texto(x) {
  if (x == null || typeof x === 'boolean') return '';
  if (typeof x === 'string' || typeof x === 'number') return String(x);
  if (Array.isArray(x)) return x.map(texto).join('');
  return esNodo(x) ? texto(x.props.children) : '';
}

const espera = (ms = 5) => new Promise((r) => setTimeout(r, ms));

/** Pinta, deja correr promesas y temporizadores, y vuelve a pintar, hasta que se asienta. */
async function asentar(inst, veces = 4) {
  for (let i = 0; i < veces; i++) {
    inst.pintar();
    await espera();
  }
  return inst.pintar();
}

/** Sustituto de lib/api que apunta lo que se le pide y responde según la ruta. */
function apiFalsa(responder = () => null) {
  const llamadas = [];
  return {
    llamadas,
    modulo: {
      companyPath: (p) => `/companies/E1${p.startsWith('/') ? p : `/${p}`}`,
      errorMessage: (e) => (e instanceof Error ? e.message : String(e)),
      apiFetch: async (ruta, init) => {
        llamadas.push({ ruta, method: init?.method ?? 'GET', body: init?.body });
        return responder(ruta, init);
      },
    },
  };
}

// ===========================================================================
// 1. Plazos del panel (PR 20, 7b74e23)
// ===========================================================================

test('plazos · el calendario general no parte el día: con n = 1 salen el 190, el 303 y el 390 del 1 de febrero', async () => {
  const mundo = crearMundo({ '@/lib/cortarPlazos': 'real', '@/lib/anios': 'real' });
  const { proximosVencimientos } = await mundo.importar('@/lib/aeatCalendar');
  // 30-01-2027 es sábado y el 31, domingo: el 303, el 390 y el 190 acaban los tres el lunes 1 de febrero.
  const { visibles, mas } = proximosVencimientos('2027-01-21', 1, 2026);
  assert.deepEqual(
    visibles.map((v) => [v.modelo, v.fechaVencimiento]),
    [
      ['Modelo 190', '2027-02-01'],
      ['Modelo 303', '2027-02-01'],
      ['Modelo 390', '2027-02-01'],
    ],
  );
  assert.ok(mas > 0, 'quedan plazos posteriores (347, 200, los de 2027) y tiene que decirse cuántos');
  // Y el recuento cuadra: visibles + mas son todos los que quedan desde hoy.
  const todos = proximosVencimientos('2027-01-21', 500, 2026);
  assert.equal(todos.mas, 0);
  assert.equal(visibles.length + mas, todos.visibles.length);
});

/** Monta el hook useVencimientosAeat de producción con el calendario y el corte reales. */
async function montarHookPlazos({ hoy, n, modelosPorEjercicio }) {
  const api = apiFalsa((ruta) => {
    if (!modelosPorEjercicio) throw new Error('sin permiso de impuestos');
    const ejercicio = Number(/ejercicio=(\d+)/.exec(ruta)[1]);
    return modelosPorEjercicio[ejercicio] ?? [];
  });
  const mundo = crearMundo({
    '@/lib/aeatCalendar': 'real',
    '@/lib/cortarPlazos': 'real',
    '@/lib/anios': 'real',
    '@/lib/api': api.modulo,
    '@/lib/useAniosEmpresa': {
      useAniosEmpresa: () => ({ listo: true, primeroReal: 2026, actual: 2027 }),
      useHoyIso: () => hoy,
    },
  });
  const { useVencimientosAeat } = await mundo.importar('@/lib/useVencimientosAeat');
  const inst = montar(() => useVencimientosAeat(n, true));
  return { estado: await asentar(inst), api };
}

const modelo = (codigo, fechaVencimiento, estado = 'vigente') => ({
  id: `${codigo}-${fechaVencimiento}-${estado}`,
  codigo,
  descripcion: '',
  ejercicio: 2026,
  periodo: '4T',
  periodoEtiqueta: '4T',
  estado,
  fechaVencimiento,
  tieneBorrador: false,
});

test('plazos · con los del servidor, el 303, el 349 y el 390 entran aunque el cuarto sea el 180 del mismo día', async () => {
  // Desordenados a propósito: el hook los ordena por fecha y código antes de cortar.
  const delServidor = [
    modelo('347', '2027-03-01'),
    modelo('390', '2027-02-01'),
    modelo('303', '2027-02-01'),
    modelo('111', '2027-01-20'),
    modelo('349', '2027-02-01'),
    modelo('180', '2027-02-01'),
    modelo('115', '2027-01-20'),
    modelo('123', '2027-01-20'),
    modelo('303', '2026-10-20', 'expirado'),
  ];
  const { estado, api } = await montarHookPlazos({ hoy: '2027-01-10', n: 4, modelosPorEjercicio: { 2026: delServidor, 2027: [] } });
  assert.deepEqual(api.llamadas.map((l) => l.ruta).sort(), [
    '/companies/E1/impuestos/modelos?ejercicio=2026&tab=activos',
    '/companies/E1/impuestos/modelos?ejercicio=2027&tab=activos',
  ]);
  assert.equal(estado.delServidor, true);
  assert.deepEqual(
    estado.vencimientos.map((v) => v.modelo),
    ['Modelo 111', 'Modelo 115', 'Modelo 123', 'Modelo 180', 'Modelo 303', 'Modelo 349', 'Modelo 390'],
  );
  // El 347 queda fuera, y se cuenta: es lo que pinta «Hay 1 plazo más».
  assert.equal(estado.mas, 1);
  assert.equal(estado.vencidos, 1);
});

test('plazos · si el corte cae entre dos días, el hook enseña justo n y cuenta el resto', async () => {
  const delServidor = [modelo('111', '2027-01-20'), modelo('115', '2027-01-20'), modelo('303', '2027-02-01'), modelo('347', '2027-03-01')];
  const { estado } = await montarHookPlazos({ hoy: '2027-01-10', n: 2, modelosPorEjercicio: { 2026: delServidor } });
  assert.deepEqual(estado.vencimientos.map((v) => v.modelo), ['Modelo 111', 'Modelo 115']);
  assert.equal(estado.mas, 2);
});

test('plazos · sin poder leer los del servidor, el hook pasa el `mas` del calendario general', async () => {
  const { estado } = await montarHookPlazos({ hoy: '2027-01-21', n: 1, modelosPorEjercicio: null });
  assert.equal(estado.delServidor, false);
  assert.deepEqual(estado.vencimientos.map((v) => v.modelo), ['Modelo 190', 'Modelo 303', 'Modelo 390']);
  assert.ok(estado.mas > 0);
  assert.equal(estado.vencidos, 0);
});

const VENCIMIENTO = { id: 'v1', modelo: 'Modelo 303', periodo: '4T de 2026', fechaVencimiento: '2027-02-01', diasFaltantes: 11, enlace: '/x' };

/** Estado fiscal montado con lo que le devuelva el hook de plazos. */
async function montarEstadoFiscal(plazos) {
  const pedidos = [];
  const mundo = crearMundo({
    '@/lib/cortarPlazos': 'real',
    '@/lib/anios': 'real',
    '@/lib/aeatCalendar': 'real',
    'next/navigation': { useSearchParams: () => ({ get: () => null }) },
    '@/lib/auth': { getUser: () => ({ id: 'u1' }), tieneAlgunPermiso: () => true },
    '@/lib/useAniosEmpresa': {
      useAniosEmpresa: () => ({ listo: true, actual: 2027, primeroApp: 2026, primeroReal: 2026, aniosGestoria: [], anios: () => [2026, 2027], aniosModelos: () => [2026, 2027] }),
      useElegido: (_url, porDefecto) => [porDefecto, () => {}, false],
    },
    '@/lib/useVencimientosAeat': {
      leerModelosImpuesto: async () => [],
      useVencimientosAeat: (n) => {
        pedidos.push(n);
        return plazos;
      },
    },
  });
  const pagina = (await mundo.importar('@/app/dashboard/fiscal/estado/page')).default;
  const [interior] = deTipo(pagina(), 'EstadoFiscal');
  assert.ok(interior, 'la página monta EstadoFiscal dentro del Suspense');
  return { arbol: await asentar(montar(interior.type)), pedidos };
}

test('plazos · Estado fiscal dice cuántos plazos quedan sin enseñar, y solo si queda alguno', async () => {
  const con = await montarEstadoFiscal({ vencimientos: [VENCIMIENTO], mas: 3, vencidos: 0, vencidosPorAnio: {}, delServidor: true });
  assert.deepEqual([...new Set(con.pedidos)], [6]);
  assert.equal(deTipo(con.arbol, 'AlertCard').length, 1);
  const avisos = buscar(con.arbol, (x) => x.type === 'p' && /plazos? más/.test(texto(x)));
  assert.deepEqual(avisos.map(texto), ['Hay 3 plazos más, con fecha posterior.']);

  const uno = await montarEstadoFiscal({ vencimientos: [VENCIMIENTO], mas: 1, vencidos: 0, vencidosPorAnio: {}, delServidor: true });
  assert.deepEqual(buscar(uno.arbol, (x) => x.type === 'p' && /plazos? más/.test(texto(x))).map(texto), ['Hay 1 plazo más, con fecha posterior.']);

  const sin = await montarEstadoFiscal({ vencimientos: [VENCIMIENTO], mas: 0, vencidos: 0, vencidosPorAnio: {}, delServidor: true });
  assert.deepEqual(buscar(sin.arbol, (x) => x.type === 'p' && /plazos? más/.test(texto(x))), []);
});

/** El panel montado con lo que le devuelva el hook de plazos. */
async function montarPanel(plazos, { conImpuestos = true } = {}) {
  const pedidos = [];
  const pendiente = () => new Promise(() => {});
  const mundo = crearMundo({
    '@/lib/cortarPlazos': 'real',
    '@/lib/anios': 'real',
    '@/lib/moneda': 'real',
    '@/lib/quarters': 'real',
    '@/lib/panel': 'real',
    '@/lib/api': { ApiError: class ApiError extends Error {}, apiFetch: pendiente, companyPath: (p) => p, errorMessage: (e) => String(e) },
    '@/lib/auth': {
      // B8-ABD-10: el panel escucha la sesión para volver a calcular el acceso.
      EVENTO_SESION: 'sesion',
      getUser: () => ({ id: 'u1', email: 'persona@example.test' }),
      // Como el servidor: solo el permiso de impuestos abre los plazos.
      tieneAlgunPermiso: (_u, permisos) => conImpuestos || !permisos.includes('impuestos:read'),
    },
    '@/lib/urlEstado': { anioOTodosDeUrl: () => 2027, ponerEnUrl: () => {} },
    '@/lib/useAniosEmpresa': {
      useAniosEmpresa: () => ({ listo: true, actual: 2027, primero: 2026, primeroApp: 2026, primeroReal: 2026, aniosGestoria: [], conDatos: [], anios: () => [2026, 2027] }),
    },
    '@/lib/useVencimientosAeat': {
      useVencimientosAeat: (n, activo) => {
        pedidos.push([n, activo]);
        return plazos;
      },
    },
  });
  const Panel = (await mundo.importar('@/app/dashboard/page')).default;
  const antes = globalThis.window;
  globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} };
  try {
    return { arbol: await asentar(montar(Panel)), pedidos };
  } finally {
    globalThis.window = antes;
  }
}

test('plazos · el panel pinta «Hay N plazos más» con el enlace a Estado fiscal, y nada si no queda ninguno', async () => {
  const plazos = { vencimientos: [VENCIMIENTO], mas: 3, vencidos: 0, vencidosPorAnio: {}, delServidor: true };
  const con = await montarPanel(plazos);
  // Pide 4 y, ya leída la sesión, activo.
  assert.deepEqual(con.pedidos.at(-1), [4, true]);
  const seccion = buscar(con.arbol, (x) => x.type === 'section' && x.props['aria-labelledby'] === 'vencimientos-aeat');
  assert.equal(seccion.length, 1, 'con impuestos:read sale la sección de plazos');
  assert.equal(deTipo(seccion, 'AlertCard').length, 1);
  const avisos = buscar(seccion, (x) => x.type === 'p' && /plazos? más/.test(texto(x)));
  assert.equal(avisos.length, 1);
  assert.match(texto(avisos[0]), /^Hay 3 plazos más, con fecha posterior: ver Estado fiscal\s*\.$/);
  const enlaces = buscar(avisos[0], (x) => x.props.href !== undefined);
  assert.deepEqual(enlaces.map((e) => [e.props.href, texto(e).trim()]), [['/dashboard/fiscal/estado', 'ver Estado fiscal']]);

  const sin = await montarPanel({ ...plazos, mas: 0 });
  assert.equal(deTipo(sin.arbol, 'AlertCard').length, 1);
  assert.deepEqual(buscar(sin.arbol, (x) => x.type === 'p' && /plazos? más/.test(texto(x))), []);
});

test('plazos · sin impuestos:read el panel no pinta la sección ni activa la lectura de plazos', async () => {
  const { arbol, pedidos } = await montarPanel({ vencimientos: [VENCIMIENTO], mas: 3, vencidos: 0, vencidosPorAnio: {}, delServidor: true }, { conImpuestos: false });
  assert.deepEqual(pedidos.at(-1), [4, false]);
  assert.deepEqual(buscar(arbol, (x) => x.type === 'section' && x.props['aria-labelledby'] === 'vencimientos-aeat'), []);
  assert.deepEqual(buscar(arbol, (x) => x.type === 'p' && /plazos? más/.test(texto(x))), []);
});

// ===========================================================================
// 2. Conciliación bancaria (PR 20, 88dad5b)
// ===========================================================================

test('conciliación · lib/conciliacion.ts llama a propuestas (GET), reconcile y unreconcile (POST) del movimiento', async () => {
  const api = apiFalsa(() => ({ ok: true }));
  const { conciliacionApi } = await crearMundo({ '@/lib/api': api.modulo }).importar('@/lib/conciliacion');

  await conciliacionApi.propuestas('mov 1/2');
  await conciliacionApi.propuestas('m1', 'Ñora & Cía');
  await conciliacionApi.conciliar('m1', 'factura_gasto', 'f9');
  await conciliacionApi.conciliar('m1', 'cuenta', '62600000');
  await conciliacionApi.deshacer('m1');

  assert.deepEqual(api.llamadas[0], { ruta: '/companies/E1/treasury/movements/mov%201%2F2/propuestas', method: 'GET', body: undefined });
  assert.equal(api.llamadas[1].ruta, `/companies/E1/treasury/movements/m1/propuestas?buscar=${encodeURIComponent('Ñora & Cía')}`);
  assert.equal(api.llamadas[1].method, 'GET');
  assert.deepEqual(
    api.llamadas.slice(2, 4).map((l) => [l.ruta, l.method, JSON.parse(l.body)]),
    [
      ['/companies/E1/treasury/movements/m1/reconcile', 'POST', { tipoOrigen: 'factura_gasto', origenId: 'f9' }],
      ['/companies/E1/treasury/movements/m1/reconcile', 'POST', { tipoOrigen: 'cuenta', origenId: '62600000' }],
    ],
  );
  assert.deepEqual(api.llamadas[4], { ruta: '/companies/E1/treasury/movements/m1/unreconcile', method: 'POST', body: '{}' });
});

const ASIENTO = { id: 'a1', numero: '2027-0007', fecha: '2027-01-12', descripcion: 'Recibo de la luz', dias: 0 };
const FACTURA = { id: 'f1', tipoOrigen: 'factura_gasto', numero: 'G-12', numeroProveedor: null, tercero: 'Luz Ñora SL', fecha: '2027-01-10', total: 121, pendiente: 121, exacta: true };

/** El modal de conciliar de producción, con lib/conciliacion real y el servidor simulado. */
async function montarModal(propuestas) {
  const api = apiFalsa((ruta) => (ruta.includes('/propuestas') ? propuestas : { ok: true }));
  const partidas = [];
  const mundo = crearMundo({
    '@/lib/conciliacion': 'real',
    '@/lib/api': api.modulo,
    '@/lib/arranque': {
      ANIO_GESTORIA: 2026,
      partidasApi: {
        listar: async () => ({ partidas: [] }),
        conciliar: async (...a) => {
          partidas.push(a);
        },
      },
    },
    '@/lib/compras': { fechaCorta: (f) => f },
    '@/lib/moneda': { formatoImporte: (n) => `${n} EUR` },
  });
  const { ConciliarModal } = await mundo.importar('@/app/dashboard/tesoreria/conciliacion/ConciliarModal');
  const avisos = [];
  const inst = montar(ConciliarModal, {
    movimiento: { id: 'm1', fecha: '2027-01-12', importe: -121, concepto: 'RECIBO LUZ' },
    onClose: () => {},
    onConciliado: (m) => avisos.push(m),
  });
  await asentar(inst);
  /** El botón que guarda es el último del modal (el anterior es Cancelar). */
  const botonGuardar = () => buscar(inst.pintar(), (x) => x.type === 'button').at(-1);
  return { inst, api, avisos, partidas, botonGuardar };
}

test('conciliación · el modal pide las propuestas del movimiento y, al pulsar, hace el POST de conciliar con lo elegido', async () => {
  // Un único asiento que casa: viene ya marcado.
  const { api, avisos, partidas, botonGuardar } = await montarModal({ asientos: [ASIENTO], facturas: [FACTURA], hayMasFacturas: false, otraMoneda: null });
  assert.deepEqual(api.llamadas.map((l) => [l.method, l.ruta]), [['GET', '/companies/E1/treasury/movements/m1/propuestas']]);

  const boton = botonGuardar();
  assert.equal(texto(boton), 'Casar con ese asiento');
  assert.equal(boton.props.disabled, false);
  await boton.props.onClick();

  const posts = api.llamadas.filter((l) => l.method === 'POST');
  assert.deepEqual(
    posts.map((l) => [l.ruta, JSON.parse(l.body)]),
    [['/companies/E1/treasury/movements/m1/reconcile', { tipoOrigen: 'asiento', origenId: 'a1' }]],
  );
  assert.deepEqual(partidas, [], 'un asiento no va por las partidas de la gestoría');
  assert.deepEqual(avisos, ['Movimiento casado con su asiento. No se ha apuntado nada nuevo.']);
});

test('conciliación · sin nada elegido el modal no deja guardar ni llama al servidor', async () => {
  const { api, avisos, botonGuardar } = await montarModal({ asientos: [], facturas: [FACTURA], hayMasFacturas: false, otraMoneda: null });
  const boton = botonGuardar();
  assert.equal(texto(boton), 'Elige con qué conciliarlo');
  assert.equal(boton.props.disabled, true);
  await boton.props.onClick();
  assert.deepEqual(api.llamadas.filter((l) => l.method === 'POST'), []);
  assert.deepEqual(avisos, []);
});

const MOVIMIENTOS = [
  { id: 'm-asiento', fecha: '2027-01-12', importe: -121, concepto: 'RECIBO', estado: 'conciliado', referencia: 'asiento:a1' },
  { id: 'm-cuenta', fecha: '2027-01-13', importe: -3, concepto: 'COMISION', estado: 'conciliado', referencia: 'subcuenta:62600000' },
  { id: 'm-cobro', fecha: '2027-01-14', importe: 242, concepto: 'TRANSFERENCIA', estado: 'conciliado', referencia: 'cobro:p1' },
  { id: 'm-pendiente', fecha: '2027-01-15', importe: 50, concepto: 'INGRESO', estado: 'pendiente' },
];

const TABLA = '@/app/dashboard/tesoreria/components/TablaMovimientos';

async function tablaDeProduccion() {
  const mundo = crearMundo({
    '@/lib/referenciaConciliacion': 'real',
    '@/lib/compras': { fechaCorta: (f) => f },
    '@/lib/moneda': { formatoImporte: (n) => String(n) },
  });
  return (await mundo.importar(TABLA)).TablaMovimientos;
}

/** { idMovimiento: texto del botón o «—» } y los botones, por fila. */
function acciones(arbol) {
  const filas = buscar(arbol, (x) => x.type === 'tr' && x.key != null);
  return Object.fromEntries(filas.map((f) => [f.key, { boton: buscar(f, (x) => x.type === 'button')[0], celda: texto(f.props.children.at(-1)).trim() }]));
}

test('conciliación · la tabla ofrece Deshacer solo en lo que se deshace desde Tesorería, y avisa con el id del movimiento', async () => {
  const TablaMovimientos = await tablaDeProduccion();
  const pulsados = [];
  const filas = acciones(TablaMovimientos({ movimientos: MOVIMIENTOS, onConciliar: (id) => pulsados.push(['conciliar', id]), onDeshacer: (id) => pulsados.push(['deshacer', id]) }));

  assert.deepEqual(
    Object.fromEntries(Object.entries(filas).map(([id, f]) => [id, f.celda])),
    { 'm-asiento': 'Deshacer', 'm-cuenta': 'Deshacer', 'm-cobro': '—', 'm-pendiente': 'Conciliar' },
  );
  assert.equal(filas['m-cobro'].boton, undefined, 'un cobro se anula en su factura, no aquí');
  filas['m-asiento'].boton.props.onClick();
  filas['m-cuenta'].boton.props.onClick();
  filas['m-pendiente'].boton.props.onClick();
  assert.deepEqual(pulsados, [['deshacer', 'm-asiento'], ['deshacer', 'm-cuenta'], ['conciliar', 'm-pendiente']]);
});

test('conciliación · sin onDeshacer (solo lectura) la tabla no pinta el botón, pero sí con qué se concilió', async () => {
  const TablaMovimientos = await tablaDeProduccion();
  const arbol = TablaMovimientos({ movimientos: MOVIMIENTOS });
  assert.deepEqual(buscar(arbol, (x) => x.type === 'button'), []);
  const notas = buscar(arbol, (x) => x.type === 'p').map(texto);
  assert.deepEqual(notas, ['Con un asiento', 'Cuenta 62600000', 'Con una factura']);
});

/** La página de conciliación de producción, con la tabla y lib/conciliacion reales. */
async function montarPaginaConciliacion({ puede = true } = {}) {
  const api = apiFalsa((ruta) => {
    if (ruta.endsWith('/treasury/bank-accounts')) return [{ id: 'c1', iban: 'ES00 0000', estado: 'activa' }];
    if (ruta.includes('/movements?') || ruta.endsWith('/movements')) return MOVIMIENTOS;
    return { ok: true };
  });
  const mundo = crearMundo({
    '@/lib/conciliacion': 'real',
    '@/lib/referenciaConciliacion': 'real',
    [TABLA]: 'real',
    '@/lib/api': api.modulo,
    '@/lib/auth': { getUser: () => ({ id: 'u1' }), tieneAlgunPermiso: () => puede },
    '@/lib/compras': { fechaCorta: (f) => f },
    '@/lib/moneda': { formatoImporte: (n) => String(n) },
    'next/navigation': { useSearchParams: () => ({ get: (k) => (k === 'cuenta' ? 'c1' : null) }) },
    '@/components/dashboard/SinAcceso': { mensajeSinAcceso: () => null },
  });
  const pagina = (await mundo.importar('@/app/dashboard/tesoreria/conciliacion/page')).default;
  const [interior] = deTipo(pagina(), 'ConciliacionPageInner');
  assert.ok(interior, 'la página monta ConciliacionPageInner dentro del Suspense');
  const inst = montar(interior.type);
  await asentar(inst);
  return { inst, api };
}

test('conciliación · Deshacer en la página: confirma, llama a unreconcile de ese movimiento y vuelve a leer la lista', async () => {
  const { inst, api } = await montarPaginaConciliacion();
  const [tabla] = deTipo(inst.pintar(), 'TablaMovimientos');
  assert.equal(tabla.props.movimientos.length, MOVIMIENTOS.length);

  // Se pulsa el botón Deshacer de verdad, el de la fila del asiento en la tabla de producción.
  const fila = acciones(tabla.type(tabla.props))['m-asiento'];
  assert.equal(texto(fila.boton), 'Deshacer');
  fila.boton.props.onClick();

  // Antes de confirmar no se ha tocado nada.
  let [confirmar] = deTipo(inst.pintar(), 'ConfirmationModal');
  assert.equal(confirmar.props.isOpen, true);
  assert.equal(confirmar.props.confirmLabel, 'Deshacer');
  assert.deepEqual(api.llamadas.filter((l) => l.method === 'POST'), []);

  const lecturasAntes = api.llamadas.filter((l) => l.ruta.includes('/bank-accounts/c1/movements')).length;
  await confirmar.props.onConfirm();
  await espera();

  assert.deepEqual(
    api.llamadas.filter((l) => l.method === 'POST').map((l) => [l.ruta, l.body]),
    [['/companies/E1/treasury/movements/m-asiento/unreconcile', '{}']],
  );
  assert.equal(api.llamadas.filter((l) => l.ruta.includes('/bank-accounts/c1/movements')).length, lecturasAntes + 1, 'la lista se vuelve a leer');
  const arbol = inst.pintar();
  [confirmar] = deTipo(arbol, 'ConfirmationModal');
  assert.equal(confirmar.props.isOpen, false);
  assert.deepEqual(buscar(arbol, (x) => x.props.role === 'status').map(texto), ['Conciliación deshecha: el movimiento vuelve a estar pendiente.']);
});

test('conciliación · Conciliar en la página abre el modal con ese movimiento', async () => {
  const { inst } = await montarPaginaConciliacion();
  const [tabla] = deTipo(inst.pintar(), 'TablaMovimientos');
  assert.deepEqual(deTipo(inst.arbol, 'ConciliarModal'), []);
  acciones(tabla.type(tabla.props))['m-pendiente'].boton.props.onClick();
  const [modal] = deTipo(inst.pintar(), 'ConciliarModal');
  assert.equal(modal.props.movimiento.id, 'm-pendiente');
});

test('conciliación · con solo lectura la página no da a la tabla ni Conciliar ni Deshacer', async () => {
  const { inst } = await montarPaginaConciliacion({ puede: false });
  const [tabla] = deTipo(inst.pintar(), 'TablaMovimientos');
  assert.equal(tabla.props.onDeshacer, undefined);
  assert.equal(tabla.props.onConciliar, undefined);
  assert.deepEqual(buscar(tabla.type(tabla.props), (x) => x.type === 'button'), []);
});

// ===========================================================================
// 3. Contador de movimientos de cada cuenta (PR 20, 88dad5b)
// ===========================================================================

test('contador · la página de cuentas pasa a la tarjeta los recuentos del servidor, no los de una muestra', async () => {
  // El servidor cuenta todos (88 y 412) y solo manda una muestra de movimientos:
  // contarlos en el navegador daría 1 y 1.
  const cuentas = [
    {
      id: 'c1',
      iban: 'ES00 0000',
      saldoInicial: 0,
      estado: 'activa',
      subcuentaCodigo: '57200001',
      pendientes: 88,
      conciliados: 412,
      movimientos: [{ conciliado: false, estado: 'pendiente' }, { conciliado: true, estado: 'conciliado' }],
    },
    { id: 'c2', iban: 'ES00 0001', saldoInicial: 0, estado: 'activa', subcuentaCodigo: '57200002' },
  ];
  const api = apiFalsa((ruta) => (ruta.endsWith('/treasury/bank-accounts') ? cuentas : null));
  const mundo = crearMundo({
    '@/lib/api': { ...api.modulo, campoDelError: () => null },
    '@/lib/auth': { EVENTO_SESION: 'sesion', getUser: () => ({ id: 'u1' }), tieneAlgunPermiso: () => true },
    '@/lib/monedaAviso': { MONEDAS_AVISO: [], monedaParaEnviar: () => undefined },
  });
  const Pagina = (await mundo.importar('@/app/dashboard/tesoreria/cuentas/page')).default;
  const antes = globalThis.window;
  globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} };
  try {
    const arbol = await asentar(montar(Pagina));
    const tarjetas = deTipo(arbol, 'CuentaBancariaCard');
    assert.deepEqual(
      tarjetas.map((t) => [t.props.id, t.props.pendientes, t.props.conciliados]),
      [
        ['c1', 88, 412],
        // Un servidor antiguo que no los mande: cero, no «undefined».
        ['c2', 0, 0],
      ],
    );
  } finally {
    globalThis.window = antes;
  }
});

test('contador · la tarjeta pinta los recuentos que recibe', async () => {
  const mundo = crearMundo({ '@/lib/moneda': { formatoImporte: (n) => String(n) } });
  const { CuentaBancariaCard } = await mundo.importar('@/app/dashboard/tesoreria/components/CuentaBancariaCard');
  const arbol = CuentaBancariaCard({ id: 'c1', iban: 'ES00 0000', saldoInicial: 0, estado: 'activa', pendientes: 88, conciliados: 412 });
  const casillas = buscar(arbol, (x) => x.type === 'div' && Array.isArray(x.props.children) && x.props.children.length === 2 && x.props.children.every((h) => h?.type === 'p'));
  const porTitulo = Object.fromEntries(casillas.map((c) => c.props.children.map(texto)));
  assert.equal(porTitulo.Pendientes, '88');
  assert.equal(porTitulo.Conciliados, '412');
});

// ===========================================================================
// 4. Márgenes de las cuatro secciones (PR 20 Tesorería; PR 21 las otras tres)
// ===========================================================================

test('márgenes · Tesorería, Plan contable, Productos y Archivo envuelven sus páginas en el margen común', async () => {
  const mundo = crearMundo({ '@/components/MargenPagina': 'real' });
  for (const seccion of ['tesoreria', 'plan-contable', 'productos', 'archivo']) {
    const layout = `app/dashboard/${seccion}/layout.tsx`;
    assert.ok(existsSync(path.join(web, layout)), `falta ${layout}: la sección se queda pegada al borde`);
    const Layout = (await mundo.importar(`@/app/dashboard/${seccion}/layout`)).default;
    const hijo = { $$b7c1: true, type: 'main', props: { children: `página de ${seccion}` } };

    // El layout no pinta nada suyo: solo MargenPagina con la página dentro.
    const fuera = Layout({ children: hijo });
    assert.equal(typeof fuera.type, 'function', seccion);
    assert.equal(fuera.type.name, 'MargenPagina', seccion);
    assert.equal(fuera.props.children, hijo, seccion);

    // Y MargenPagina (el de producción) es quien pone el margen lateral y el ancho máximo.
    const caja = fuera.type(fuera.props);
    assert.equal(caja.type, 'div', seccion);
    const clases = caja.props.className.split(/\s+/);
    for (const c of ['mx-auto', 'w-full', 'max-w-7xl', 'px-4', 'md:px-8', 'py-6']) assert.ok(clases.includes(c), `${seccion}: falta ${c} en «${caja.props.className}»`);
    assert.equal(caja.props.children, hijo, seccion);
  }
});
