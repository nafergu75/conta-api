// SOB-10 / CFG-16 / CFG-18: la web es Next 14. No pueden volver las piezas de
// la etapa anterior (react-router-dom, Chakra con emotion/framer-motion, Vite),
// ni scripts de package.json que llamen a un programa no declarado o a un
// fichero que no existe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const web = new URL('../', import.meta.url);
const leer = (f) => JSON.parse(readFileSync(new URL(f, web), 'utf8'));
const pkg = leer('package.json');
const lock = leer('package-lock.json');

const RETIRADAS = [/^react-router(-dom)?$/, /^@chakra-ui\//, /^@emotion\//, /^framer-motion$/, /^vite$/, /^@vitejs\//, /^vitest$/];
const retirada = (nombre) => RETIRADAS.some((re) => re.test(nombre));

test('package.json no declara react-router, Chakra ni Vite', () => {
  const declaradas = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies, ...pkg.peerDependencies });
  assert.deepEqual(declaradas.filter(retirada), []);
});

test('package-lock.json no instala react-router, Chakra ni Vite', () => {
  const instaladas = Object.keys(lock.packages)
    .filter((k) => k.startsWith('node_modules/'))
    .map((k) => k.slice(k.lastIndexOf('node_modules/') + 'node_modules/'.length));
  assert.deepEqual([...new Set(instaladas.filter(retirada))], []);
});

test('package-lock.json va a la par de package.json', () => {
  const raiz = lock.packages[''];
  assert.deepEqual(raiz.dependencies ?? {}, pkg.dependencies ?? {});
  assert.deepEqual(raiz.devDependencies ?? {}, pkg.devDependencies ?? {});
});

// Programas que puede llamar un script: los de node/npm y los bin de las dependencias directas.
const directas = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
const programas = new Set(['node', 'npm', 'npx']);
for (const d of directas) {
  const bin = lock.packages[`node_modules/${d}`]?.bin;
  for (const b of Object.keys(bin ?? {})) programas.add(b);
}

const trozos = (cmd) => cmd.split(/\s*(?:&&|\|\||;|\|)\s*/).filter(Boolean);
const palabras = (trozo) => (trozo.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((p) => p.replace(/^['"]|['"]$/g, ''));
const FICHERO = /\.(?:m?[jt]s|cjs|json|ya?ml)$/;

test('cada script llama a un programa declarado', () => {
  const malos = [];
  for (const [nombre, cmd] of Object.entries(pkg.scripts ?? {})) {
    for (const trozo of trozos(cmd)) {
      const [prog] = palabras(trozo).filter((p) => !/^\w+=/.test(p));
      if (prog && !programas.has(prog)) malos.push(`${nombre}: ${prog}`);
    }
  }
  assert.deepEqual(malos, []);
});

test('los ficheros que nombran los scripts existen', () => {
  const malos = [];
  for (const [nombre, cmd] of Object.entries(pkg.scripts ?? {})) {
    for (const trozo of trozos(cmd)) {
      for (let p of palabras(trozo)) {
        p = p.replace(/^--?[\w-]+=/, '');
        if (!FICHERO.test(p) || /^https?:/.test(p)) continue;
        // Con comodines basta con que exista la carpeta fija del principio (tests/**/*.test.mjs -> tests/).
        const fija = p.includes('*') ? p.slice(0, p.indexOf('*')) : p;
        if (!existsSync(new URL(fija || '.', web))) malos.push(`${nombre}: ${p}`);
      }
    }
  }
  assert.deepEqual(malos, []);
});
