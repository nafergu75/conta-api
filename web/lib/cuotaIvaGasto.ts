/**
 * D6: cuota de IVA que pone el proveedor en una línea de una factura de gasto.
 *
 * La app calcula la cuota de cada línea (base × tipo, redondeada a céntimos). A
 * veces el papel trae un céntimo de diferencia: 21,50 € al 21 % dan 4,51 €, pero
 * el proveedor pone 4,52 € y cobra 26,02 €. El formulario deja escribir la cuota
 * de la línea (vacía = la calculada) y la manda como `cuotaIva`; el servidor la
 * admite si se aparta como mucho MARGEN_CUOTA_IVA_CENT de la calculada.
 *
 * Sin dependencias, para probarlo con node:test.
 */

/** Lo que la cuota escrita puede apartarse de la calculada, en céntimos (igual que el servidor). */
export const MARGEN_CUOTA_IVA_CENT = 2;

/** Redondeo a céntimos sobre el valor absoluto y con el signo después, como el servidor. */
const r2 = (v: number) => (v < 0 ? -Math.round(-v * 100) / 100 : Math.round(v * 100) / 100) || 0;
const centimos = (v: number) => Math.round(v * 100);
const euros = (v: number) => `${v.toFixed(2).replace('.', ',')} €`;

/** La cuota que calcula la app para una línea: base × tipo. */
export function cuotaIvaCalculada(base: number, tipoIva: number): number {
  return r2((base * tipoIva) / 100);
}

/** IVA de una línea: la cuota escrita si la hay y se lee; si no, la calculada. */
export function ivaDeLinea(calculada: number, cuotaIva?: number | null): number {
  return typeof cuotaIva === 'number' && Number.isFinite(cuotaIva) ? r2(cuotaIva) : calculada;
}

/**
 * La cuota con la que se abre una línea al corregir la factura. Si la guardada es
 * base × tipo, el campo se deja vacío (se rehace sola al cambiar la base o el tipo);
 * solo se conserva la que escribió el usuario, que es la que no coincide. Hay que
 * reenviarla: el servidor rehace las líneas al guardar y, sin ella, vuelve la calculada.
 */
export function cuotaIvaAlCorregir(l: { baseLine: number; tipoIva: number; ivaImporte: number }): number | undefined {
  return centimos(l.ivaImporte) === centimos(cuotaIvaCalculada(l.baseLine, l.tipoIva)) ? undefined : l.ivaImporte;
}

/**
 * La cuota de una línea guardada tal como se escribe en el formulario de un abono
 * espejo: en positivo (el signo lo pone «Reduce el importe») y solo si es la del
 * proveedor; con la calculada, el campo queda vacío.
 */
export function cuotaIvaEnPositivo(l: { baseLine: number; tipoIva: number; ivaImporte: number }): number | undefined {
  return cuotaIvaAlCorregir(l) === undefined ? undefined : Math.abs(l.ivaImporte);
}

/**
 * La cuota escrita de una línea del formulario, lista para el cálculo y para el
 * cuerpo: con el signo de la línea (`signo` es -1 en un abono por diferencias que
 * reduce) y solo en líneas con IVA y con algo escrito; si no, nada (el servidor
 * calcula la suya). NaN si no se lee (se avisa al guardar); 0 sin signo menos.
 * `leer` es parseImporte (lib/moneda.ts).
 */
export function cuotaIvaEscrita(l: { tipoIva: number; cuotaIva: string }, signo: number, leer: (texto: string) => number): { cuotaIva?: number } {
  return l.tipoIva > 0 && l.cuotaIva.trim() ? { cuotaIva: signo * leer(l.cuotaIva) + 0 } : {};
}

/** Lo que cambia la cuota calculada de una línea. Al tocarlo, la cuota escrita se vacía: quedaría vieja y el servidor daría 400. */
export const CAMBIA_LA_CUOTA_IVA = ['cantidad', 'precio', 'descuento', 'tipoIva'] as const;

/**
 * La línea del formulario con unos cambios puestos: si cambia la cantidad, el
 * precio, el descuento o el tipo, la cuota escrita se vacía (vuelve la calculada),
 * salvo que el propio cambio traiga otra.
 */
export function conCambiosDeLinea<L extends { cuotaIva: string }>(l: L, cambios: Partial<L>): L {
  return { ...l, ...(CAMBIA_LA_CUOTA_IVA.some((k) => k in cambios) ? { cuotaIva: '' } : {}), ...cambios };
}

/**
 * Lo que le falta a la cuota escrita de una línea (null si vale): la misma regla
 * que el servidor, para avisar antes de enviar. `escrita` y `calculada`, con el
 * signo de la línea; `tipoIva`, el de la línea (para decir por qué no admite cuota).
 */
export function faltaEnCuotaIva(escrita: number, calculada: number, tipoIva = 0): string | null {
  if (!Number.isFinite(escrita)) return 'Revisa la cuota de IVA: no se entiende el importe.';
  const e = centimos(escrita);
  const c = centimos(calculada);
  if (c === 0) {
    if (e === 0) return null;
    // C-D6-3: con tipo mayor que 0 la línea sí lleva IVA; es su cuota la que redondea a 0 (base mínima o descuento del 100 %).
    return tipoIva > 0 ? `La cuota de IVA calculada de esta línea es ${euros(0)}: por eso no admite una cuota escrita. Deja la cuota de IVA vacía.` : 'Esta línea no lleva IVA: deja la cuota de IVA vacía.';
  }
  if (Math.abs(e - c) > MARGEN_CUOTA_IVA_CENT) {
    return `La cuota de IVA (${euros(escrita)}) no cuadra con la calculada (${euros(calculada)}): se admite una diferencia de ${MARGEN_CUOTA_IVA_CENT} céntimos como mucho. Revisa la factura o deja la cuota vacía.`;
  }
  if (e === 0 || e > 0 !== c > 0) return `La cuota de IVA no puede ser cero ni de signo contrario a la calculada (${euros(calculada)}).`;
  return null;
}
