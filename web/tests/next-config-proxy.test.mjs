// CFG-13: sin API_PROXY_TARGET, el proxy /api/conta cae en http://localhost:3000.
// En un build de produccion eso deja la app sin API: next.config lo AVISA en el
// log (no tumba el build). Carga next.config.mjs en un proceso aparte con su entorno.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function cargar(entorno) {
  const env = { ...process.env, ...entorno };
  for (const [k, v] of Object.entries(entorno)) if (v === undefined) delete env[k];
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./next.config.mjs')"], {
    cwd: raiz,
    env,
    encoding: 'utf-8',
  });
  return r;
}

test('produccion sin API_PROXY_TARGET: avisa en el log y no falla', () => {
  const r = cargar({ NODE_ENV: 'production', API_PROXY_TARGET: undefined });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /API_PROXY_TARGET/);
});

test('produccion con API_PROXY_TARGET: sin aviso', () => {
  const r = cargar({ NODE_ENV: 'production', API_PROXY_TARGET: 'https://api.ejemplo.es' });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /API_PROXY_TARGET/);
});

test('desarrollo sin API_PROXY_TARGET: sin aviso (usa localhost)', () => {
  const r = cargar({ NODE_ENV: 'development', API_PROXY_TARGET: undefined });
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /API_PROXY_TARGET/);
});
