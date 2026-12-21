/**
 * DUA de importación (VFIS-N1): la cuota con la que se abre una línea al corregirlo.
 *
 * Si la cuota guardada es base × tipo (mismo redondeo que el servidor), el campo se
 * deja vacío: el formulario la calcula y se rehace sola al cambiar la base o el tipo.
 * Rellenarla siempre hacía que, al cambiar solo la base, se mandara la cuota vieja y
 * el servidor respondiera 400 («La cuota no cuadra con la base y el tipo»).
 * Solo se conserva la que puso el DUA cuando es distinta.
 */
export function cuotaDuaAlCorregir(l: { baseImportacion?: number | null; tipoIva: number; ivaImporte: number }): number | undefined {
  if (typeof l.baseImportacion !== 'number' || !Number.isFinite(l.baseImportacion)) return l.ivaImporte;
  const calculada = Math.round(((l.baseImportacion * l.tipoIva) / 100) * 100);
  return Math.round(l.ivaImporte * 100) === calculada ? undefined : l.ivaImporte;
}
