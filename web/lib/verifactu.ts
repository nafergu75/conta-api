'use client';

import { useEffect, useState } from 'react';
import { ApiError, apiFetch, companyPath } from './api';
import { getUser, tieneAlgunPermiso } from './auth';

/**
 * Red de seguridad de VERI*FACTU (lo que devuelve GET /verifactu/red-seguridad).
 *
 * Desde la fecha legal que manda el servidor (hora de España; hoy 6-10-2028) una empresa española sin VERI*FACTU
 * activo no puede emitir facturas desde la app. Los borradores y las proformas
 * se siguen guardando. La regla vive en el backend
 * (services/verifactu/redSeguridad.ts): aquí solo se avisa y se deshabilita el
 * botón de emitir. Si esto no se puede cargar, no se bloquea nada en pantalla:
 * el servidor lo vuelve a comprobar al emitir.
 */
export interface EstadoRedSeguridad {
  /** false: empresa extranjera, en el SII o foral (la red no le afecta). */
  aplica: boolean;
  exclusion: 'SII' | 'FORAL' | null;
  /** El SII está marcado en los ajustes fiscales, pero ningún administrador ha aprobado la exclusión. */
  siiSinAprobar?: boolean;
  /** Desde cuándo bloquea (AAAA-MM-DD, hora de Madrid). */
  inicio: string;
  redActiva: boolean;
  verifactuActivo: boolean;
  /** true: ahora mismo no se puede emitir. */
  bloquea: boolean;
  /** Por qué no se puede emitir (para el botón «Pasar a factura»). */
  motivo: string | null;
  /** Aviso previo para Ventas (el mes previo a la fecha legal), o null. */
  aviso: string | null;
  /** Empresa de pruebas de VERI*FACTU: sus facturas no son reales. Un servidor anterior no lo manda. */
  empresaPruebas?: boolean;
  /** Aviso de caducidad del certificado (30 y 7 días antes, y caducado). Un servidor anterior no lo manda. */
  avisoCertificado?: AvisoCertificado | null;
}

/** Aviso de caducidad del certificado de VERI*FACTU, con el texto del servidor. */
export interface AvisoCertificado {
  /** aviso: quedan 30 días o menos; urgente: 7 o menos; caducado: ya no vale. */
  nivel: 'aviso' | 'urgente' | 'caducado';
  texto: string;
}

/** details.codigo del 409 que da el servidor al emitir sin VERI*FACTU activo. */
export const CODIGO_VERIFACTU_INACTIVO = 'VERIFACTU_INACTIVO';

/**
 * El estado de VERI*FACTU de las ventas pide ventas:read. El Contable abre las
 * facturas con contabilidad:read: no se le pide lo que el servidor le niega.
 */
export const puedeLeerVerifactu = (): boolean => tieneAlgunPermiso(getUser(), ['ventas:read']);

