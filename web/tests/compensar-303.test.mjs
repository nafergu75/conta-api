// FIS-11: texto bajo las cuotas a compensar [110] del 303. El origen 'arranque'
// (datos fiscales traídos de la gestoría) caía en el texto de «No hay un 303
// anterior guardado», aunque viniera con importe. Y el nuevo
// 'calculado-sin-guardar' enseña el aviso con la propuesta, sin aplicarla.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoOrigenCompensar } from '../lib/compensar303.ts';

test("'arranque': sale de los datos de la gestoría, no del texto de «no hay 303»", () => {
  const t = textoOrigenCompensar({ importe: 250, origen: 'arranque', periodo: '4T de 2026' });
  assert.equal(t, 'Sale de los datos fiscales que se trajeron de la gestoría (4T de 2026).');
});

test("'calculado-sin-guardar': el aviso del servidor", () => {
  const aviso = 'El 303 del 3T de 2026 sale a compensar 210,00 € y no consta guardado ni presentado.';
  assert.equal(textoOrigenCompensar({ importe: 0, origen: 'calculado-sin-guardar', periodo: '3T de 2026', propuesta: 210, aviso }), aviso);
});

test('los de siempre no cambian', () => {
  assert.equal(textoOrigenCompensar({ importe: 0, origen: 'presentado' }), 'Es el importe que se presentó.');
  assert.equal(textoOrigenCompensar({ importe: 5, origen: 'periodo-anterior', periodo: '1T de 2027', estado: 'presentado' }), 'Sale del 303 del 1T de 2027 (presentado).');
  assert.equal(textoOrigenCompensar({ importe: 5, origen: 'periodo-anterior', periodo: '1T de 2027' }), 'Sale del 303 del 1T de 2027 (sin presentar).');
  assert.equal(textoOrigenCompensar({ importe: 5, origen: 'manual' }), 'Importe puesto a mano.');
  assert.equal(
    textoOrigenCompensar({ importe: 0, origen: 'sin-dato' }),
    'No hay un 303 anterior guardado: si tienes cuotas pendientes de compensar, escríbelas aquí.',
  );
});
