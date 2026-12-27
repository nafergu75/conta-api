// B8-CIE-05: deshacer el cierre reabre el ejercicio pero NO desbloquea sus meses.
// La pantalla decia «el ejercicio vuelve a estar abierto» y nada mas: el usuario iba a
// apuntar y recibia «el mes está bloqueado». Ahora lo avisa antes (confirmación) y después
// (aviso), con el sitio donde se desbloquea.
// Se ejecuta con `node --test tests/b8-cie-05-deshacer-cierre-meses.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const pagina = readFileSync(web + 'app/dashboard/contabilidad/cierre-ejercicio/page.tsx', 'utf8').replaceAll('\r\n', '\n');

function deshacer() {
  const i = pagina.indexOf('const deshacer = async () => {');
  assert.ok(i >= 0, 'no encuentro deshacer');
  const j = pagina.indexOf('\n  };', i);
  return pagina.slice(i, j);
}

test('B8-CIE-05: la confirmación avisa de que los meses seguirán bloqueados y dónde se desbloquean', () => {
  const d = deshacer();
  const confirmacion = d.slice(d.indexOf('window.confirm('), d.indexOf('setOcupado(true)'));
  assert.match(confirmacion, /volverá a estar abierto\. Los meses del \$\{ejercicio\} seguirán bloqueados: para apuntar en uno tendrás que desbloquearlo en Configuración > Ejercicios y periodos\. ¿Continuar\?/);
});

test('B8-CIE-05: el aviso de después no dice «vuelve a estar abierto» sin avisar de los meses', () => {
  const d = deshacer();
  const aviso = d.slice(d.indexOf('setAviso('));
  assert.match(aviso, /El ejercicio vuelve a estar abierto\. Sus meses siguen bloqueados: desbloquea en Configuración > Ejercicios y periodos el que tengas que corregir\./);
  // Lo de las cuentas anuales (B8-X-02) sigue detrás.
  assert.match(aviso, /corregir\.\$\{avisoCuentas\}/);
});
