/**
 * ARI-08: fecha de formulación de las cuentas anuales y de aprobación por la
 * junta del ejercicio (PUT /fiscal-years/:fyId/fechas-cuentas). El servidor
 * calcula los plazos: formulación = cierre + 3 meses, aprobación = cierre + 6 y
 * depósito = aprobación + 1 mes (sin aprobación, cierre + 7).
 */
export interface FechasCuentas {
  fechaFormulacion: string | null;
  fechaAprobacionJunta: string | null;
}

/** Cuerpo del PUT: solo lo que ha cambiado; un campo vaciado se envía como null (quitar la fecha). */
export function cuerpoFechasCuentas(antes: FechasCuentas, formulario: { fechaFormulacion: string; fechaAprobacionJunta: string }) {
  const cuerpo: Partial<FechasCuentas> = {};
  for (const campo of ['fechaFormulacion', 'fechaAprobacionJunta'] as const) {
    const nuevo = formulario[campo].trim() || null;
    if (nuevo !== (antes[campo] ?? null)) cuerpo[campo] = nuevo;
  }
  return cuerpo;
}

/** Título de la tarjeta del depósito: con la aprobación anotada, vence un mes después. */
export function tituloDeposito(fechaAprobacionJunta: string | null): string {
  return fechaAprobacionJunta
    ? 'Depósito de cuentas anuales (un mes desde la aprobación)'
    : 'Depósito de cuentas anuales (plazo máximo)';
}
