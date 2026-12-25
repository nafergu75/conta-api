import { apiFetch, companyPath } from './api';

/** Con qué se puede conciliar un movimiento (POST /treasury/movements/:id/reconcile). */
export type TipoOrigen = 'factura_ingreso' | 'factura_gasto' | 'asiento' | 'cuenta';

export interface AsientoPropuesto {
  id: string;
  numero: string;
  fecha: string;
  descripcion: string;
  /** Días entre el asiento y el movimiento. */
  dias: number;
}

export interface FacturaPropuesta {
  id: string;
  tipoOrigen: 'factura_ingreso' | 'factura_gasto';
  numero: string;
  numeroProveedor: string | null;
  tercero: string;
  fecha: string;
  total: number;
  /** Lo que queda; negativo en un abono. */
  pendiente: number;
  exacta: boolean;
}

export interface Propuestas {
  asientos: AsientoPropuesto[];
  facturas: FacturaPropuesta[];
  hayMasFacturas: boolean;
  /** La cuenta del banco va en otra moneda: no se proponen facturas. */
  otraMoneda: string | null;
}

const ruta = (movimientoId: string, accion: string) => companyPath(`/treasury/movements/${encodeURIComponent(movimientoId)}/${accion}`);

export const conciliacionApi = {
  propuestas: (movimientoId: string, buscar = '') =>
    apiFetch<Propuestas>(`${ruta(movimientoId, 'propuestas')}${buscar ? `?buscar=${encodeURIComponent(buscar)}` : ''}`),
  conciliar: (movimientoId: string, tipoOrigen: TipoOrigen, origenId: string) =>
    apiFetch(ruta(movimientoId, 'reconcile'), { method: 'POST', body: JSON.stringify({ tipoOrigen, origenId }) }),
  deshacer: (movimientoId: string) => apiFetch(ruta(movimientoId, 'unreconcile'), { method: 'POST', body: '{}' }),
};
