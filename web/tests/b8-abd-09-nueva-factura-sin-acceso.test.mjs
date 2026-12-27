// B8-ABD-09: /dashboard/facturas/nueva no se pinta sin ventas:write. Antes el
// formulario salia entero (sus lecturas pasan con contabilidad:read) y el
// 403 llegaba al guardar.
// Se ejecuta con `node --test tests/b8-abd-09-nueva-factura-sin-acceso.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const pagina = readFileSync(web + 'app/dashboard/facturas/nueva/page.tsx', 'utf8').replaceAll('\r\n', '\n');

/** La funcion que exporta la pagina (la guarda de entrada), sin el formulario. */
function entrada() {
  const i = pagina.indexOf('export default function NuevaFacturaPage()');
  assert.ok(i >= 0, 'no encuentro NuevaFacturaPage');
  const j = pagina.indexOf('\nfunction FormularioFactura()', i);
  assert.ok(j >= 0, 'no encuentro FormularioFactura despues de NuevaFacturaPage');
  return pagina.slice(i, j);
}

test('B8-ABD-09: la pagina importa PantallaSinAcceso y EVENTO_SESION', () => {
  assert.match(pagina, /import \{ PantallaSinAcceso \} from '@\/components\/dashboard\/SinAcceso';/);
  assert.match(pagina, /import \{[^}]*\bEVENTO_SESION\b[^}]*\} from '@\/lib\/auth';/);
});

test('B8-ABD-09: el acceso se lee tras montar con ventas:write y sigue a la sesion', () => {
  const e = entrada();
  assert.match(e, /useState<boolean \| null>\(null\)/);
  const efecto = e.slice(e.indexOf('useEffect(() => {'), e.indexOf('}, []);'));
  assert.match(efecto, /tieneAlgunPermiso\(getUser\(\), \['ventas:write'\]\)/);
  assert.match(efecto, /window\.addEventListener\(EVENTO_SESION, leer\);/);
  assert.match(efecto, /return \(\) => window\.removeEventListener\(EVENTO_SESION, leer\);/);
});

test('B8-ABD-09: mientras no se sabe no hay formulario, y sin ventas:write sale la pantalla de sin acceso', () => {
  const e = entrada();
  const iCargando = e.indexOf('if (puedeEmitir === null) return');
  const iSinAcceso = e.indexOf('if (!puedeEmitir) return <PantallaSinAcceso titulo="Nueva factura" />;');
  const iFormulario = e.indexOf('<FormularioFactura />');
  assert.ok(iCargando >= 0, 'falta la espera mientras no se sabe');
  assert.ok(iSinAcceso > iCargando, 'falta la pantalla de sin acceso');
  assert.ok(iFormulario > iSinAcceso, 'el formulario tiene que ir despues de las dos guardas');
  // Las guardas van despues de los hooks de la funcion.
  assert.ok(e.lastIndexOf('useEffect(') < iCargando && e.lastIndexOf('useState') < iCargando);
});
