/**
 * Clientes que se ofrecen al hacer una factura: los activos y, aunque esté desactivado, el que ya
 * tiene puesto (un borrador anterior a desactivarlo): sin él, la casilla saldría vacía.
 */
export function clientesParaFacturar<T extends { id: string; activo?: boolean }>(clientes: T[], elegido: string): T[] {
  return clientes.filter((c) => c.activo !== false || c.id === elegido);
}

/** Lo que da el servidor por petición, como mucho (parsePagination). */
const POR_PETICION = 200;

/**
 * Todos los clientes de la empresa, de 200 en 200: el servidor no da más de una vez, y con más
 * clientes los antiguos no salían ni en el listado ni al facturar. `pedir` recibe la consulta
 * («?limit=200&offset=0»). Quita los repetidos: si alguien da de alta otro mientras se carga, el
 * último de una página vuelve a salir en la siguiente.
 */
export async function todosLosClientes<T extends { id: string }>(pedir: (consulta: string) => Promise<{ items?: T[]; total?: number } | T[]>): Promise<T[]> {
  const vistos = new Map<string, T>();
  for (let offset = 0; ; ) {
    const r = await pedir(`?limit=${POR_PETICION}&offset=${offset}`);
    if (Array.isArray(r)) return r;
    const items = r.items ?? [];
    for (const c of items) if (!vistos.has(c.id)) vistos.set(c.id, c);
    offset += items.length;
    if (!items.length || offset >= (r.total ?? 0)) return [...vistos.values()];
  }
}
