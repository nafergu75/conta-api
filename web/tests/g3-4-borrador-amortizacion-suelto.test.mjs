// G3-4 (D13): un borrador de amortización que ningún cálculo en vigor tiene no se puede aprobar.
// El servidor lo dice en el detalle del asiento (`permitidoAprobar: false`, con el motivo en
// `validaciones.errores`), pero la ficha solo miraba el estado: ofrecía «Aprobar asiento» y luego
// salía el rechazo. Ahora no lo ofrece y enseña el motivo; el botón «Anular» sigue ahí.
// Se ejecuta con `node --test tests/g3-4-borrador-amortizacion-suelto.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const ficha = readFileSync(web + 'app/dashboard/motor-contable/[id]/page.tsx', 'utf8').replaceAll('\r\n', '\n');

test('G3-4: la ficha guarda lo que dice el servidor sobre aprobar y el motivo', () => {
  const cargar = ficha.slice(ficha.indexOf('const cargar = useCallback'), ficha.indexOf('}, [asientoId]);'));
  assert.match(cargar, /setNoAprobable\(r\.permitidoAprobar === false \? \(r\.validaciones\?\.errores \?\? \[\]\) : null\)/);
});

test('G3-4: un borrador que el servidor no deja aprobar enseña el motivo en vez del botón', () => {
  const acciones = ficha.slice(ficha.indexOf('{/* Acciones */}'), ficha.indexOf('{(permisos.editar || permisos.anular) && ('));
  const [motivo, aprobar] = acciones.split('{enBorrador && !noAprobable && (');
  assert.ok(aprobar, 'el bloque de aprobar no mira noAprobable');
  assert.match(motivo, /\{enBorrador && noAprobable && \([\s\S]*noAprobable\.map\(/);
  assert.doesNotMatch(motivo, /handleApprove/);
  assert.match(aprobar, /onClick=\{\(\) => handleApprove\(\)\}/);
});
