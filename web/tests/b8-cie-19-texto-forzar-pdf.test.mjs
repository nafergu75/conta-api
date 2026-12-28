// B8-CIE-19 (solo el texto): el dialogo de «Marcar como lista» avisa de que el
// PDF seguira mostrando como pendientes los datos que falten. El PDF de una
// version forzada pierde la portada de borrador pero conserva «[PENDIENTE]».
// Se ejecuta con `node --test tests/b8-cie-19-texto-forzar-pdf.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEXTO_CONFIRMAR_FORZAR } from '../lib/cuentasAnuales.ts';

test('B8-CIE-19: el texto de confirmacion avisa de que el PDF sigue mostrando los pendientes', () => {
  assert.match(TEXTO_CONFIRMAR_FORZAR, /El PDF seguirá mostrando como pendientes los datos que falten\./);
});

test('B8-CIE-19: se conserva lo que ya decia', () => {
  assert.match(TEXTO_CONFIRMAR_FORZAR, /no comprueba que la memoria esté completa/);
  assert.match(TEXTO_CONFIRMAR_FORZAR, /asumes que es correcta/);
  assert.match(TEXTO_CONFIRMAR_FORZAR, /Quedará anotado quién lo ha hecho, cuándo y por qué\.$/);
});
