// CAL-17: las pantallas no llaman a fetch( directamente; van por lib/api.ts
// (apiFetch, apiFetchRaw, apiFetchBlob, apiDownload), que pone la base, el token
// y trata el 401 y los errores del servidor igual en todas partes.
// Se ejecuta con `npm test` (node:test). Mira el código fuente.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Lista blanca: ficheros que pueden llamar a fetch( y por qué.
 */
const PERMITIDOS = new Map([
  // El propio cliente común.
  ['lib/api.ts', 'es el cliente común'],
  // cerrarSesion(): aviso al servidor con keepalive que no se espera ni debe
  // redirigir ni lanzar; además lib/api.ts importa lib/auth.ts (importarlo al
  // revés sería circular).
  ['lib/auth.ts', 'logout con keepalive, sin esperar respuesta; api.ts depende de auth.ts'],
  // El login aún no tiene token, y su 401 significa «credenciales incorrectas»,
  // no «sesión caducada»: apiFetch cerraría la sesión y diría «Tu sesión ha caducado».
  ['app/login/page.tsx', 'sin token; su 401 es contraseña incorrecta, no sesión caducada'],
]);

const CARPETAS = ['app', 'components', 'lib', 'hooks', 'contexts'];

function ficheros(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) return ficheros(ruta);
    return /\.(ts|tsx|js|jsx|mjs)$/.test(nombre) ? [ruta] : [];
  });
}

function llamadasDirectas(texto) {
  return texto
    .split('\n')
    .map((linea, i) => ({ linea, n: i + 1 }))
    .filter(({ linea }) => {
      const t = linea.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return false;
      // fetch( suelto o window.fetch( / globalThis.fetch(; no apiFetch( ni refetch(.
      return /(^|[^\w$])fetch\s*\(/.test(linea);
    });
}

test('ningún fetch( directo fuera de lib/api.ts (salvo la lista blanca)', () => {
  const malos = [];
  for (const carpeta of CARPETAS) {
    for (const fichero of ficheros(path.join(raiz, carpeta))) {
      const rel = path.relative(raiz, fichero).split(path.sep).join('/');
      if (PERMITIDOS.has(rel)) continue;
      for (const { n, linea } of llamadasDirectas(readFileSync(fichero, 'utf-8'))) {
        malos.push(`${rel}:${n}: ${linea.trim()}`);
      }
    }
  }
  assert.deepEqual(malos, [], `Usa apiFetch / apiFetchRaw / apiFetchBlob de lib/api.ts:\n${malos.join('\n')}`);
});

test('la lista blanca no tiene ficheros que ya no existen', () => {
  for (const rel of PERMITIDOS.keys()) assert.ok(existsSync(path.join(raiz, rel)), rel);
});
