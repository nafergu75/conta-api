/**
 * F5-06: una factura simplificada (F2) de más de 400 € con IVA se guarda y se
 * emite, pero avisa: en general la simplificada solo llega a 400 € (art. 4.1.a
 * del RD 1619/2012) y hasta 3.000 € solo en algunas actividades. La app no sabe
 * la actividad de la empresa, así que no bloquea. Por encima de 3.000 € sí se
 * bloquea (LIMITE_SIMPLIFICADA, en lib/verifactu.ts).
 */

/** Código del aviso que manda el servidor al guardar o emitir (avisosFiscales). */
export const AVISO_SIMPLIFICADA_400 = 'SIMPLIFICADA_MAS_DE_400';

/** Límite general de una simplificada, en euros con IVA. */
const LIMITE_GENERAL = 400;

/** Simplificada de una empresa española entre 400 € y el tope (3.000 €), con IVA: se avisa. */
export function simplificadaPasaDe400(f: {
  tipoFactura: string;
  esRect: boolean;
  espanola: boolean;
  totalConIva: number | null;
  limite: number;
}): boolean {
  if (f.tipoFactura !== 'F2' || f.esRect || !f.espanola || f.totalConIva === null || !Number.isFinite(f.totalConIva)) return false;
  return f.totalConIva > LIMITE_GENERAL && f.totalConIva <= f.limite;
}

type Aviso = { codigo: string; mensaje: string };

/**
 * Avisos de guardar o emitir que se enseñan luego en la ficha: en una
 * rectificativa, todos (como antes); en una factura, solo el de la simplificada.
 */
export function avisosParaLaFicha(esRect: boolean, avisos: Aviso[] | undefined): Aviso[] {
  if (!avisos?.length) return [];
  return esRect ? avisos : avisos.filter((a) => a.codigo === AVISO_SIMPLIFICADA_400);
}
