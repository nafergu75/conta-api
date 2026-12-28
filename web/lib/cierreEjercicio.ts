/**
 * D10: confirmación de los avisos al cerrar el ejercicio. Sin dependencias, para probarlo
 * ejecutándolo (tests/d10-cierre-confirmar-avisos.test.mjs).
 *
 * La vista del cierre trae en `avisosAConfirmar` los avisos que piden la casilla «Lo sé, cierro
 * igualmente»: año sin terminar, Impuesto sobre Sociedades sin apuntar, IVA sin liquidar y la
 * 129 con el resultado del año anterior. El servidor no cierra con alguno de ellos si el cuerpo
 * no lleva `confirmoAvisos: true` y ese aviso entre los vistos, `avisosConfirmados` (400, código
 * CIERRE_AVISOS_SIN_CONFIRMAR).
 */

export const TEXTO_CASILLA_AVISOS = 'Lo sé, cierro igualmente';

/** Código que manda el servidor (details.codigo) cuando rechaza el cierre por avisos sin confirmar. */
export const CODIGO_AVISOS_SIN_CONFIRMAR = 'CIERRE_AVISOS_SIN_CONFIRMAR';

type VistaConAvisos = { avisosAConfirmar?: unknown } | null | undefined;

/** Avisos de la vista que hay que confirmar para cerrar (ninguno si el servidor no los manda). */
export function avisosQueConfirmar(vista: VistaConAvisos): string[] {
  const lista = vista?.avisosAConfirmar;
  return Array.isArray(lista) ? lista.filter((a): a is string => typeof a === 'string' && a.trim() !== '') : [];
}

/** ¿Se puede pulsar «Sí, cerrar el ejercicio»? Con avisos que confirmar, solo con la casilla marcada. */
export function puedeConfirmarCierre(vista: VistaConAvisos, marcada: boolean | undefined): boolean {
  return avisosQueConfirmar(vista).length === 0 || marcada === true;
}

/**
 * Cuerpo del POST del cierre. `confirmoAvisos` va a true solo si había avisos a la vista y la
 * casilla está marcada, y `avisosConfirmados` dice cuáles se vieron: si entre tanto salió otro,
 * el servidor rechaza el cierre y la pantalla lo enseña.
 */
export function cuerpoCierre(vista: VistaConAvisos, opciones: { reemplazarApertura: boolean; asumoAvisos: boolean }): { reemplazarApertura: boolean; confirmoAvisos: boolean; avisosConfirmados: string[] } {
  const avisosConfirmados = opciones.asumoAvisos === true ? avisosQueConfirmar(vista) : [];
  return { reemplazarApertura: opciones.reemplazarApertura, confirmoAvisos: avisosConfirmados.length > 0, avisosConfirmados };
}

/** ¿El rechazo del servidor (sus `details`) es por avisos sin confirmar? */
export function faltaConfirmarAvisos(detalles: unknown): boolean {
  return !!detalles && typeof detalles === 'object' && (detalles as { codigo?: unknown }).codigo === CODIGO_AVISOS_SIN_CONFIRMAR;
}
