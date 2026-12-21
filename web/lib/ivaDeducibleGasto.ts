/**
 * IVA deducible por línea de la factura de gasto (FIS-04): ¿se manda el % al servidor?
 *
 * Sin él, el servidor pone 100 o, en un abono o rectificativa por diferencias
 * (también al editarlo), hereda el de la original. Por eso en una factura con
 * bloque de rectificativa y siempre al editar se manda aunque sea 100: lo que
 * la pantalla muestra es lo que se guarda.
 */
export function enviaPorcentajeDeducible(
  l: { porcentajeDeducible: number; deducibleDeOriginal?: boolean },
  ctx: { rectificativa: boolean; editando: boolean },
): boolean {
  return l.porcentajeDeducible !== 100 || !!l.deducibleDeOriginal || ctx.rectificativa || ctx.editando;
}

/**
 * Ayuda bajo el selector del IVA deducible (FIS-04). Es el límite de los arts. 95
 * y 96 de la Ley del IVA (p. ej. turismo al 50 %), no la prorrata: según el manual
 * de IVA 2026 de la AEAT, en el 303 y el 390 va la parte deducible de la base y
 * del IVA, y el resto de la base, en la casilla 232 del 390.
 */
export const AYUDA_IVA_DEDUCIBLE =
  'La parte no deducible del IVA se suma al gasto. En el 303 se declara solo la parte deducible, de la base y del IVA; el resto de la base va en la casilla 232 del resumen anual (390).';
