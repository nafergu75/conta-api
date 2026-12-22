/**
 * MC-11: la app contabiliza en la moneda de la contabilidad y no calcula
 * diferencias de cambio. Al registrar una factura de gasto o dar de alta una
 * cuenta bancaria se puede indicar otra moneda: se registra igual y el
 * servidor devuelve un aviso (no se bloquea).
 */

/** Monedas que se pueden elegir en el formulario. */
export const MONEDAS_AVISO = ['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CNY', 'MXN'];

/** Opciones del desplegable: la moneda de la contabilidad, la primera y sin repetir. */
export function monedasDelFormulario(monedaCuenta: string): string[] {
  return [monedaCuenta, ...MONEDAS_AVISO.filter((m) => m !== monedaCuenta)];
}

/** Lo que se envia en el cuerpo: nada si no se eligio o es la de la contabilidad (no hay aviso que pedir). */
export function monedaParaEnviar(moneda: string, monedaCuenta?: string): { moneda?: string } {
  const m = (moneda || '').trim().toUpperCase();
  return m && m !== monedaCuenta ? { moneda: m } : {};
}
