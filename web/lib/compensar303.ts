/**
 * Cuotas a compensar [110] del 303: de dónde salen, como las manda el servidor
 * (GET /tax-models/303). Con 'calculado-sin-guardar' el importe es 0 y la
 * propuesta solo se aplica si la persona la acepta (FIS-11).
 */
export interface ACompensar303 {
  importe: number;
  origen: 'manual' | 'periodo-anterior' | 'arranque' | 'calculado-sin-guardar' | 'sin-dato' | 'presentado';
  periodo?: string;
  estado?: string;
  /** Solo con 'calculado-sin-guardar': lo que sale a compensar en el 303 anterior sin guardar. */
  propuesta?: number;
  aviso?: string;
}

/** Texto bajo el campo [110]. */
export function textoOrigenCompensar(a: ACompensar303): string {
  switch (a.origen) {
    case 'presentado':
      return 'Es el importe que se presentó.';
    case 'periodo-anterior':
      return `Sale del 303 del ${a.periodo}${a.estado === 'presentado' ? ' (presentado)' : ' (sin presentar)'}.`;
    case 'manual':
      return 'Importe puesto a mano.';
    case 'arranque':
      return `Sale de los datos fiscales que se trajeron de la gestoría${a.periodo ? ` (${a.periodo})` : ''}.`;
    case 'calculado-sin-guardar':
      return a.aviso ?? `El 303 del ${a.periodo} sale a compensar y no consta guardado ni presentado.`;
    default:
      return 'No hay un 303 anterior guardado: si tienes cuotas pendientes de compensar, escríbelas aquí.';
  }
}
