// AUT-08: el login de produccion no debe traer precargado demo@empresa.com.
// El correo de la demo solo se precarga con DEMO_MODE (desarrollo o
// NEXT_PUBLIC_DEMO_MODE=true), igual que el texto con las credenciales.
// Se ejecuta con `npm test` (node:test). Mira el codigo fuente: la pagina no se
// puede importar desde node:test sin compilar TSX.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pagina = readFileSync(path.join(raiz, 'app/login/page.tsx'), 'utf-8');

test('el campo email no arranca con demo@empresa.com sin condicion', () => {
  assert.doesNotMatch(pagina, /useState\(\s*['"]demo@empresa\.com['"]\s*\)/);
});

test('el correo de la demo solo se precarga con DEMO_MODE; si no, el campo va vacio', () => {
  assert.match(pagina, /useState\(\s*DEMO_MODE\s*\?\s*['"]demo@empresa\.com['"]\s*:\s*['"]{2}\s*\)/);
});
