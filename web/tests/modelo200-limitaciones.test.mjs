// FIS-17: el borrador del modelo 200 parte del resultado contable sin ajustes
// extracontables, sin deducciones ni bonificaciones y con las bases negativas
// escritas a mano. La pantalla lo dice siempre con un aviso fijo, que no
// depende de los avisos que devuelva el backend.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { LIMITACIONES_MODELO_200 } from '../lib/modelo200.ts';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (rel) => readFileSync(path.join(raiz, rel), 'utf8');
const pagina = leer('app/dashboard/fiscal/modelo-200/page.tsx');
const noCalcula = LIMITACIONES_MODELO_200.noCalcula.join('\n');
const calcula = LIMITACIONES_MODELO_200.calcula.join('\n');

test('dice qué calcula la app', () => {
  assert.match(calcula, /resultado de la cuenta de pérdidas y ganancias/);
  assert.match(calcula, /\[00547\]/);
  assert.match(calcula, /tipo de gravamen/);
  assert.match(calcula, /retenciones y los pagos fraccionados/);
});

test('dice qué no calcula: ajustes extracontables, bases negativas por año, deducciones, reservas', () => {
  assert.match(noCalcula, /ajustes extracontables/i);
  assert.match(noCalcula, /gastos no deducibles/);
  assert.match(noCalcula, /bases imponibles negativas/);
  assert.match(noCalcula, /deducciones/i);
  assert.match(noCalcula, /bonificaciones/);
  assert.match(noCalcula, /reserva de capitalización/i);
  assert.match(LIMITACIONES_MODELO_200.titulo, /no es la declaración completa|revis/i);
});

test('la pantalla del 200 pinta el aviso fijo en las dos vistas (con y sin borrador)', () => {
  assert.match(pagina, /import \{ AvisoLimitaciones200 \} from '\.\.\/components\/AvisoLimitaciones200'/);
  const usos = pagina.match(/<AvisoLimitaciones200 \/>/g) ?? [];
  assert.equal(usos.length, 2, 'el aviso tiene que estar en la vista de carga/error y en la del borrador');
  // Sin condiciones: no va dentro de un `&&` ni de un ternario.
  assert.doesNotMatch(pagina, /&&\s*<AvisoLimitaciones200/);
  assert.doesNotMatch(pagina, /\?\s*<AvisoLimitaciones200/);
});

test('el componente usa los textos de la lib y no se oculta', () => {
  const comp = leer('app/dashboard/fiscal/components/AvisoLimitaciones200.tsx');
  assert.match(comp, /LIMITACIONES_MODELO_200/);
  assert.match(comp, /role="note"/);
  assert.doesNotMatch(comp, /return null/);
});
