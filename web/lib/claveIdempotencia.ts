/**
 * D18: clave de idempotencia de un cobro o pago. El diálogo crea una al abrirse y la manda
 * con la petición: si la petición llega dos veces (doble clic, reintento tras un corte de
 * red), el servidor devuelve el cobro ya creado en vez de apuntar otro.
 *
 * Una por apertura del diálogo: se conserva en los reintentos y se renueva al abrirlo otra
 * vez. Formato que admite el servidor: de 8 a 64 letras, cifras, guion o guion bajo.
 */
export function nuevaClaveIdempotencia(): string {
  const c = globalThis.crypto;
  // randomUUID solo existe en contexto seguro (https o localhost).
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  if (typeof c?.getRandomValues === 'function') {
    return Array.from(c.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Navegador sin Web Crypto: la hora y dos tandas al azar. Basta para no repetir entre dos diálogos.
  const azar = () => Math.random().toString(36).slice(2, 12).padEnd(10, '0');
  return `${Date.now().toString(36)}-${azar()}${azar()}`;
}
