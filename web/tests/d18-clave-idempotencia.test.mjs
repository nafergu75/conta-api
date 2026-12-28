// D18: idempotencia de cobros y pagos. Un doble clic o un reintento tras un corte de red
// apuntaba dos veces el mismo cobro parcial. La pantalla manda una clave por cada apertura
// del diálogo de cobro o pago: se conserva en los reintentos del mismo diálogo y nace otra
// al abrirlo de nuevo (el diálogo se desmonta al cerrarlo y al guardar bien). Con esa clave
// el servidor devuelve el cobro ya creado en vez de crear otro.
// Aquí se prueba la ayuda pura (lib/claveIdempotencia.ts) y, leyendo el código, que los dos
// diálogos la crean una vez y la mandan. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nuevaClaveIdempotencia } from '../lib/claveIdempotencia.ts';

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
/** El formato que admite el servidor (cobroPagoSchema y liquidarPartida). */
const FORMATO = /^[A-Za-z0-9_-]{8,64}$/;
/** El trozo de `texto` que va desde `desde` hasta `hasta` (sin incluirlo). */
function trozo(texto, desde, hasta) {
  const i = texto.indexOf(desde);
  assert.notEqual(i, -1, `no se encuentra «${desde}»`);
  const j = texto.indexOf(hasta, i + desde.length);
  assert.notEqual(j, -1, `no se encuentra «${hasta}» después de «${desde}»`);
  return texto.slice(i, j);
}

test('la clave tiene el formato que admite el servidor y no se repite', () => {
  const claves = Array.from({ length: 200 }, () => nuevaClaveIdempotencia());
  for (const c of claves) assert.match(c, FORMATO);
  assert.equal(new Set(claves).size, claves.length);
});

test('sin crypto.randomUUID (página servida por http) la clave sale igual de bien', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID') ?? Object.getOwnPropertyDescriptor(Object.getPrototypeOf(globalThis.crypto), 'randomUUID');
  Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true, writable: true });
  try {
    const a = nuevaClaveIdempotencia();
    const b = nuevaClaveIdempotencia();
    assert.match(a, FORMATO);
    assert.ok(a.length >= 32, 'al menos 16 bytes al azar');
    assert.notEqual(a, b);
  } finally {
    if (original) Object.defineProperty(globalThis.crypto, 'randomUUID', original);
    else delete globalThis.crypto.randomUUID;
  }
});

test('el diálogo de cobro de una factura crea una clave por apertura y la manda en el cobro', () => {
  const fuente = leer('../components/CobrosFactura.tsx');
  assert.match(fuente, /import \{ nuevaClaveIdempotencia \} from '@\/lib\/claveIdempotencia';/);
  const modal = fuente.slice(fuente.indexOf('function ModalCobro('));
  // Una vez por diálogo (estado inicial), antes de guardar(): los reintentos usan la misma.
  const antesDeGuardar = trozo(modal, 'function ModalCobro(', 'const guardar = async');
  assert.match(antesDeGuardar, /const \[claveIdempotencia\] = useState\(nuevaClaveIdempotencia\);/);
  const guardar = trozo(modal, 'const guardar = async', 'onHecho(r.resumen)');
  assert.doesNotMatch(guardar, /nuevaClaveIdempotencia\(/, 'la clave no se crea al guardar: cada reintento sería un cobro nuevo');
  assert.match(guardar, /method: 'POST',\s*body: JSON\.stringify\(\{[\s\S]*?\bclaveIdempotencia,\s*\}\),/);
  // El diálogo se desmonta al cerrarlo y al guardar bien: al abrirlo otra vez nace otra clave.
  assert.match(fuente, /\{abierto && resumen && \(\s*<ModalCobro/);
});

test('el diálogo de cobro o pago de una factura de 2026 hace lo mismo', () => {
  const fuente = leer('../app/dashboard/contabilidad/arranque/Pendientes.tsx');
  assert.match(fuente, /import \{ nuevaClaveIdempotencia \} from '@\/lib\/claveIdempotencia';/);
  const dialogo = fuente.slice(fuente.indexOf('function Liquidar('));
  const antesDeGuardar = trozo(dialogo, 'function Liquidar(', 'const guardar = async');
  assert.match(antesDeGuardar, /const \[claveIdempotencia\] = useState\(nuevaClaveIdempotencia\);/);
  const guardar = trozo(dialogo, 'const guardar = async', 'onHecho(');
  assert.doesNotMatch(guardar, /nuevaClaveIdempotencia\(/);
  assert.match(guardar, /partidasApi\.liquidar\(partida\.id, \{[\s\S]*?\bclaveIdempotencia,\s*\}\);/);
  assert.match(fuente, /\{liquidando && <Liquidar /);
  // Y la llamada admite el campo.
  assert.match(trozo(leer('../lib/arranque.ts'), 'liquidar: (id: string, cuerpo: {', '}) =>'), /claveIdempotencia\?: string/);
});
