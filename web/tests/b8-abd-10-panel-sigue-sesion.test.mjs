// B8-ABD-10: el panel vuelve a calcular el acceso cuando /auth/me actualiza la
// sesion (EVENTO_SESION). Antes lo calculaba una sola vez al montar, con lo
// guardado en el navegador: tras ampliarle permisos a alguien, su primera
// carga seguia diciendo «Tu acceso no incluye el resumen general».
// Se ejecuta con `node --test tests/b8-abd-10-panel-sigue-sesion.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const panel = readFileSync(web + 'app/dashboard/page.tsx', 'utf8').replaceAll('\r\n', '\n');

/** El efecto que calcula `acceso`, entero. */
function efectoAcceso() {
  const iSet = panel.indexOf('setAcceso({');
  assert.ok(iSet >= 0, 'no encuentro setAcceso({');
  const i = panel.lastIndexOf('useEffect(() => {', iSet);
  const j = panel.indexOf('}, []);', iSet);
  assert.ok(i >= 0 && j >= 0, 'no encuentro el efecto de setAcceso');
  return panel.slice(i, j);
}

test('B8-ABD-10: el panel importa EVENTO_SESION', () => {
  assert.match(panel, /import \{[^}]*\bEVENTO_SESION\b[^}]*\} from '@\/lib\/auth';/);
});

test('B8-ABD-10: el efecto de acceso calcula en una funcion, la llama y la deja escuchando la sesion', () => {
  const e = efectoAcceso();
  assert.match(e, /const leer = \(\) => \{\s*const user = getUser\(\);/);
  assert.match(e, /\n    leer\(\);\n/);
  assert.match(e, /window\.addEventListener\(EVENTO_SESION, leer\);/);
  assert.match(e, /return \(\) => window\.removeEventListener\(EVENTO_SESION, leer\);/);
  // El calculo va dentro de la funcion, no suelto en el efecto.
  assert.ok(e.indexOf('const leer = () => {') < e.indexOf('setAcceso({'));
  assert.ok(e.indexOf('setAcceso({') < e.indexOf('window.addEventListener(EVENTO_SESION, leer);'));
});
