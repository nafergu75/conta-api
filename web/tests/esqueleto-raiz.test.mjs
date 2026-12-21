// Bloque 5 (borrados): la raiz del repo no tiene el esqueleto Express antiguo.
// La app es web/ (Root Directory de Vercel = web) y la CI solo trabaja en web/.
// Si vuelve api/, src/, package.json... en la raiz, alguien podria desplegarlo
// o instalarlo por error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const raiz = new URL('../../', import.meta.url);

test('no hay esqueleto Express en la raiz del repo', () => {
  const restos = ['api', 'src', 'package.json', 'package-lock.json', 'tsconfig.json', 'vercel.json'].filter((f) =>
    existsSync(new URL(f, raiz)),
  );
  assert.deepEqual(restos, []);
});

test('web/ sigue teniendo su propio package.json y vercel.json', () => {
  assert.ok(existsSync(new URL('web/package.json', raiz)));
  assert.ok(existsSync(new URL('web/vercel.json', raiz)));
});

test('la CI del frontend trabaja en web/ y no usa la raiz', () => {
  const yml = readFileSync(new URL('.github/workflows/ci.yml', raiz), 'utf8');
  assert.match(yml, /working-directory:\s*web\b/);
  assert.match(yml, /cache-dependency-path:\s*web\/package-lock\.json/);
});