/** Estado de la red para la empresa activa. null mientras carga o si no se pudo leer. */
export function useRedSeguridad(): EstadoRedSeguridad | null {
  const [estado, setEstado] = useState<EstadoRedSeguridad | null>(null);
  useEffect(() => {
    if (!puedeLeerVerifactu()) return;
    let vivo = true;
    apiFetch<EstadoRedSeguridad>(companyPath('/verifactu/red-seguridad'))
      .then((e) => vivo && setEstado(e))
      .catch(() => vivo && setEstado(null));
    return () => {
      vivo = false;
    };
  }, []);
  return estado;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «2027-01-01» -> «1 de enero de 2027». */
export function fechaLarga(iso: string): string {
  const [a, m, d] = iso.split('-');
  const mes = MESES[Number(m) - 1];
  return mes ? `${Number(d)} de ${mes} de ${a}` : iso;
}

/** Referencia del BOE con la forma BOE-A-AAAA-NNNNN (la misma regla que el servidor). */
export function esReferenciaBoe(texto: string): boolean {
  return /^BOE-A-\d{4}-\d{1,6}$/.test(texto.trim().toUpperCase());
}

const DIA_MADRID = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Hoy en España (AAAA-MM-DD), sea cual sea la hora del navegador: la fecha con la que cuenta la AEAT. */
export function hoyEspana(ahora: Date = new Date()): string {
  return DIA_MADRID.format(ahora);
}

/** Tope de una factura simplificada (F2): 3.000 € con el IVA incluido. */
export const LIMITE_SIMPLIFICADA = 3000;

/**
 * Guarda los datos de la empresa (PUT /legal-config). Si ya hay facturas
 * emitidas y se cambia el NIF (o se pasa a autónomo o se deja de serlo), el
 * servidor pide que un administrador lo confirme (409 CONFIRMAR_CAMBIO_NIF):
 * se pregunta con su texto y, si acepta, se vuelve a enviar confirmándolo.
 */
export async function guardarDatosEmpresa<T>(datos: object): Promise<T> {
  const enviar = (cuerpo: object) =>
    apiFetch<T>(companyPath('/legal-config'), { method: 'PUT', body: JSON.stringify(cuerpo) });
  try {
    return await enviar(datos);
  } catch (e) {
    const codigo = e instanceof ApiError && e.detalles && typeof e.detalles === 'object' ? (e.detalles as { codigo?: unknown }).codigo : undefined;
    if (!(e instanceof ApiError) || e.status !== 409 || codigo !== 'CONFIRMAR_CAMBIO_NIF') throw e;
    if (!window.confirm(e.message)) {
      throw new ApiError('No se ha guardado nada: los datos de la empresa siguen como estaban.', 409, e.detalles);
    }
    return enviar({ ...datos, confirmarCambioNif: true });
  }
}

// ---------------------------------------------------------------------------
// Configuración > VERI*FACTU (GET /verifactu/configuracion y el certificado)
// ---------------------------------------------------------------------------

export type EstadoVerifactu = 'DESACTIVADO' | 'PRUEBAS' | 'ACTIVO';
export type EntornoVerifactu = 'PRUEBAS' | 'PRODUCCION';
export type TipoCertificado = 'REPRESENTANTE_PJ' | 'PERSONA_FISICA' | 'SELLO' | 'OTRO';
export type ActuaComo = 'OBLIGADO' | 'APODERADO' | 'COLABORADOR';
export type ClaveChecklist = 'datos' | 'certificado' | 'conexionProduccion' | 'pruebas' | 'declaracion' | 'exclusion' | 'version';

/** Última prueba de conexión guardada con el certificado. */
export interface UltimaPrueba {
  en: string;
  entorno: EntornoVerifactu;
  ok: boolean;
  tipo: string;
  mensaje: string;
}

/** Lo que se puede ver del certificado guardado: nunca el fichero ni la contraseña. */
export interface MetadatosCertificado {
  titular: string;
  nifTitular: string;
  /** NIF de la persona que firma en un certificado de representante. */
  nifRepresentante: string | null;
  tipo: TipoCertificado;
  actuaComo: ActuaComo;
  /** El titular es la propia empresa. */
  nifCoincide: boolean;
  emisor: string;
  numeroSerie: string;
  validoDesde: string;
  caducaEn: string;
  huellaSha256: string;
  subidoEn: string;
  /** Email de quien lo subió. */
  subidoPor: string | null;
  /** Días naturales (hora de Madrid) hasta el día en que caduca: 0 = hoy. */
  diasParaCaducar: number;
  aviso: null | 'CADUCA_30' | 'CADUCA_7' | 'CADUCADO';
  ultimaPrueba: UltimaPrueba | null;
  /**
   * Hasta cuándo no se puede volver a probar la conexión (ISO), o null. El
   * minuto sigue contando aunque se sustituya el certificado. Opcional: un
   * servidor anterior no lo manda.
   */
  proximaPruebaDesde?: string | null;
}

export interface PuntoChecklist {
  clave: ClaveChecklist;
  texto: string;
  cumplido: boolean;
  detalle: string | null;
}

export interface ConfiguracionVerifactu {
  /** false: empresa extranjera (VERI*FACTU no se le aplica). */
  aplica: boolean;
  empresa: {
    denominacion: string | null;
    nif: string | null;
    domicilio: { direccion: string | null; cp: string | null; municipio: string | null; provincia: string | null; pais: string | null };
    faltan: Array<'denominacion' | 'nif' | 'domicilio'>;
    /** NIF y nombre fijados con el primer registro: ya no cambian. */
    obligadoCongelado: { nif: string; nombre: string } | null;
  };
  /** Es la empresa de pruebas de otra (la real). */
  empresaPruebas: { de: { id: string; nombre: string } } | null;
  exclusion: { motivoExclusion: 'SII' | 'FORAL' | null; siiEnAjustes: boolean; posibleForal: boolean };
  estado: EstadoVerifactu;
  entorno: EntornoVerifactu;
  activaDesde: string | null;
  certificado: MetadatosCertificado | null;
  checklist: PuntoChecklist[];
  /** Siempre false de momento: la activación llega en una versión posterior. */
  puedeActivar: false;
  sistema: { nombre: string; id: string; version: string; productor: { nombre: string; nif: string }; numeroInstalacion: string | null };
}

/** Resultado de «Probar conexión». Una conexión fallida también es un resultado (ok: false). */
export interface ResultadoConexion {
  ok: boolean;
  tipo: string;
  mensaje: string;
  entorno: EntornoVerifactu;
  /** Instante de la prueba (ISO). */
  en: string;
  ms: number;
  codigoAeat?: number | null;
  httpStatus?: number;
}

/** Exclusión guardada (GET y PUT /verifactu/exclusion) y si los ajustes fiscales dicen SII. */
export interface EstadoExclusion {
  motivoExclusion: 'SII' | 'FORAL' | null;
  sii: boolean;
}

/** Tamaño máximo del fichero del certificado: el mismo tope que el servidor. */
export const CERT_MAX_BYTES = 64 * 1024;
/** Longitud máxima de la contraseña del certificado: la misma que el servidor. */
export const CONTRASENA_CERT_MAX = 128;

/** details.codigo del 400 que pide si el titular actúa como apoderado o colaborador social. */
export const CODIGO_ACTUA_COMO = 'VERIFACTU_CERT_ACTUA_COMO';
/** details.codigo del 429 de «acabas de probar la conexión» (trae esperarSegundos). */
export const CODIGO_PRUEBA_RECIENTE = 'VERIFACTU_PRUEBA_RECIENTE';

export const RUTA_CONFIG_VERIFACTU = '/dashboard/configuracion/verifactu';

export const verifactuApi = {
  configuracion: () => apiFetch<ConfiguracionVerifactu>(companyPath('/verifactu/configuracion')),

  /**
   * Sube o sustituye el certificado. La contraseña solo viaja en esta petición
   * (multipart): no se guarda en el navegador ni se escribe en ningún registro.
   */
  subirCertificado: (datos: { fichero: File; contrasena: string; actuaComo?: 'APODERADO' | 'COLABORADOR' }) => {
    const cuerpo = new FormData();
    // Primero los campos de texto y después el fichero, como espera el servidor.
    cuerpo.append('contrasena', datos.contrasena);
    if (datos.actuaComo) cuerpo.append('actuaComo', datos.actuaComo);
    cuerpo.append('certificado', datos.fichero, datos.fichero.name);
    return apiFetch<{ certificado: MetadatosCertificado; sustituido: boolean }>(companyPath('/verifactu/certificado'), { method: 'PUT', body: cuerpo });
  },

  borrarCertificado: () => apiFetch<{ borrado: true }>(companyPath('/verifactu/certificado'), { method: 'DELETE' }),

  probarConexion: () =>
    apiFetch<{ resultado: ResultadoConexion }>(companyPath('/verifactu/certificado/probar'), { method: 'POST' }).then((r) => r.resultado),

  leerExclusion: () => apiFetch<EstadoExclusion>(companyPath('/verifactu/exclusion')),

  fijarExclusion: (datos: { motivoExclusion: 'SII' | 'FORAL' | null; motivo: string }) =>
    apiFetch<EstadoExclusion>(companyPath('/verifactu/exclusion'), { method: 'PUT', body: JSON.stringify(datos) }),

  /** Cómo van los envíos a la AEAT (ventas:read). Lo que no se entienda se deja fuera: nunca rompe la pantalla. */
  envios: () => apiFetch<unknown>(companyPath('/verifactu/envios')).then(leerEstadoEnvios),

  /** Vuelve a poner en cola los registros parados por un rechazo del envío (config:write, una vez por minuto). */
  reintentarEnvios: () =>
    apiFetch<{ reactivados?: unknown }>(companyPath('/verifactu/envios/reintentar'), { method: 'POST' }).then((r) => ({
      reactivados: cuenta(r?.reactivados),
    })),
};

// ---------------------------------------------------------------------------
// Envíos a la AEAT (GET /verifactu/envios)
// ---------------------------------------------------------------------------

/** Por qué no sale nada de una cadena. PRODUCCION_BLOQUEADA: este despliegue no envía a producción. */
export type MotivoParado = 'SIN_CERTIFICADO' | 'CERTIFICADO_CADUCADO' | 'BLOQUEADO' | 'PRODUCCION_BLOQUEADA';

/** Envíos de un entorno (solo vienen los entornos con registros). Sin XML ni datos de clientes. */
export interface EnviosEntorno {
  entorno: EntornoVerifactu;
  /** Registros sin respuesta definitiva que no están bloqueados: pendientes, enviándose o con error temporal. */
  pendientes: number;
  /** Fecha del registro más antiguo sin enviar (ISO), o null. */
  desde: string | null;
  /** Inicio de la incidencia abierta (art. 16.4 de la Orden), o null. */
  incidenciaDesde: string | null;
  /** Registros parados porque la AEAT rechazó el envío entero: esperan a «Reintentar». */
  bloqueados: number;
  rechazados: number;
  /** Aceptados con errores: hay que subsanarlos. */
  conErrores: number;
  motivoParado: MotivoParado | null;
  /** Código de la AEAT que paró el envío (p. ej. 4112, solo números), o null. */
  codigoBloqueo: string | null;
  ultimoEnvioEn: string | null;
}

export interface EstadoEnvios {
  entornos: EnviosEntorno[];
  /** config:write: puede pulsar «Reintentar». */
  puedeReintentar: boolean;
}

const MOTIVOS_PARADO: readonly MotivoParado[] = ['SIN_CERTIFICADO', 'CERTIFICADO_CADUCADO', 'BLOQUEADO', 'PRODUCCION_BLOQUEADA'];

/** Un contador del servidor: entero y no negativo; cualquier otra cosa cuenta como 0. */
function cuenta(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function textoONulo(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v : null;
}

/** Una fecha ISO que se pueda leer, o null (nunca «Invalid Date» en el aviso). */
function fechaONula(v: unknown): string | null {
  return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null;
}

/**
 * Lee la respuesta de GET /verifactu/envios. La lista de entornos llega en
 * `entornos` (o, si el servidor manda la lista sola, tal cual). Un entorno que
 * no se entiende se descarta y un dato raro cuenta como vacío: el aviso nunca
 * rompe la pantalla de ventas.
 */
export function leerEstadoEnvios(datos: unknown): EstadoEnvios {
  const obj = datos && typeof datos === 'object' && !Array.isArray(datos) ? (datos as Record<string, unknown>) : {};
  const lista: unknown[] = Array.isArray(datos) ? datos : Array.isArray(obj.entornos) ? obj.entornos : [];
  const entornos: EnviosEntorno[] = [];
  for (const item of lista) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    if (e.entorno !== 'PRUEBAS' && e.entorno !== 'PRODUCCION') continue;
    // Solo un código de la AEAT (números); un faultcode como «Client» no se enseña.
    const crudo = typeof e.codigoBloqueo === 'number' && Number.isInteger(e.codigoBloqueo) ? String(e.codigoBloqueo) : textoONulo(e.codigoBloqueo)?.trim();
    const codigo = crudo && /^\d+$/.test(crudo) ? crudo : null;
    entornos.push({
      entorno: e.entorno,
      pendientes: cuenta(e.pendientes),
      desde: fechaONula(e.desde),
      incidenciaDesde: fechaONula(e.incidenciaDesde),
      bloqueados: cuenta(e.bloqueados),
      rechazados: cuenta(e.rechazados),
      conErrores: cuenta(e.conErrores),
      motivoParado: MOTIVOS_PARADO.includes(e.motivoParado as MotivoParado) ? (e.motivoParado as MotivoParado) : null,
      codigoBloqueo: codigo,
      ultimoEnvioEn: fechaONula(e.ultimoEnvioEn),
    });
  }
  return { entornos, puedeReintentar: obj.puedeReintentar === true };
}

/** Un dato de details del error del servidor (p. ej. esperarSegundos o titular), o undefined. */
export function detalleDelError(e: unknown, clave: string): unknown {
  const d = e instanceof ApiError ? e.detalles : undefined;
  return d && typeof d === 'object' ? (d as Record<string, unknown>)[clave] : undefined;
}

/** «15/10/2026» en hora de España. */
export function fechaEspana(iso: string): string {
  return new Date(iso).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Madrid' });
}

/** «15/10/2026 a las 10:30» en hora de España. */
export function fechaHoraEspana(iso: string): string {
  const d = new Date(iso);
  const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
  return `${fechaEspana(iso)} a las ${hora}`;
}
