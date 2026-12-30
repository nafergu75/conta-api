/** Venta que la gestoría trajo como pendiente (o cuya original trajo): GET /income-invoices/:id/cobros. */
export interface EnPendienteDeGestoria {
  partidaId: string;
  numeroDocumento: string;
  /** Lo que queda en ese pendiente, en la moneda de cuenta: se cobra (o, en un abono, se devuelve) allí. */
  importe: number;
  /** Lo que se cobra (o se devuelve) en la propia factura, en su moneda. */
  cobrableAqui: number;
}

/**
 * Lo que se puede registrar en la factura: lo pendiente (o lo que queda a favor
 * del cliente) sin lo que se cobra entre los pendientes de la gestoría. En la
 * moneda de la factura y, en proporción, en la de cuenta.
 */
export function registrableAqui(pendiente: number, pendienteCuenta: number, gestoria?: EnPendienteDeGestoria): { doc: number; cuenta: number } {
  if (!gestoria || gestoria.cobrableAqui >= pendiente) return { doc: pendiente, cuenta: pendienteCuenta };
  const doc = Math.max(0, gestoria.cobrableAqui);
  return { doc, cuenta: pendiente > 0 ? Math.round(((pendienteCuenta * doc) / pendiente) * 100) / 100 : 0 };
}
