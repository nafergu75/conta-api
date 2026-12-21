/**
 * Tope de un fichero suelto que se sube a la API (CFG-14). La API corre en
 * Vercel, que corta las peticiones de mas de ~4,5 MB: el servidor admite 4 MB
 * por fichero y, si se pasa, responde 413. Aqui se avisa antes de enviarlo.
 */
export const MAX_BYTES_SUBIDA = 4 * 1024 * 1024;

const megas = (b: number) => `${(b / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB`;

/** Aviso en castellano si el fichero pasa del tope; null si cabe. */
export function errorTamanoSubida(f: { name: string; size: number }): string | null {
  if (f.size <= MAX_BYTES_SUBIDA) return null;
  return `«${f.name}» pesa ${megas(f.size)} y el máximo son 4 MB: redúcelo o comprímelo antes de subirlo.`;
}
