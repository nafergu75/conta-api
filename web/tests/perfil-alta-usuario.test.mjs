// Alta de usuario en Administracion: el desplegable «Perfil» esta desactivado
// hasta elegir empresa (el perfil es el papel en esa empresa). La pantalla
// tiene que decirlo, y decir como se hace a alguien administrador de toda la
// app, que no necesita empresa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const codigo = readFileSync(web + 'app/dashboard/admin/page.tsx', 'utf8');

const select = /<select\s+id="usuario-rol"[\s\S]*?className=/.exec(codigo)?.[0] ?? '';

test('el desplegable de perfil sigue desactivado sin empresa', () => {
  assert.match(select, /disabled=\{!companyId\}/);
});

test('sin empresa, el desplegable apunta a un texto que explica por que', () => {
  assert.match(select, /aria-describedby=\{companyId \? 'usuario-rol-resumen' : 'usuario-rol-ayuda'\}/);
  const ayuda = /\{!companyId && \(\s*<p id="usuario-rol-ayuda"[^>]*>([\s\S]*?)<\/p>/.exec(codigo);
  assert.ok(ayuda, 'falta el texto con id usuario-rol-ayuda cuando no hay empresa');
  assert.match(ayuda[1], /Elige antes una empresa/);
  assert.match(ayuda[1], /Dar modo administrador/);
});
