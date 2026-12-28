// D14: apagar o encender la comprobación de cuadre de bancos previa al cierre queda
// reservado al administrador de la empresa (el servidor pide admin:empresa en el PUT).
// La pantalla de Configuración > Ejercicios no enseña el interruptor a quien no lo es:
// le deja una línea de solo lectura con el estado, para que sepa por qué no puede cerrar.
//
// lib/configuracion.ts se transpila aquí mismo y se ejecuta puedeEditar/puedeVer de verdad
// (con lib/auth.ts real y un react de pega: el módulo solo lo usa en un hook que no se llama).
// Se ejecuta con `npm test` (node:test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import ts from 'typescript';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => readFileSync(path.join(raiz, f), 'utf-8');
const dir = mkdtempSync(path.join(tmpdir(), 'd14-'));
writeFileSync(path.join(dir, 'react.mjs'), 'export const useEffect = () => {}; export const useState = (v) => [v, () => {}];');
const transpilar = (nombre) =>
  ts
    .transpileModule(leer(`lib/${nombre}.ts`), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } })
    .outputText.replace(/from ['"]react['"]/g, "from './react.mjs'")
    .replace(/from ['"]\.\/auth['"]/g, "from './auth.mjs'");
for (const nombre of ['auth', 'configuracion']) writeFileSync(path.join(dir, `${nombre}.mjs`), transpilar(nombre));
const { PERMISOS_CONFIGURACION, puedeEditar, puedeVer } = await import(pathToFileURL(path.join(dir, 'configuracion.mjs')).href);

// Copia de ROL_PERMISOS del servidor (rbac.service.ts), como en b7-menu-por-perfil.
const CONTABLE = ['contabilidad:read', 'contabilidad:write', 'aeat:read', 'tesoreria:read', 'tesoreria:write', 'impuestos:read', 'impuestos:write', 'compras:read', 'compras:write', 'nominas:read', 'nominas:write'];
const usuario = (permisos, extra = {}) => ({ email: 'x@test.local', roles: [], permisos, ...extra });

test('el bloque del cuadre de bancos lo edita solo el administrador de la empresa', () => {
  assert.deepEqual(PERMISOS_CONFIGURACION.cuadreBancos?.editar, ['admin:empresa']);
  assert.deepEqual(PERMISOS_CONFIGURACION.cuadreBancos?.ver, ['contabilidad:read']);
});

test('el contable ve el ajuste pero no lo edita; el administrador y el global, sí', () => {
  assert.equal(puedeEditar(usuario(CONTABLE), 'cuadreBancos'), false);
  assert.equal(puedeVer(usuario(CONTABLE), 'cuadreBancos'), true);
  assert.equal(puedeEditar(usuario(['*']), 'cuadreBancos'), true);
  assert.equal(puedeEditar(usuario([], { esAdminGlobal: true }), 'cuadreBancos'), true);
  assert.equal(puedeEditar(usuario(['contabilidad:read']), 'cuadreBancos'), false);
  assert.equal(puedeEditar(null, 'cuadreBancos'), false);
});

test('guarda: el contable sigue editando el resto de Ejercicios (crear años, bloquear meses)', () => {
  assert.equal(puedeEditar(usuario(CONTABLE), 'ejercicios'), true);
});

test('la pantalla solo pinta el interruptor del cuadre a quien puede cambiarlo', () => {
  const pagina = leer('app/dashboard/configuracion/ejercicios/page.tsx');
  assert.match(pagina, /const cuadreEditable = puedeEditar\(user, 'cuadreBancos'\);/);
  const seccion = pagina.slice(pagina.indexOf('aria-labelledby="cuadre"'));
  const casilla = seccion.indexOf('type="checkbox"');
  assert.ok(casilla > 0, 'no encuentro la casilla del cuadre');
  // La casilla va dentro de la rama de quien puede editar, y la otra rama no tiene ninguna.
  const rama = seccion.indexOf('{cuadreEditable ? (');
  const otra = seccion.indexOf(') : (', rama);
  assert.ok(rama > 0 && rama < casilla && casilla < otra, 'la casilla no está dentro de {cuadreEditable ? ( … ) : ( … )}');
  const soloLectura = seccion.slice(otra, seccion.indexOf('</section>'));
  assert.doesNotMatch(soloLectura, /<input/);
  assert.match(soloLectura, /Lo cambia el administrador de la empresa/);
  // Ya no depende del permiso de escritura en contabilidad.
  assert.doesNotMatch(seccion.slice(0, seccion.indexOf('</section>')), /!editar/);
});
