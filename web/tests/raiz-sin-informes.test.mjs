// SOB-15 / CAL-21: el repo del frontend es publico. En la raiz y en web/ no
// deben volver informes ni documentos de fases (FASE_*.md, RESUMEN_*.md,
// *_REPORT.md, *.html sueltos...). Solo se versionan el README y las configs.
// Si hace falta documentacion nueva, va en el README o en el repo del backend.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../../', import.meta.url));

function versionados() {
  return execFileSync('git', ['ls-files'], { cwd: raiz, encoding: 'utf8' })
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

const PERMITIDOS_RAIZ = new Set(['.env.example', '.gitignore', 'README.md']);
const CARPETAS_RAIZ = new Set(['.github', 'web']);

const PERMITIDOS_WEB = new Set([
  '.eslintignore',
  '.eslintrc.json',
  'next-env.d.ts',
  'next.config.mjs',
  'package-lock.json',
  'package.json',
  'playwright.config.ts',
  'postcss.config.js',
  'tailwind.config.js',
  'tsconfig.json',
  'vercel.json',
]);

const DOCUMENTO = /\.(md|mdx|txt|html?|pdf|docx?)$/i;

test('la raiz del repo solo versiona README, configs, .github y web/', () => {
  const ficheros = versionados();
  const sueltos = ficheros.filter((f) => !f.includes('/') && !PERMITIDOS_RAIZ.has(f));
  const carpetas = [...new Set(ficheros.filter((f) => f.includes('/')).map((f) => f.split('/')[0]))].filter(
    (c) => !CARPETAS_RAIZ.has(c),
  );
  assert.deepEqual({ sueltos, carpetas }, { sueltos: [], carpetas: [] });
});

test('web/ solo versiona configs en su primer nivel', () => {
  const sueltos = versionados()
    .filter((f) => /^web\/[^/]+$/.test(f))
    .map((f) => f.slice('web/'.length))
    .filter((f) => !PERMITIDOS_WEB.has(f));
  assert.deepEqual(sueltos, []);
});

test('no hay informes ni documentos de fases versionados fuera del README', () => {
  const documentos = versionados().filter((f) => DOCUMENTO.test(f) && f !== 'README.md');
  assert.deepEqual(documentos, []);
});
