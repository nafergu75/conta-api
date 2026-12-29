// Textos que ya no decían lo que hace la app: el menú de Extractos prometía OFX (solo se admiten
// Excel y CSV) y la ventana de anular un asiento prometía siempre un contraasiento, que solo se
// hace con el mes cerrado o bloqueado. Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const raiz = new URL('..', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');

function* fuentes(carpeta) {
  for (const f of readdirSync(new URL(carpeta, raiz), { withFileTypes: true })) {
    const ruta = `${carpeta}/${f.name}`;
    if (f.isDirectory()) yield* fuentes(ruta);
    else if (/\.tsx?$/.test(f.name)) yield ruta;
  }
}

test('nadie promete OFX: la subida de extractos admite Excel y CSV', () => {
  assert.match(leer('app/dashboard/tesoreria/components/UploadExtractoForm.tsx'), /accept="\.xlsx,\.xls,\.csv,\.txt"/);
  const con = [];
  for (const carpeta of ['app', 'components', 'lib']) for (const ruta of fuentes(carpeta)) if (/\bOFX\b/i.test(leer(ruta))) con.push(ruta);
  assert.deepEqual(con, []);
});

test('la ventana de anular un asiento dice cuándo hay contraasiento y cuándo no', () => {
  const fuente = leer('app/dashboard/motor-contable/[id]/page.tsx');
  assert.doesNotMatch(fuente, /\? Se hará un contraasiento que lo deja a cero\./);
  assert.match(fuente, /Con su mes abierto queda anulado sin más\. Con el mes bloqueado o el ejercicio cerrado se hace un contraasiento/);
});

test('los textos nombran menús que existen', () => {
  const viejos = /Impuestos (>|&gt;) Ajustes fiscales|\bFiscal (>|&gt;) /;
  const con = [];
  for (const carpeta of ['app', 'components', 'lib']) for (const ruta of fuentes(carpeta)) if (viejos.test(leer(ruta))) con.push(ruta);
  assert.deepEqual(con, []);
});
