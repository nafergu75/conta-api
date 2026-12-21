// MC-11: al registrar una factura de gasto o una cuenta bancaria en otra moneda
// el formulario manda la moneda y el servidor contesta con un aviso (no bloquea).
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MONEDAS_AVISO, monedaParaEnviar, monedasDelFormulario } from '../lib/monedaAviso.ts';

test('el desplegable empieza por la moneda de la contabilidad, sin repetir', () => {
  assert.deepEqual(monedasDelFormulario('EUR'), MONEDAS_AVISO);
  assert.equal(monedasDelFormulario('USD')[0], 'USD');
  assert.equal(new Set(monedasDelFormulario('USD')).size, monedasDelFormulario('USD').length);
});

test('solo se envia la moneda si es otra que la de la contabilidad', () => {
  assert.deepEqual(monedaParaEnviar('EUR', 'EUR'), {});
  assert.deepEqual(monedaParaEnviar('', 'EUR'), {});
  assert.deepEqual(monedaParaEnviar('usd', 'EUR'), { moneda: 'USD' });
  // Cuenta bancaria: la pantalla no sabe la moneda de la contabilidad; elegida, se manda y el servidor decide.
  assert.deepEqual(monedaParaEnviar('GBP'), { moneda: 'GBP' });
  assert.deepEqual(monedaParaEnviar(''), {});
});

test('los dos formularios mandan la moneda y la cuenta bancaria ensena los avisos al guardar', () => {
  const gasto = readFileSync(new URL('../components/compras/FormFacturaGasto.tsx', import.meta.url), 'utf8');
  assert.match(gasto, /id="fg-moneda"/);
  assert.match(gasto, /monedaParaEnviar\(moneda, monedaCuenta\)/);
  const cuentas = readFileSync(new URL('../app/dashboard/tesoreria/cuentas/page.tsx', import.meta.url), 'utf8');
  assert.match(cuentas, /id="cuenta-moneda"/);
  assert.match(cuentas, /monedaParaEnviar\(formData\.moneda\)/);
  assert.match(cuentas, /setAvisosAlta\(creada\.avisos \?\? \[\]\)/);
});
