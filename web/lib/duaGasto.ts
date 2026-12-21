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

/**
 * Diferimiento del IVA de importación (VFIS-N1, art. 74.1 RIVA): la app aún no
 * prepara la casilla [77] del 303, así que una empresa que difiere no puede
 * registrar DUAs (el servidor da 422 con este mismo texto).
 */
export const TEXTO_DUA_DIFERIMIENTO =
  'Esta empresa difiere el IVA de importación y la app aún no prepara la casilla [77] del 303: registra este DUA con tu asesoría.';

/** Aviso que bloquea el DUA si la empresa difiere el IVA de importación; null si no (o mientras carga). */
export function bloqueoDuaPorDiferimiento(difiere: boolean | null | undefined): string | null {
  return difiere === true ? TEXTO_DUA_DIFERIMIENTO : null;
}

/** El interruptor «difiereIvaImportacion» de /legal-config (sin él, false). */
export function leerDifiereIvaImportacion(cfg: unknown): boolean {
  return !!cfg && typeof cfg === 'object' && (cfg as { difiereIvaImportacion?: unknown }).difiereIvaImportacion === true;
}
