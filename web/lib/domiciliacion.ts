/**
 * FIS-18: texto con el último día para domiciliar el pago de un modelo, para
 * ponerlo junto al vencimiento. El servidor solo manda fechaDomiciliacion en
 * los modelos con pago y cuando la fecha es segura; si no viene, no se dice
 * nada. Tampoco si ya ha pasado o el modelo no está pendiente.
 */
export function textoDomiciliacion(m: { estado: string; fechaDomiciliacion?: string | null }, hoy: string): string | null {
  const f = m.fechaDomiciliacion;
  if (m.estado !== 'vigente' || !f || hoy.slice(0, 10) > f) return null;
  return `si lo domicilias, hasta el ${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;
}
