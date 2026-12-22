/**
 * Registros de VERI*FACTU de una factura (GET /verifactu/facturas/:id/registros)
 * y lo que se enseña en su ficha (auditoría F5-03): si la AEAT rechazó el
 * registro o lo aceptó con errores, el código y el texto de la AEAT y si se
 * puede subsanar. Funciones puras, sin dependencias (las prueba `npm test`).
 */

export type EstadoEnvioRegistro = 'PENDIENTE' | 'ENVIANDO' | 'ACEPTADO' | 'ACEPTADO_CON_ERRORES' | 'RECHAZADO' | 'ERROR_TEMPORAL' | 'BLOQUEADO';

export interface RegistroFactura {
  id: string;
  tipo: 'ALTA' | 'ANULACION';
  numeroEnCadena: number;
  subsanacion: boolean;
  estadoEnvio: EstadoEnvioRegistro;
  codigoError: string | null;
  descripcionError: string | null;
  corregidoPorId: string | null;
}

export interface RegistrosFactura {
  registros: RegistroFactura[];
  /** El servidor dice que el último alta se puede subsanar. */
  subsanable: boolean;
}

const ESTADOS: readonly EstadoEnvioRegistro[] = ['PENDIENTE', 'ENVIANDO', 'ACEPTADO', 'ACEPTADO_CON_ERRORES', 'RECHAZADO', 'ERROR_TEMPORAL', 'BLOQUEADO'];

const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Lee la respuesta del servidor; lo que no se entienda se descarta (nunca rompe la ficha). */
export function leerRegistrosFactura(datos: unknown): RegistrosFactura {
  const obj = datos && typeof datos === 'object' && !Array.isArray(datos) ? (datos as Record<string, unknown>) : {};
  const lista = Array.isArray(obj.registros) ? obj.registros : [];
  const registros: RegistroFactura[] = [];
  for (const item of lista) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== 'string' || (r.tipo !== 'ALTA' && r.tipo !== 'ANULACION')) continue;
    if (!ESTADOS.includes(r.estadoEnvio as EstadoEnvioRegistro)) continue;
    registros.push({
      id: r.id,
      tipo: r.tipo,
      numeroEnCadena: typeof r.numeroEnCadena === 'number' ? r.numeroEnCadena : 0,
      subsanacion: r.subsanacion === true,
      estadoEnvio: r.estadoEnvio as EstadoEnvioRegistro,
      codigoError: texto(r.codigoError),
      descripcionError: texto(r.descripcionError),
      corregidoPorId: texto(r.corregidoPorId),
    });
  }
  registros.sort((a, b) => a.numeroEnCadena - b.numeroEnCadena);
  return { registros, subsanable: obj.subsanable === true };
}

/** Lo que pinta la ficha. null: nada que decir (sin registro o todo en orden). */
export type AvisoRegistroFactura =
  | { tipo: 'rechazado' | 'conErrores'; codigo: string | null; texto: string | null; subsanable: boolean }
  | { tipo: 'subsanando' };

/**
 * Aviso de la ficha a partir del último alta de la factura: rechazada o
 * aceptada con errores (con el código y el texto de la AEAT), o una
 * subsanación esperando respuesta. Con una anulación, nada.
 */
export function avisoRegistroFactura(d: RegistrosFactura): AvisoRegistroFactura | null {
  if (d.registros.some((r) => r.tipo === 'ANULACION' && r.estadoEnvio !== 'RECHAZADO')) return null;
  const altas = d.registros.filter((r) => r.tipo === 'ALTA');
  const ultima = altas[altas.length - 1];
  if (!ultima) return null;
  if (ultima.estadoEnvio === 'RECHAZADO' || ultima.estadoEnvio === 'ACEPTADO_CON_ERRORES') {
    if (ultima.corregidoPorId) return null;
    return {
      tipo: ultima.estadoEnvio === 'RECHAZADO' ? 'rechazado' : 'conErrores',
      codigo: ultima.codigoError,
      texto: ultima.descripcionError,
      subsanable: d.subsanable,
    };
  }
  if (ultima.subsanacion && ultima.estadoEnvio !== 'ACEPTADO') return { tipo: 'subsanando' };
  return null;
}

/** Largo máximo de la descripción de la operación (como el servidor). */
export const MAX_DESCRIPCION_OPERACION = 500;
