// Bloque 5: el proyecto va en Node 24 (decision del propietario).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));

test('web/package.json fija engines.node 24.x', () => {
  assert.equal(leer('package.json').engines?.node, '24.x');
});
