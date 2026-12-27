// Textos de la factura repetida en el lector de gastos (B7-DUP). Sin dependencias:
// lo usan la pantalla y los tests (node:test).
import type { DuplicadaGasto, PosibleRepetidaGasto } from './compras';

const euros = (n: number): string => {
  const v = Math.round(n * 100) / 100;
  const [ent, dec] = Math.abs(v).toFixed(2).split('.');
  return `${v < 0 ? '-' : ''}${ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec} €`;
};
const fecha = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
};

/**
 * El aviso de la factura ya grabada (bloquea): el que escribe el servidor, que
 * dice qué coincide (número, proveedor, importe). Un servidor anterior no lo
 * manda: entonces, solo que ya está grabada.
 */
export function textoDuplicada(d: DuplicadaGasto): string {
  return d.mensaje ?? `Esta factura ya está grabada (${d.numeroCompleto}).`;
}

/** Lo que el formulario dice bajo el número mientras siga siendo el leído. */
export function textoBloqueoDuplicada(d: DuplicadaGasto): string {
  return `${textoDuplicada(d)} No se registra dos veces. Si el número se leyó mal, corrígelo.`;
}

/**
 * La factura grabada que puede ser la misma (no bloquea), para el aviso con el
 * enlace: «la G-3 (nº A-77, del 04/03/2026, 1.210,00 €)».
 */
export function textoPosibleRepetida(p: PosibleRepetidaGasto): string {
  const datos = [p.numeroFacturaProveedor ? `nº ${p.numeroFacturaProveedor}` : '', `del ${fecha(p.fecha)}`, euros(p.total)].filter(Boolean).join(', ');
  const otras = p.otras > 0 ? ` Hay ${p.otras} más con el mismo proveedor, importe y fecha.` : '';
  return `Puede que esta factura ya esté grabada: es del mismo proveedor${p.proveedor ? ` (${p.proveedor})` : ''}, con el mismo importe y la misma fecha que la ${p.numeroCompleto} (${datos}).${otras}`;
}
