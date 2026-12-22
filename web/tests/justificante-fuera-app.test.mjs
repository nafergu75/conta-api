// ARI-11: justificante opcional de «presentado fuera de la app». El aviso
// previo a subirlo (el servidor vuelve a comprobarlo por el contenido).
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_JUSTIFICANTE, nombreDescargaJustificante, problemaJustificante } from '../lib/justificanteFueraApp.ts';

test('un PDF de hasta 4 MB vale', () => {
  assert.equal(problemaJustificante({ name: 'justificante.pdf', size: 1000, type: 'application/pdf' }), null);
  assert.equal(problemaJustificante({ name: 'JUSTIFICANTE.PDF', size: MAX_JUSTIFICANTE, type: '' }), null);
});

test('otro tipo, más de 4 MB o vacío: se explica por qué no', () => {
  assert.equal(problemaJustificante({ name: 'foto.jpg', size: 1000, type: 'image/jpeg' }), 'El justificante tiene que ser un PDF.');
  assert.equal(problemaJustificante({ name: 'grande.pdf', size: MAX_JUSTIFICANTE + 1, type: 'application/pdf' }), 'El justificante ocupa más de 4 MB.');
  assert.equal(problemaJustificante({ name: 'vacio.pdf', size: 0, type: 'application/pdf' }), 'El fichero está vacío.');
});

test('nombre de la descarga', () => {
  assert.equal(nombreDescargaJustificante({ codigo: '303', ejercicio: 2026, periodo: '1T' }), 'justificante-303-2026-1T.pdf');
});
