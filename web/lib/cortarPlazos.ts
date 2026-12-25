/**
 * Los próximos `n` plazos de una lista ya ordenada por fecha, sin partir un
 * día: si el último que entra vence el mismo día que los siguientes, entran
 * todos. Con un corte fijo, el 303, el 349 y el 390 (30 de enero) se quedaban
 * fuera detrás del 111 y del 115 y nadie sabía que faltaban. `mas` es cuántos
 * quedan sin enseñar.
 */
export function cortarPlazos<T>(plazos: T[], n: number, fecha: (p: T) => string): { visibles: T[]; mas: number } {
  if (n <= 0 || plazos.length <= n) return { visibles: plazos, mas: 0 };
  const ultima = fecha(plazos[n - 1]);
  let corte = n;
  while (corte < plazos.length && fecha(plazos[corte]) === ultima) corte += 1;
  return { visibles: plazos.slice(0, corte), mas: plazos.length - corte };
}

/** «Hay 1 plazo más» / «Hay 5 plazos más», para el enlace a Estado fiscal. */
export const textoMasPlazos = (mas: number): string => (mas === 1 ? 'Hay 1 plazo más' : `Hay ${mas} plazos más`);
