// F5-03: la ficha de una factura emitida enseña si la AEAT rechazó su
// registro de VERI*FACTU (o lo aceptó con errores), con el código y el texto
// de la AEAT, y deja subsanarlo a quien tiene config:write.
// Se ejecuta con `npm test` (node:test, sin dependencias).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { avisoRegistroFactura, leerRegistrosFactura } from '../lib/verifactuFactura.ts';

const alta = (o = {}) => ({ id: 'r1', tipo: 'ALTA', numeroEnCadena: 1, subsanacion: false, estadoEnvio: 'ACEPTADO', codigoError: null, descripcionError: null, corregidoPorId: null, ...o });

test('alta rechazada: aviso con el código y el texto de la AEAT, y si se puede subsanar', () => {
  const d = leerRegistrosFactura({ registros: [alta({ estadoEnvio: 'RECHAZADO', codigoError: '1105', descripcionError: ' NIF no identificado. ' })], subsanable: true });
  assert.deepEqual(avisoRegistroFactura(d), { tipo: 'rechazado', codigo: '1105', texto: 'NIF no identificado.', subsanable: true });
});

test('aceptada con errores: aviso ámbar; corregida o anulada: nada', () => {
  assert.equal(avisoRegistroFactura(leerRegistrosFactura({ registros: [alta({ estadoEnvio: 'ACEPTADO_CON_ERRORES', codigoError: '2001' })], subsanable: false })).tipo, 'conErrores');
  assert.equal(avisoRegistroFactura(leerRegistrosFactura({ registros: [alta({ estadoEnvio: 'RECHAZADO', corregidoPorId: 'r2' })] })), null);
  assert.equal(
    avisoRegistroFactura(leerRegistrosFactura({ registros: [alta({ estadoEnvio: 'RECHAZADO' }), { ...alta({ id: 'a', tipo: 'ANULACION', numeroEnCadena: 2, estadoEnvio: 'ACEPTADO' }) }] })),
    null,
  );
});

test('subsanación en cola: aviso de espera; todo aceptado o datos raros: nada', () => {
  const d = leerRegistrosFactura({ registros: [alta({ estadoEnvio: 'RECHAZADO', corregidoPorId: 'r2' }), alta({ id: 'r2', numeroEnCadena: 2, subsanacion: true, estadoEnvio: 'PENDIENTE' })] });
  assert.deepEqual(avisoRegistroFactura(d), { tipo: 'subsanando' });
  assert.equal(avisoRegistroFactura(leerRegistrosFactura({ registros: [alta()] })), null);
  assert.equal(avisoRegistroFactura(leerRegistrosFactura(null)), null);
  assert.equal(avisoRegistroFactura(leerRegistrosFactura({ registros: [{ id: 'x', tipo: 'ALTA', estadoEnvio: 'RARO' }] })), null);
});

test('la ficha de la factura emitida monta el aviso y el botón llama a subsanar', () => {
  const ficha = readFileSync(new URL('../app/dashboard/facturas/[id]/page.tsx', import.meta.url), 'utf8');
  assert.match(ficha, /\{esFinal && <RegistroVerifactuFactura facturaId=\{id\} \/>\}/);
  const comp = readFileSync(new URL('../components/verifactu/RegistroVerifactuFactura.tsx', import.meta.url), 'utf8');
  assert.match(comp, /\/verifactu\/facturas\/\$\{encodeURIComponent\(facturaId\)\}\/subsanar/);
  assert.match(comp, /tieneAlgunPermiso\(getUser\(\), \['config:write'\]\)/);
});
