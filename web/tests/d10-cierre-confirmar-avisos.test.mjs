// D10: cuando la vista del cierre trae avisos que hay que confirmar (año sin terminar, Impuesto
// sobre Sociedades sin apuntar, IVA sin liquidar, la 129 con el resultado anterior), la pantalla
// enseña la casilla «Lo sé, cierro igualmente» y no deja pulsar «Sí, cerrar el ejercicio» hasta
// marcarla. El servidor rechaza el cierre (400) si no llega confirmoAvisos: true.
//
// La regla vive en lib/cierreEjercicio.ts (sin dependencias): se transpila aquí y se EJECUTA.
// De la página solo se comprueba que usa esas funciones. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fuente = path.join(raiz, 'lib/cierreEjercicio.ts');
let lib = {};
if (existsSync(fuente)) {
  const dir = mkdtempSync(path.join(tmpdir(), 'd10-'));
  const js = ts.transpileModule(readFileSync(fuente, 'utf-8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  writeFileSync(path.join(dir, 'cierreEjercicio.mjs'), js);
  lib = await import(pathToFileURL(path.join(dir, 'cierreEjercicio.mjs')).href);
}
const { avisosQueConfirmar, puedeConfirmarCierre, cuerpoCierre, faltaConfirmarAvisos, TEXTO_CASILLA_AVISOS } = lib;
const pagina = readFileSync(path.join(raiz, 'app/dashboard/contabilidad/cierre-ejercicio/page.tsx'), 'utf-8');

const IVA = 'IVA sin liquidar: 1T. Apunta la liquidación desde la pantalla del modelo 303.';
const ANIO = 'El ejercicio 2026 todavía no ha terminado: si cierras ahora, lo que falte hasta el 31/12 no se podrá apuntar sin deshacer el cierre.';

test('los avisos que hay que confirmar son los que marca el servidor (y ninguno con un servidor antiguo)', () => {
  assert.deepEqual(avisosQueConfirmar({ avisosAConfirmar: [ANIO, IVA] }), [ANIO, IVA]);
  assert.deepEqual(avisosQueConfirmar({ avisos: ['3 mes(es) siguen abiertos'] }), []);
  assert.deepEqual(avisosQueConfirmar({ avisosAConfirmar: 'no es una lista' }), []);
  assert.deepEqual(avisosQueConfirmar(null), []);
});

test('con avisos, «Sí, cerrar el ejercicio» solo se puede pulsar con la casilla marcada', () => {
  assert.equal(puedeConfirmarCierre({ avisosAConfirmar: [IVA] }, false), false);
  assert.equal(puedeConfirmarCierre({ avisosAConfirmar: [IVA] }, undefined), false);
  assert.equal(puedeConfirmarCierre({ avisosAConfirmar: [IVA] }, true), true);
});

test('sin avisos que confirmar no se pide casilla', () => {
  assert.equal(puedeConfirmarCierre({ avisosAConfirmar: [] }, false), true);
  assert.equal(puedeConfirmarCierre({}, false), true);
});

// G5-R2: van también los avisos que se vieron. El servidor los compara con los del momento y no cierra si ha salido otro.
test('el cuerpo del cierre lleva confirmoAvisos: true y los avisos vistos, solo con avisos a la vista y la casilla marcada', () => {
  assert.deepEqual(cuerpoCierre({ avisosAConfirmar: [ANIO, IVA] }, { reemplazarApertura: false, asumoAvisos: true }), {
    reemplazarApertura: false,
    confirmoAvisos: true,
    avisosConfirmados: [ANIO, IVA],
  });
  assert.deepEqual(cuerpoCierre({ avisosAConfirmar: [IVA] }, { reemplazarApertura: true, asumoAvisos: false }), { reemplazarApertura: true, confirmoAvisos: false, avisosConfirmados: [] });
  // Sin avisos en pantalla no se da nada por visto: si entre tanto salió uno, el servidor lo rechaza y la pantalla lo enseña.
  assert.deepEqual(cuerpoCierre({ avisosAConfirmar: [] }, { reemplazarApertura: false, asumoAvisos: true }), { reemplazarApertura: false, confirmoAvisos: false, avisosConfirmados: [] });
});

test('reconoce el rechazo del servidor por avisos sin confirmar', () => {
  assert.equal(faltaConfirmarAvisos({ codigo: 'CIERRE_AVISOS_SIN_CONFIRMAR', campo: 'confirmoAvisos', avisos: [IVA] }), true);
  assert.equal(faltaConfirmarAvisos({ bancos: {} }), false);
  assert.equal(faltaConfirmarAvisos(undefined), false);
  assert.equal(faltaConfirmarAvisos('CIERRE_AVISOS_SIN_CONFIRMAR'), false);
});

test('el texto de la casilla', () => {
  assert.equal(TEXTO_CASILLA_AVISOS, 'Lo sé, cierro igualmente');
});

test('la página usa la regla: casilla, botón desactivado hasta marcarla y confirmoAvisos en el POST', () => {
  assert.match(pagina, /from '@\/lib\/cierreEjercicio'/);
  assert.match(pagina, /\{TEXTO_CASILLA_AVISOS\}/);
  assert.match(pagina, /checked=\{asumoAvisos\}/);
  // El botón de confirmar depende de la casilla.
  assert.match(pagina, /<button onClick=\{cerrar\} disabled=\{ocupado \|\| !puedeConfirmarCierre\(vista, asumoAvisos\)\}/);
  // El POST manda lo que calcula la ayuda (reemplazarApertura y confirmoAvisos).
  assert.match(pagina, /body: JSON\.stringify\(cuerpoCierre\(vista, \{ reemplazarApertura, asumoAvisos \}\)\)/);
  // La casilla se desmarca cada vez que se recalcula la vista: lo marcado vale para los avisos que se vieron.
  const cargar = pagina.slice(pagina.indexOf('const cargar = useCallback'), pagina.indexOf('const cerrar = async'));
  assert.match(cargar, /setAsumoAvisos\(false\)/);
});
