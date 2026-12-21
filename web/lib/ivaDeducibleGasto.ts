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
