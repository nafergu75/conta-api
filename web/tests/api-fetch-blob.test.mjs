// CAL-17: las descargas y subidas que no son JSON (logo, imágenes de la
// plantilla, exportación de proveedor...) van por apiFetchBlob / apiFetchRaw de
// lib/api.ts, con la misma base, el mismo token y el mismo trato del 401 y de
// los errores que apiFetch. Se prueba con un fetch simulado y datos sintéticos.
// lib/api.ts se transpila con el paquete typescript (usa propiedades en el
// constructor, que el «type stripping» de Node no admite) y lib/auth se cambia
// por un sustituto que solo apunta lo que se le pide.
// Se ejecuta con `npm test` (node:test).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fuente = readFileSync(path.join(raiz, 'lib/api.ts'), 'utf-8');
const js = ts.transpileModule(fuente, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText.replace(/from ['"]\.\/auth['"]/g, "from './auth.mjs'");

const dir = mkdtempSync(path.join(tmpdir(), 'cal17-'));
writeFileSync(
  path.join(dir, 'auth.mjs'),
  `export const estado = { token: 'token-sintetico', limpiada: 0, cambio: 0 };
export const RUTA_CAMBIAR_CONTRASENA = '/cambiar-contrasena';
export function getToken() { return estado.token; }
export function getCompanyId() { return 'empresa-1'; }
export function clearSession() { estado.limpiada++; }
export function marcarCambioObligatorio() { estado.cambio++; }
`,
);
writeFileSync(path.join(dir, 'api.mjs'), js);
const api = await import(pathToFileURL(path.join(dir, 'api.mjs')).href);
const { estado } = await import(pathToFileURL(path.join(dir, 'auth.mjs')).href);

/** Respuesta simulada. */
function respuesta(status, cuerpo, tipo) {
  return new Response(cuerpo, { status, headers: tipo ? { 'content-type': tipo } : {} });
}

let llamadas;
function simularFetch(res) {
  llamadas = [];
  globalThis.fetch = async (url, init) => {
    llamadas.push({ url, init });
    if (res instanceof Error) throw res;
    return res;
  };
}

beforeEach(() => {
  estado.token = 'token-sintetico';
  estado.limpiada = 0;
  estado.cambio = 0;
});

test('apiFetchBlob existe en lib/api.ts', () => {
  assert.equal(typeof api.apiFetchBlob, 'function');
  assert.equal(typeof api.apiFetchRaw, 'function');
});

test('apiFetchBlob: misma base y token que apiFetch, y devuelve el blob', async () => {
  simularFetch(respuesta(200, new Uint8Array([137, 80, 78, 71]), 'image/png'));
  const blob = await api.apiFetchBlob('/companies/empresa-1/legal-config/logo');
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0].url, '/api/conta/companies/empresa-1/legal-config/logo');
  assert.equal(new Headers(llamadas[0].init.headers).get('Authorization'), 'Bearer token-sintetico');
  assert.ok(blob instanceof Blob);
  assert.equal(blob.size, 4);
});

test('apiFetchBlob: sin token no manda cabecera Authorization', async () => {
  estado.token = null;
  simularFetch(respuesta(200, 'x', 'text/csv'));
  await api.apiFetchBlob('/x');
  assert.equal(new Headers(llamadas[0].init.headers).get('Authorization'), null);
});

test('apiFetchBlob: un 401 cierra la sesión y lanza ApiError 401', async () => {
  simularFetch(respuesta(401, JSON.stringify({ message: 'no' }), 'application/json'));
  await assert.rejects(api.apiFetchBlob('/x'), (e) => e instanceof api.ApiError && e.status === 401);
  assert.equal(estado.limpiada, 1);
});

test('apiFetchBlob: un error del servidor lanza ApiError con su mensaje', async () => {
  simularFetch(respuesta(404, JSON.stringify({ message: 'No hay logo' }), 'application/json'));
  await assert.rejects(api.apiFetchBlob('/x'), (e) => e instanceof api.ApiError && e.status === 404 && e.message === 'No hay logo');
});

test('apiFetchBlob: el 403 de contraseña provisional lleva a cambiarla', async () => {
  const cuerpo = { message: 'x', details: { codigo: api.CODIGO_CAMBIO_CONTRASENA } };
  simularFetch(respuesta(403, JSON.stringify(cuerpo), 'application/json'));
  await assert.rejects(api.apiFetchBlob('/x'), (e) => e instanceof api.ApiError && e.status === 403);
  assert.equal(estado.cambio, 1);
});

test('apiFetchBlob: sin red lanza ApiError 0 legible', async () => {
  simularFetch(new TypeError('failed to fetch'));
  await assert.rejects(api.apiFetchBlob('/x'), (e) => e instanceof api.ApiError && e.status === 0);
});

test('apiFetchRaw: respeta método, cuerpo y Content-Type propios (subida en crudo)', async () => {
  simularFetch(respuesta(201, JSON.stringify({ data: { ok: true } }), 'application/json'));
  const cuerpo = new Blob(['%PDF-sintetico'], { type: 'application/pdf' });
  const res = await api.apiFetchRaw('/subida', { method: 'POST', body: cuerpo, headers: { 'Content-Type': 'application/pdf' } });
  assert.equal(res.status, 201);
  const h = new Headers(llamadas[0].init.headers);
  assert.equal(llamadas[0].init.method, 'POST');
  assert.equal(h.get('Content-Type'), 'application/pdf');
  assert.equal(h.get('Authorization'), 'Bearer token-sintetico');
});
