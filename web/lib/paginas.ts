/** Peticiones a la vez: con miles de filas, de una en una tardaría varios segundos. */
const A_LA_VEZ = 4;

/** Cómo se pide cada listado. `tope`: lo que da el servidor por petición, como mucho, aunque se le pida más. */
interface Forma {
  tope: number;
  consulta: (desde: number, tope: number) => string;
}
/** La de casi todos: clientes, productos, movimientos antiguos (parsePagination en el servidor). */
const POR_DESPLAZAMIENTO: Forma = { tope: 200, consulta: (desde, tope) => `?limit=${tope}&offset=${desde}` };
/** GET /income-invoices: facturas de venta y proformas. */
export const POR_SALTO: Forma = { tope: 500, consulta: (desde, tope) => `?take=${tope}&skip=${desde}` };
/** GET /expense-invoices: solo admite el número de página. */
export const POR_PAGINA: Forma = { tope: 100, consulta: (desde, tope) => `?limit=${tope}&page=${Math.floor(desde / tope) + 1}` };

type Pagina<T> = { items?: T[]; total?: number } | T[];

/**
 * Todas las filas de un listado paginado. `pedir` recibe la consulta («?limit=200&offset=0»). Si
 * mientras se carga cambia el total o faltan filas (alguien da de alta, borra o cambia un código),
 * se han corrido de página: se vuelve a empezar, hasta tres veces. Si falla una petición, falla todo.
 */
export async function todasLasPaginas<T extends { id: string }>(
  pedir: (consulta: string) => Promise<Pagina<T>>,
  forma: Forma = POR_DESPLAZAMIENTO,
  intentos = 3,
): Promise<T[]> {
  const pagina = (desde: number) => pedir(forma.consulta(desde, forma.tope));
  const primera = await pagina(0);
  if (Array.isArray(primera)) return sinTotal(primera, pagina, forma.tope);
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
  if ((cambiado || unicas.length < total) && intentos > 1) return todasLasPaginas(pedir, forma, intentos - 1);
  return unicas;
}

/**
 * Un listado que da la lista a secas, sin decir cuántas hay: se pide una página tras otra hasta que
 * viene una corta, o una sin nada nuevo (el servidor no pagina y lo da todo cada vez).
 */
async function sinTotal<T extends { id: string }>(primera: T[], pagina: (desde: number) => Promise<Pagina<T>>, tope: number): Promise<T[]> {
  const vistas = new Map(primera.map((f) => [f.id, f]));
  let ultima = primera;
  for (let desde = tope; ultima.length >= tope; desde += tope) {
    const p = await pagina(desde);
    ultima = Array.isArray(p) ? p : (p.items ?? []);
    const antes = vistas.size;
    for (const f of ultima) if (!vistas.has(f.id)) vistas.set(f.id, f);
    if (vistas.size === antes) break;
  }
  return [...vistas.values()];
}
