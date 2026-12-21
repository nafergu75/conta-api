// SOB-07: el e2e no lleva en el codigo las credenciales de la cuenta demo.
// global-setup las lee de E2E_EMAIL y E2E_PASSWORD y falla con un mensaje
// claro si faltan. Mira el codigo fuente (node:test no ejecuta Playwright).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const setup = readFileSync(path.join(raiz, 'e2e/global-setup.ts'), 'utf-8');

test('global-setup no lleva el correo ni la contraseña de la demo', () => {
  assert.doesNotMatch(setup, /demo1234/);
  assert.doesNotMatch(setup, /demo@empresa\.com/);
});

test('global-setup lee las credenciales de E2E_EMAIL y E2E_PASSWORD', () => {
  assert.match(setup, /process\.env\.E2E_EMAIL/);
  assert.match(setup, /process\.env\.E2E_PASSWORD/);
});
