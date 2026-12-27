// B8-CIE-05: deshacer el cierre reabre el ejercicio pero NO desbloquea sus meses.
// La pantalla decia «el ejercicio vuelve a estar abierto» y nada mas: el usuario iba a
// apuntar y recibia «el mes está bloqueado». Ahora lo avisa antes (confirmación) y después
// (aviso), con el sitio donde se desbloquea.
// B8-CIE-05-R1: pero solo cuando es verdad. Con un cierre que entró con el diario importado
// (o con los meses ya desbloqueados) los meses están abiertos y se mandaba a desbloquear lo
// que no está bloqueado. Después se mira `mesesBloqueados`, que devuelve el servidor; antes,
// los meses abiertos de la vista del cierre.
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
  const antes = d.slice(0, d.indexOf('setOcupado(true)'));
  assert.match(antes, /` Los meses del \$\{ejercicio\} seguirán bloqueados: para apuntar en uno tendrás que desbloquearlo en Configuración > Ejercicios y periodos\.`/);
  assert.match(antes, /window\.confirm\(`[^`]*volverá a estar abierto\.\$\{mesesAntes\} ¿Continuar\?`\)/);
});

test('B8-CIE-05-R1: la confirmación solo lo dice si la vista no tiene los 12 meses abiertos', () => {
  const d = deshacer();
  const antes = d.slice(0, d.indexOf('window.confirm('));
  assert.match(antes, /const mesesAntes =\s*\(vista\?\.periodosAbiertos \?\? 0\) < 12\s*\? ` Los meses del[^`]*`\s*: '';/);
  // La frase ya no va fija dentro de la confirmación.
  const confirmacion = d.slice(d.indexOf('window.confirm('), d.indexOf('setOcupado(true)'));
  assert.doesNotMatch(confirmacion, /seguirán bloqueados/);
});

test('B8-CIE-05: el aviso de después no dice «vuelve a estar abierto» sin avisar de los meses', () => {
  const d = deshacer();
  assert.match(d, /` Sus meses siguen bloqueados: desbloquea en Configuración > Ejercicios y periodos el que tengas que corregir\.`/);
  const aviso = d.slice(d.indexOf('setAviso('));
  // Lo de las cuentas anuales (B8-X-02) sigue detrás.
  assert.match(aviso, /El ejercicio vuelve a estar abierto\.\$\{avisoMeses\}\$\{avisoCuentas\}/);
});

test('B8-CIE-05-R1: el aviso de después solo lo dice si el servidor devuelve meses bloqueados', () => {
  const d = deshacer();
  // Opcional: un servidor anterior no lo devuelve, y entonces no se afirma nada.
  assert.match(d, /apiFetch<\{ anulados: number; mesesBloqueados\?: number; cuentasAnualesRetiradas\?:/);
  assert.match(d, /const avisoMeses =\s*\(r\.mesesBloqueados \?\? 0\) > 0\s*\? ` Sus meses siguen bloqueados:[^`]*`\s*: '';/);
  const aviso = d.slice(d.indexOf('setAviso('));
  assert.doesNotMatch(aviso, /siguen bloqueados/);
});
