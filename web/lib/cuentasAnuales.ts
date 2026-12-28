/**
 * ARI-05: cuándo el administrador puede marcar como «Lista para presentar» una
 * versión de las cuentas anuales que la app dejó en borrador. Solo si lo único
 * que falta es la memoria: el ejercicio cerrado, el balance que cuadra y el NIF
 * no se saltan (el servidor responde 409 igualmente).
 */
export interface DatosCuentasForzar {
  status: string;
  isLatestVersion: boolean;
  dataJson?: { bloqueos?: string[]; bloqueosNoForzables?: string[] } | null;
}

/** Texto del diálogo de confirmación: lo que asume quien la marca. */
export const TEXTO_CONFIRMAR_FORZAR =
  'La aplicación no comprueba que la memoria esté completa. Si la marcas como lista, ' +
  'confirmas que has revisado tú la memoria y que asumes que es correcta. ' +
  'El PDF seguirá mostrando como pendientes los datos que falten. ' +
  'Quedará anotado quién lo ha hecho y cuándo.';

/** Bloqueos que impiden marcarla como lista (versiones antiguas: todo lo que no sea la memoria). */
export function bloqueosNoForzables(c: DatosCuentasForzar): string[] {
  const d = c.dataJson ?? {};
  return d.bloqueosNoForzables ?? (d.bloqueos ?? []).filter((b) => !b.startsWith('La memoria tiene'));
}

/** ¿Se ofrece el botón «Marcar como lista»? Solo al administrador y en la última versión en borrador. */
export function puedeForzarLista(c: DatosCuentasForzar, esAdmin: boolean): boolean {
  if (!esAdmin || !c.isLatestVersion || c.status !== 'DRAFT') return false;
  if (!(c.dataJson?.bloqueos ?? []).length) return false;
  return bloqueosNoForzables(c).length === 0;
}

/** Lo que hace falta de una versión para saber si se ofrece su XBRL. */
export interface DatosCuentasXbrl {
  modelo?: string | null;
  status?: string | null;
  dataJson?: { xbrl?: string | null; xbrlNoGenerado?: string | null; cierreDeshecho?: unknown } | null;
}

/** Tiene un XBRL guardado que sigue valiendo (no es del modelo normal ni se retiró al deshacer el cierre). */
const conXbrlVigente = (c: DatosCuentasXbrl): boolean => c.modelo !== 'NORMAL' && !!c.dataJson?.xbrl && !c.dataJson?.cierreDeshecho;

/**
 * ¿Se pinta el botón «XBRL»? D11: de un borrador no se descarga (el servidor responde 409): es
 * el fichero que se importa en el programa del Registro. Tampoco de una versión retirada al
 * deshacer el cierre (B8-CIE-17) ni del modelo normal.
 */
export function puedeDescargarXbrl(c: DatosCuentasXbrl): boolean {
  return conXbrlVigente(c) && !!c.status && c.status !== 'DRAFT';
}

/** Borrador con su XBRL ya calculado: se enseña que se podrá descargar cuando esté lista. */
export function xbrlPendienteDeLista(c: DatosCuentasXbrl): boolean {
  return conXbrlVigente(c) && c.status === 'DRAFT';
}
