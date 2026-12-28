// RC-02 (D13): el listado del Motor contable ofrece «Aprobar» también en un borrador de amortización
// que ningún cálculo en vigor tiene (el listado no sabe cuál es). El servidor lo rechaza con un 409
// AMORTIZACION_SIN_CALCULO que manda al botón «Anular» del asiento, y ese botón solo está en la ficha.
// Ante ese 409 se cierra el diálogo y se enseña el motivo con un enlace a la ficha.
//
// `aprobar` se saca de la página, se transpila y se EJECUTA con dobles.
// Se ejecuta con `node --test tests/rc-02-aprobar-amortizacion-suelta-listado.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const web = fileURLToPath(new URL('../', import.meta.url));
const pagina = readFileSync(web + 'app/dashboard/motor-contable/page.tsx', 'utf8').replaceAll('\r\n', '\n');

class ApiError extends Error {
  constructor(m, status, detalles) {
    super(m);
    this.status = status;
    this.detalles = detalles;
  }
}
const TEXTO = 'Este asiento de amortización ya no pertenece a ningún cálculo en vigor: no se puede aprobar. Anúlalo con el botón «Anular» de este mismo asiento.';
const ASIENTO = { id: 'as/1', numeroAsiento: 'AMORT-90001', estado: 'DRAFT', origen: 'AMORTIZACION' };

/** Pulsa «Aprobar» en el diálogo con el servidor respondiendo `error`; devuelve cómo queda la pantalla. */
async function aprobarCon(error) {
  const desde = pagina.indexOf('  const aprobar = async');
  const aprobar = pagina.slice(desde, pagina.indexOf('\n  };\n', desde) + 6);
  const ayuda = /^const esAmortizacionSinCalculo = [\s\S]*?\n\};\n/m.exec(pagina)?.[0] ?? '';
  const js = ts.transpileModule(ayuda + aprobar, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const pantalla = { confirmar: { asiento: ASIENTO, cargando: false }, avisos: [], sinCalculo: null };
  const dobles = {
    ApiError,
    confirmar: pantalla.confirmar,
    apiFetch: async () => {
      throw error;
    },
    companyPath: (p) => p,
    errorMessage: (e) => e.message,
    conflictoGasto: (e) => (e.status === 409 ? { fechaRegistro: false, rectificar303: null, facturaId: null } : null),
    addToast: (...a) => pantalla.avisos.push(a),
    cargar: async () => {},
    setConfirmar: (v) => (pantalla.confirmar = v),
    setRecibidaTarde: () => {},
    setRectificar303: () => {},
    setSinCalculo: (v) => (pantalla.sinCalculo = v),
  };
  await new Function(...Object.keys(dobles), `${js}; return aprobar();`)(...Object.values(dobles));
  return pantalla;
}

test('RC-02: ante el 409 AMORTIZACION_SIN_CALCULO se cierra el diálogo y queda el motivo con su asiento', async () => {
  const p = await aprobarCon(new ApiError(TEXTO, 409, { codigo: 'AMORTIZACION_SIN_CALCULO' }));
  assert.deepEqual(p.confirmar, { asiento: null, cargando: false });
  assert.deepEqual(p.sinCalculo, { mensaje: TEXTO, asientoId: ASIENTO.id, numero: ASIENTO.numeroAsiento });
  assert.deepEqual(p.avisos, []);
});

test('RC-02: otro rechazo sigue como antes: aviso y el diálogo abierto para reintentar', async () => {
  for (const error of [new ApiError('El asiento ha cambiado.', 409, { codigo: 'OTRO' }), new ApiError('Conflicto', 409), new ApiError('Sin servidor', 0)]) {
    const p = await aprobarCon(error);
    assert.deepEqual(p.confirmar, { asiento: ASIENTO, cargando: false });
    assert.equal(p.sinCalculo, null);
    assert.deepEqual(p.avisos, [['error', 'No se pudo aprobar', error.message]]);
  }
});

test('RC-02: el motivo se enseña con un enlace a la ficha del asiento', () => {
  const trozo = /\{sinCalculo && \(([\s\S]*?)\n {6}\)\}/.exec(pagina)?.[1];
  assert.ok(trozo, 'no está el aviso del asiento sin cálculo');
  assert.match(trozo, /role="alert"/);
  assert.match(trozo, /\{sinCalculo\.mensaje\}/);
  assert.match(trozo, /href=\{`\/dashboard\/motor-contable\/\$\{encodeURIComponent\(sinCalculo\.asientoId\)\}`\}/);
});
