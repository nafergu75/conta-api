// ARI-05: el administrador puede marcar como lista una versión de las cuentas
// anuales en borrador solo por la memoria incompleta, tras confirmar que la
// app no comprueba la memoria. El resto no ve el botón.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TEXTO_CONFIRMAR_FORZAR, bloqueosNoForzables, puedeForzarLista } from '../lib/cuentasAnuales.ts';

const MEMORIA = 'La memoria tiene 1 dato(s) pendiente(s): plantilla media.';
const ABIERTO = 'El ejercicio 2026 está abierto: cierra el ejercicio y genera una versión nueva para presentarla.';
const borrador = (dataJson) => ({ status: 'DRAFT', isLatestVersion: true, dataJson });

test('el administrador puede marcarla si solo falta la memoria', () => {
  assert.equal(puedeForzarLista(borrador({ bloqueos: [MEMORIA], bloqueosNoForzables: [] }), true), true);
});

test('quien no es administrador no ve el botón', () => {
  assert.equal(puedeForzarLista(borrador({ bloqueos: [MEMORIA], bloqueosNoForzables: [] }), false), false);
});

test('con el ejercicio abierto (u otro bloqueo que no es la memoria) no se ofrece', () => {
  assert.equal(puedeForzarLista(borrador({ bloqueos: [ABIERTO, MEMORIA], bloqueosNoForzables: [ABIERTO] }), true), false);
  // Versiones antiguas sin bloqueosNoForzables: todo lo que no sea la memoria cuenta.
  assert.deepEqual(bloqueosNoForzables(borrador({ bloqueos: [ABIERTO, MEMORIA] })), [ABIERTO]);
  assert.equal(puedeForzarLista(borrador({ bloqueos: [ABIERTO, MEMORIA] }), true), false);
});

test('ni en versiones anteriores ni en las que ya están listas', () => {
  assert.equal(puedeForzarLista({ ...borrador({ bloqueos: [MEMORIA] }), isLatestVersion: false }, true), false);
  assert.equal(puedeForzarLista({ ...borrador({ bloqueos: [MEMORIA] }), status: 'READY' }, true), false);
  assert.equal(puedeForzarLista(borrador({ bloqueos: [] }), true), false);
});

test('el diálogo dice que la app no comprueba la memoria y que lo asume el usuario', () => {
  assert.match(TEXTO_CONFIRMAR_FORZAR, /no comprueba que la memoria esté completa/);
  assert.match(TEXTO_CONFIRMAR_FORZAR, /asumes/);
});

test('la pantalla usa el diálogo, la confirmación explícita y la ruta del servidor', () => {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const pagina = readFileSync(path.join(raiz, 'app/dashboard/registro-mercantil/page.tsx'), 'utf8');
  assert.match(pagina, /puedeForzarLista\(c, esAdmin\)/);
  assert.match(pagina, /TEXTO_CONFIRMAR_FORZAR/);
  assert.match(pagina, /\/forzar-lista`/);
  assert.match(pagina, /confirmo: true/);
  assert.match(pagina, /tieneAlgunPermiso\(getUser\(\), \['admin:empresa'\]\)/);
});
