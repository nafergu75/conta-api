/** details.codigo del 409 que da el servidor a cualquier escritura en una empresa desactivada (D31). */
export const CODIGO_EMPRESA_DESACTIVADA = 'EMPRESA_DESACTIVADA';

/**
 * Al borrar un proveedor o un trabajador, el 409 de siempre quiere decir que tiene facturas o
 * nóminas, y la pantalla ofrece la salida (desactivarlo, darle de baja). El 409 de una empresa
 * desactivada no: ahí esa salida también daría 409, así que solo se enseña el mensaje del servidor.
 * Mira `status` y `detalles` (los de ApiError) sin importar lib/api, para poder probarse sola.
 */
export function borradoConAlternativa(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const { status, detalles } = e as { status?: unknown; detalles?: unknown };
  if (status !== 409) return false;
  const codigo = detalles && typeof detalles === 'object' ? (detalles as { codigo?: unknown }).codigo : undefined;
  return codigo !== CODIGO_EMPRESA_DESACTIVADA;
}
