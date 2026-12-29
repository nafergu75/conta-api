/**
 * Clientes que se ofrecen al hacer una factura: los activos y, aunque esté desactivado, el que ya
 * tiene puesto (un borrador anterior a desactivarlo): sin él, la casilla saldría vacía.
 */
export function clientesParaFacturar<T extends { id: string; activo?: boolean }>(clientes: T[], elegido: string): T[] {
  return clientes.filter((c) => c.activo !== false || c.id === elegido);
}
