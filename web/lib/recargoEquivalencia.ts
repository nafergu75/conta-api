/**
 * F5-07: la app no factura el recargo de equivalencia. No lo calcula ni lo
 * enseña en las facturas emitidas, ni lo lleva a los asientos, al 303 o a
 * VERI*FACTU (decisión del usuario del 11-10: no se implementa). La ficha de
 * cliente no guarda si está en ese régimen, así que la pantalla de nueva
 * factura avisa, sin bloquear, cuando el cliente podría estarlo: una persona
 * física o una entidad en atribución de rentas (comunidad de bienes, sociedad
 * civil) de España. Explicado en backend-aeat/docs/RECARGO_EQUIVALENCIA_LIMITACION.md.
 */

export const AVISO_SIN_RECARGO_EQUIVALENCIA =
  'Si este cliente es un comerciante minorista en recargo de equivalencia, ten en cuenta que la app no calcula ni enseña el recargo: ' +
  'la factura solo lleva el IVA. Esa venta tendrías que facturarla fuera de la app o consultarlo con tu gestoría.';

/**
 * NIF de una persona física (DNI, NIE o K/L/M) o de una entidad en atribución
 * de rentas (E comunidad de bienes, J sociedad civil): solo ellos pueden estar
 * en recargo de equivalencia. Las sociedades (A, B…) no.
 */
export function puedeEstarEnRecargo(nifCif: string | null | undefined): boolean {
  const nif = (nifCif ?? '').trim().toUpperCase().replace(/^ES/, '');
  return /^[0-9XYZKLMEJ]/.test(nif);
}

/** Aviso en facturas nuevas (no rectificativas) de empresas españolas a clientes españoles que pueden estar en recargo. */
export function avisarSinRecargo(f: {
  espanola: boolean;
  esRect: boolean;
  cliente?: { nifCif: string; pais?: string | null } | null;
}): boolean {
  if (!f.espanola || f.esRect || !f.cliente) return false;
  if (f.cliente.pais && f.cliente.pais !== 'ES') return false;
  return puedeEstarEnRecargo(f.cliente.nifCif);
}
