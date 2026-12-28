// ARI-05: el administrador puede marcar como lista una versión de las cuentas
// anuales en borrador solo por la memoria incompleta, tras confirmar que la
// app no comprueba la memoria. El resto no ve el botón.
// D36: con la memoria incompleta hay que escribir además el motivo (de 10 a 500 caracteres).
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as cuentas from '../lib/cuentasAnuales.ts';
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
  assert.match(pagina, /cuerpoForzarLista\(/);
  assert.match(pagina, /tieneAlgunPermiso\(getUser\(\), \['admin:empresa'\]\)/);
});

const MOTIVO = 'Sociedad sin participaciones propias: ese dato no aplica.';

test('D36: con la memoria incompleta el motivo va de 10 a 500 caracteres, sin contar espacios de los lados', () => {
  const c = borrador({ bloqueos: [MEMORIA], bloqueosNoForzables: [] });
  for (const malo of ['', '            ', '  No aplica  ', 'x'.repeat(9), 'x'.repeat(501)]) {
    assert.match(cuentas.faltaMotivoForzar(c, malo), /entre 10 y 500 caracteres/, JSON.stringify(malo.slice(0, 20)));
  }
  for (const bueno of [MOTIVO, 'x'.repeat(10), ` ${'x'.repeat(500)} `]) assert.equal(cuentas.faltaMotivoForzar(c, bueno), '');
});

test('D36: con la memoria completa no se pide el motivo', () => {
  assert.equal(cuentas.memoriaIncompleta(borrador({ bloqueos: [MEMORIA] })), true);
  for (const dataJson of [{ bloqueos: [] }, {}, null]) {
    assert.equal(cuentas.memoriaIncompleta(borrador(dataJson)), false);
    assert.equal(cuentas.faltaMotivoForzar(borrador(dataJson), ''), '');
  }
});

test('D36: el envío lleva la confirmación y el motivo recortado; sin motivo no manda el campo', () => {
  assert.deepEqual(cuentas.cuerpoForzarLista(`  ${MOTIVO} \n`), { confirmo: true, motivo: MOTIVO });
  assert.deepEqual(cuentas.cuerpoForzarLista('   '), { confirmo: true });
});

test('D36: el diálogo avisa de que el motivo queda anotado, y tiene el cuadro de texto', () => {
  assert.match(TEXTO_CONFIRMAR_FORZAR, /quién lo ha hecho, cuándo y por qué/);
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const pagina = readFileSync(path.join(raiz, 'app/dashboard/registro-mercantil/page.tsx'), 'utf8');
  assert.match(pagina, /<label htmlFor="d-motivo"/);
  assert.match(pagina, /<textarea\s+id="d-motivo"/);
  assert.match(pagina, /faltaMotivoForzar\(dialogo\.cuentas, motivo\)/);
  assert.match(pagina, /JSON\.stringify\(cuerpoForzarLista\(motivo\)\)/);
});
