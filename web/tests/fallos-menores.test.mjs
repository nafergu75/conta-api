// Miles con punto también en cuatro cifras, permisos del panel y texto del archivo de cierres.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const raiz = new URL('..', import.meta.url);
const leer = (ruta) => readFileSync(new URL(ruta, raiz), 'utf8');

function* fuentes(carpeta) {
  for (const f of readdirSync(new URL(carpeta, raiz), { withFileTypes: true })) {
    const ruta = join(carpeta, f.name).replaceAll('\\', '/');
    if (f.isDirectory()) yield* fuentes(ruta);
    else if (/\.tsx?$/.test(f.name)) yield ruta;
  }
}

test('los importes en es-ES piden el punto de miles siempre: «3.550,00», no «3550,00»', () => {
  const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: true });
  assert.match(eur.format(3550), /^3\.550,00/);
  const sin = [];
  for (const carpeta of ['app', 'components', 'lib']) {
    for (const ruta of fuentes(carpeta)) {
      for (const [opciones] of leer(ruta).matchAll(/'es-ES',\s*\{[^}]*(currency: 'EUR'|minimumFractionDigits: 2, maximumFractionDigits: 2)[^}]*\}/g)) {
        if (!opciones.includes('useGrouping: true')) sin.push(ruta);
      }
    }
  }
  assert.deepEqual(sin, []);
});

test('el panel solo enseña los plazos de la AEAT a quien puede abrir los modelos', () => {
  assert.match(leer('app/dashboard/page.tsx'), /aeat: tieneAlgunPermiso\(user, \['impuestos:read'\]\)/);
});

test('sin ventas:read no se pide el estado de VERI*FACTU', () => {
  assert.match(leer('lib/verifactu.ts'), /puedeLeerVerifactu = \(\): boolean => tieneAlgunPermiso\(getUser\(\), \['ventas:read'\]\)/);
  for (const ruta of ['lib/verifactu.ts', 'components/verifactu/AvisoEnviosVerifactu.tsx', 'components/verifactu/RegistroVerifactuFactura.tsx']) {
    assert.match(leer(ruta), /if \(!puedeLeerVerifactu\(\)\) return;/, ruta);
  }
});

test('el archivo de cierres no promete un cierre automático y lleva a la pantalla del cierre', () => {
  const pagina = leer('app/dashboard/cierre-contable/page.tsx');
  assert.doesNotMatch(pagina, /automáticamente/);
  assert.ok(pagina.includes('/dashboard/contabilidad/cierre-ejercicio'));
});

test('Plan contable, Productos y Archivo llevan el margen común', () => {
  for (const s of ['plan-contable', 'productos', 'archivo']) assert.ok(existsSync(new URL(`app/dashboard/${s}/layout.tsx`, raiz)), s);
});

test('el archivo de cierres deja subir el primer documento, usa los campos del servidor y los descarga', () => {
  const pagina = leer('app/dashboard/cierre-contable/page.tsx');
  // El formulario no depende de que ya haya un cierre en la lista.
  assert.match(pagina, /\{puedeSubir && \(\s*<form/);
  assert.match(pagina, /files\/\$\{d\.id\}\/descargar/);
  for (const c of ['tipoContenido', 'fileSize', 'uploadedAt']) assert.ok(pagina.includes(`d.${c}`), c);
  // El servidor rechaza el .xls antiguo: no se ofrece.
  assert.doesNotMatch(pagina, /accept="[^"]*\.xls[,"]/);
});

test('con solo Ventas, la factura no enlaza al asiento ni ofrece contabilizar', () => {
  const ficha = leer('app/dashboard/facturas/[id]/page.tsx');
  assert.match(ficha, /const veAsiento = tieneAlgunPermiso\(getUser\(\), \['contabilidad:read'\]\)/);
  assert.match(ficha, /\{veAsiento \? \(\s*<Link href=\{`\/dashboard\/motor-contable/);
  assert.match(ficha, /!puedeContabilizar \? \(/);
  const aviso = leer('components/dashboard/AvisoVentasSinAsiento.tsx');
  assert.match(aviso, /tieneAlgunPermiso\(getUser\(\), \['contabilidad:write'\]\)/);
});
