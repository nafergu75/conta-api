// VFIS-N1: una empresa que difiere el IVA de importación (casilla [77] del 303,
// que la app aún no prepara) no puede registrar DUAs. El formulario avisa antes
// de rellenarlo, con el mismo texto que el 422 del servidor, y Datos de la
// empresa lee el interruptor de /legal-config.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEXTO_DUA_DIFERIMIENTO, bloqueoDuaPorDiferimiento, leerDifiereIvaImportacion } from '../lib/duaGasto.ts';

test('el texto del aviso es el del servidor', () => {
  assert.equal(
    TEXTO_DUA_DIFERIMIENTO,
    'Esta empresa difiere el IVA de importación y la app aún no prepara la casilla [77] del 303: registra este DUA con tu asesoría.',
  );
});

test('con el diferimiento activo el DUA queda bloqueado con el aviso', () => {
  assert.equal(bloqueoDuaPorDiferimiento(true), TEXTO_DUA_DIFERIMIENTO);
});

test('sin diferimiento, o mientras carga, no se bloquea nada', () => {
  assert.equal(bloqueoDuaPorDiferimiento(false), null);
  assert.equal(bloqueoDuaPorDiferimiento(null), null);
  assert.equal(bloqueoDuaPorDiferimiento(undefined), null);
});

test('lee el interruptor de /legal-config: solo true lo activa', () => {
  assert.equal(leerDifiereIvaImportacion({ difiereIvaImportacion: true }), true);
  assert.equal(leerDifiereIvaImportacion({ difiereIvaImportacion: false }), false);
  assert.equal(leerDifiereIvaImportacion({}), false);
  assert.equal(leerDifiereIvaImportacion(null), false);
  assert.equal(leerDifiereIvaImportacion({ difiereIvaImportacion: 'true' }), false);
});
