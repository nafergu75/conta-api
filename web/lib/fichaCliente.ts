/**
 * Facturas y totales de la ficha del cliente: GET /clientes/:id/cobros del
 * backend (fichaCliente.service). Los calcula el servidor con las mismas reglas
 * que el Resumen y la cartera de cobros; aquí no se suma nada.
 */

export interface FacturaFichaCliente {
  id: string;
  numeroCompleto: string | null;
  fechaEmision: string;
  fechaVencimiento: string;
  base: number;
  total: number;
  /** Cobrado hasta hoy (en un abono, lo devuelto al cliente, en negativo). */
  cobrado: number;
  pendiente: number;
  /** El mismo texto que en el Resumen: Cobrada, Cobrada en parte, Vencida, Sustituida… */
  estado: string;
}

export interface CobrosDelCliente {
  hoy: string;
  monedaCuenta: string;
  facturas: FacturaFichaCliente[];
  /** De las facturas del periodo. Una sustituida no suma: cuenta la que la sustituye. */
  totales: { facturado: number; cobrado: number; pendiente: number };
  /** Lo que se le debe al cliente, con todas sus facturas de cualquier fecha. */
  aFavor: number;
}

/** Qué parte de lo que había que cobrar está cobrada, de 0 a 100. Con algo pendiente, nunca 100. */
export function porcentajeCobrado(t: { cobrado: number; pendiente: number }): number {
  const total = t.cobrado + t.pendiente;
  if (total <= 0 || t.cobrado <= 0) return 0;
  const p = Math.round((t.cobrado / total) * 100);
  return t.pendiente > 0 ? Math.min(p, 99) : 100;
}

/** Color del estado de cobro o de pago. */
export function claseEstadoCobro(estado: string): string {
  if (estado === 'Cobrada' || estado === 'Pagada') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (estado === 'Vencida') return 'bg-rose-50 text-rose-700 border-rose-200';
  if (estado === 'Rectificativa' || estado === 'Abono') return 'bg-violet-50 text-violet-700 border-violet-200';
  if (estado.startsWith('Pendiente') || estado === 'Pagada en parte' || estado === 'Cobrada en parte') return 'bg-amber-50 text-amber-700 border-amber-200';
  // «Sustituida» (la original de una rectificativa por sustitución), «Anulada» y cualquier otro: neutro.
  return 'bg-slate-100 text-slate-700 border-slate-300';
}

/** Si facturado = cobrado + pendiente. En un periodo puede no serlo: un abono de otra fecha ya está descontado de lo pendiente. */
export function cifrasCuadran(t: { facturado: number; cobrado: number; pendiente: number }): boolean {
  return Math.round((t.facturado - t.cobrado - t.pendiente) * 100) === 0;
}
