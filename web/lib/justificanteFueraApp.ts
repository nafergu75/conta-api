/**
 * ARI-11: justificante opcional al marcar un modelo como «presentado fuera de
 * la app». El servidor es quien comprueba que es un PDF de verdad (cabecera
 * %PDF-) y el tamaño; aquí solo se avisa antes de subirlo.
 */

/** 4 MB: el límite de una petición en Vercel, el mismo que aplica el servidor. */
export const MAX_JUSTIFICANTE = 4 * 1024 * 1024;

/** Motivo por el que no se puede subir el fichero, o null si vale. */
export function problemaJustificante(f: { name: string; size: number; type?: string }): string | null {
  const esPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
  if (!esPdf) return 'El justificante tiene que ser un PDF.';
  if (f.size > MAX_JUSTIFICANTE) return 'El justificante ocupa más de 4 MB.';
  if (f.size === 0) return 'El fichero está vacío.';
  return null;
}

/** Nombre del fichero al descargar el justificante de un modelo. */
export function nombreDescargaJustificante(m: { codigo: string; ejercicio: number; periodo: string }): string {
  return `justificante-${m.codigo}-${m.ejercicio}-${m.periodo}.pdf`;
}
