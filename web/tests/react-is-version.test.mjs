// CFG-16: recharts usa react-is para reconocer los hijos de sus graficos.
// react-is 19 marca los elementos con otro simbolo que React 18, asi que con
// React 18 y react-is 19 no los reconoce. Las dos han de ir en la misma version
// mayor, en package.json y en lo instalado (package-lock.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'));
const mayor = (v) => String(v).replace(/^[^\d]*/, '').split('.')[0];

test('react-is va en la misma version mayor que react (package.json)', () => {
  const { dependencies } = leer('package.json');
  assert.equal(mayor(dependencies['react-is']), mayor(dependencies.react));
});

test('react-is va en la misma version mayor que react (package-lock.json)', () => {
  const { packages } = leer('package-lock.json');
  assert.equal(mayor(packages['node_modules/react-is'].version), mayor(packages['node_modules/react'].version));
});
