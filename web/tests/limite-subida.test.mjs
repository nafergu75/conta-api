// CFG-14: la API corre en Vercel, que corta las peticiones de mas de ~4,5 MB.
// Las pantallas que suben un fichero suelto (Archivo, diligencia del Registro
// Mercantil, OCR) avisan antes de enviar si pasa de 4 MB, en castellano, y la
// de OCR ya no anuncia «hasta 150MB».
// Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { MAX_BYTES_SUBIDA, errorTamanoSubida } from '../lib/limiteSubida.ts';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (r) => readFileSync(path.join(raiz, r), 'utf-8');

test('el maximo es 4 MB y el aviso dice el nombre, el peso y el maximo', () => {
  assert.equal(MAX_BYTES_SUBIDA, 4 * 1024 * 1024);
  assert.equal(errorTamanoSubida({ name: 'f.pdf', size: 4 * 1024 * 1024 }), null);
  const aviso = errorTamanoSubida({ name: 'f.pdf', size: 4.6 * 1024 * 1024 });
  assert.match(aviso, /«f\.pdf»/);
  assert.match(aviso, /4,6 MB/);
  assert.match(aviso, /máximo son 4 MB/);
});

test('Archivo y la diligencia del Registro Mercantil comprueban el tamano antes de enviar', () => {
  assert.match(leer('app/dashboard/archivo/page.tsx'), /errorTamanoSubida\(fichero\)/);
  assert.match(leer('app/dashboard/registro-mercantil/page.tsx'), /errorTamanoSubida\(archivo\)/);
});

test('la pantalla de OCR no anuncia 150MB y descarta los PDF de mas de 4 MB', () => {
  const ocr = leer('app/dashboard/ocr/upload/page.tsx');
  assert.doesNotMatch(ocr, /150\s*MB/i);
  assert.match(ocr, /errorTamanoSubida/);
});
