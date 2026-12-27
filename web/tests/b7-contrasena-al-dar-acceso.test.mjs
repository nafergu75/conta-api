// AUT-02 / AUTZB-01 (bloque 7, D1). Al dar acceso a una empresa nueva a un correo que ya tenía
// usuario, el servidor puede restablecerle la contraseña y devolver la provisional UNA vez.
// Si la pantalla no la enseña, el usuario se queda sin poder entrar y nadie sabe la nueva.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const leer = (f) => readFileSync(web + f, 'utf8');
const formulario = leer('app/dashboard/configuracion/usuarios/FormularioUsuario.tsx');
const admin = leer('app/dashboard/admin/page.tsx');
const tipos = leer('lib/usuarios-empresa.ts');

test('el tipo de la respuesta admite la provisional con un usuario que ya existía', () => {
  assert.match(tipos, /usuarioNuevo: false; usuario: UsuarioEmpresa; contrasenaProvisional\?: string/);
});

test('Configuración > Usuarios: con usuario existente y provisional, la enseña en vez de cerrar', () => {
  const rama = /\} else if \(r\.contrasenaProvisional\) \{([\s\S]*?)\} else \{/.exec(formulario)?.[1] ?? '';
  assert.match(rama, /setCreado\(\{[^}]*contrasena: r\.contrasenaProvisional[^}]*yaExistia: true/);
  assert.doesNotMatch(rama, /onClose\(\)/, 'no puede cerrar el formulario: la contraseña solo sale una vez');
  // Y dice que la anterior ya no sirve.
  assert.match(formulario, /creado\.yaExistia && \([\s\S]*?la que\s+tenía ya no sirve/);
  // Sin provisional sigue el aviso de siempre.
  assert.match(formulario, /Su contraseña no ha cambiado\./);
});

test('Administración: al poner un acceso, si llega la provisional se guarda para enseñarla', () => {
  const fn = /const ponerAcceso = async \([\s\S]*?\n  \};/.exec(admin)?.[0] ?? '';
  assert.match(fn, /if \(r\?\.contrasenaProvisional\) setProvisional\(r\.contrasenaProvisional\)/);
  assert.match(fn, /return r;/);
  // Se pinta con el componente que deja copiarla.
  assert.match(admin, /provisional \? \(\s*<ContrasenaProvisional contrasena=\{provisional\}/);
  // Y el aviso de «acceso dado» avisa de que la anterior ya no sirve.
  assert.match(admin, /r\?\.contrasenaProvisional \? AVISO_CONTRASENA_POR_ACCESO/);
  assert.match(admin, /AVISO_CONTRASENA_POR_ACCESO =\s*'[^']*ya no sirve/);
});

test('B7-D1-R2: el formulario no promete que la contraseña no se toca', () => {
  const f = readFileSync(new URL('../app/dashboard/configuracion/usuarios/FormularioUsuario.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(f, /ni su contraseña\./);
  assert.doesNotMatch(f, /no se le genera otra/);
  assert.match(f, /puede que se le cree una contraseña provisional nueva/);
});
