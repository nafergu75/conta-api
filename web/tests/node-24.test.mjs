// Bloque 5: el proyecto va en Node 24 (decision del propietario).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const leer = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));

test('web/package.json fija engines.node 24.x', () => {
  assert.equal(leer('package.json').engines?.node, '24.x');
});

test('la CI usa Node 24 en todos los setup-node', () => {
  const dir = new URL('../../.github/workflows/', import.meta.url);
  const versiones = readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/node-version:\s*['"]?([\w.]+)/g)].map((m) => m[1]));
  assert.ok(versiones.length > 0);
  assert.deepEqual([...new Set(versiones)], ['24']);
});
