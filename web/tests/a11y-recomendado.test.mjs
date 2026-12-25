// A11Y-37: "plugin:jsx-a11y/recommended" tal cual, sin opciones relajadas, no da errores.
// Ya está activado en eslint.config.mjs; este test lo comprueba sin depender de ese fichero
// e impide que vuelvan los label sin control o sin texto y los autoFocus. Usa ESLint y eslint-plugin-jsx-a11y, que ya vienen con eslint-config-next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { ESLint } = require('eslint');
const { FlatCompat } = require('@eslint/eslintrc');
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('jsx-a11y/recommended sin opciones da 0 errores en app, components y lib', async () => {
  const eslint = new ESLint({
    cwd: raiz,
    overrideConfigFile: true,
    baseConfig: new FlatCompat({ baseDirectory: raiz }).extends('next/core-web-vitals', 'plugin:jsx-a11y/recommended'),
  });
  const resultados = await eslint.lintFiles(['app/**/*.{ts,tsx}', 'components/**/*.{ts,tsx}', 'lib/**/*.{ts,tsx}']);
  assert.ok(resultados.length > 50, `se esperaban muchos ficheros y se han revisado ${resultados.length}`);
  const fallos = resultados.flatMap((r) =>
    r.messages
      .filter((m) => m.severity === 2 && (m.fatal || m.ruleId?.startsWith('jsx-a11y/')))
      .map((m) => `${path.relative(raiz, r.filePath).split(path.sep).join('/')}:${m.line} ${m.ruleId ?? ''} ${m.message}`),
  );
  assert.deepEqual(fallos, []);
});
