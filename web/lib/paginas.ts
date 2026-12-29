/** Lo que da el servidor por petición, como mucho, aunque se le pida más (parsePagination). */
const POR_PETICION = 200;
/** Peticiones a la vez: con miles de filas, de una en una tardaría varios segundos. */
const A_LA_VEZ = 4;

type Pagina<T> = { items?: T[]; total?: number } | T[];

/**
 * Todas las filas de un listado paginado. `pedir` recibe la consulta («?limit=200&offset=0»). Si
 * mientras se carga cambia el total o faltan filas (alguien da de alta, borra o cambia un código),
 * se han corrido de página: se vuelve a empezar, hasta tres veces. Si falla una petición, falla todo.
 */
export async function todasLasPaginas<T extends { id: string }>(pedir: (consulta: string) => Promise<Pagina<T>>, intentos = 3): Promise<T[]> {
  const pagina = (offset: number) => pedir(`?limit=${POR_PETICION}&offset=${offset}`);
  const primera = await pagina(0);
  if (Array.isArray(primera)) return primera;
  const filas = [...(primera.items ?? [])];
  const paso = filas.length;
  const total = primera.total ?? paso;
  let cambiado = false;
  for (let desde = paso; paso > 0 && desde < total; desde += paso * A_LA_VEZ) {
    const saltos = Array.from({ length: A_LA_VEZ }, (_, i) => desde + i * paso).filter((o) => o < total);
    for (const p of await Promise.all(saltos.map(pagina))) {
      if (Array.isArray(p)) continue;
      filas.push(...(p.items ?? []));
      if (p.total !== total) cambiado = true;
    }
  }
  const unicas = [...new Map(filas.map((f) => [f.id, f])).values()];
  if ((cambiado || unicas.length < total) && intentos > 1) return todasLasPaginas(pedir, intentos - 1);
  return unicas;
}
