'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Books,
  CalendarCheck,
  CaretDown,
  CaretUp,
  NotePencil,
  DownloadSimple,
  FileArchive,
  FilePdf,
  Lock,
  Stamp,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import { Tooltip } from '@/app/dashboard/components/Tooltip';
import { apiDownload, apiFetch, companyPath, errorMessage } from '@/lib/api';
import { getUser, tieneAlgunPermiso } from '@/lib/auth';
import { anioDeTexto, anioEspana, hoyIso } from '@/lib/anios';
import { refrescarAniosEmpresa } from '@/lib/useAniosEmpresa';
import { diasEntre } from '@/lib/aeatCalendar';
import { errorTamanoSubida } from '@/lib/limiteSubida';
import { DatosMemoria } from './DatosMemoria';
import {
  MOTIVO_FORZAR_MAX,
  TEXTO_CONFIRMAR_FORZAR,
  cuerpoForzarLista,
  faltaMotivoForzar,
  memoriaIncompleta,
  puedeDescargarXbrl,
  puedeForzarLista,
  xbrlPendienteDeLista,
} from '@/lib/cuentasAnuales';
import { cuerpoFechasCuentas, tituloDeposito } from '@/lib/fechasCuentas';
import { useFocoAlAbrir } from '@/lib/useFocoAlAbrir';

/**
 * Registro Mercantil: legalizacion de libros (4 meses desde el cierre) y
 * deposito de cuentas anuales (7 meses), con el historial de
 * versiones y presentaciones. La presentacion se hace en sede.registradores.org
 * con el certificado de la empresa; aqui se preparan los ficheros y se anota el
 * numero de entrada y el CSV del justificante. El ejercicio se cierra en
 * Contabilidad > Cierre y traspaso de saldos (regularizacion, cierre y
 * apertura): aqui solo se enlaza.
 */

/**
 * Ejercicio que se abre: el de la URL (?ejercicio=2026) si existe; si no, el
 * último cerrado (es el que toca legalizar y depositar); sin ninguno cerrado,
 * el del año pasado si existe, y si no, el más reciente.
 */
function ejercicioPorDefecto(lista: Ejercicio[]): string {
  const pedido = typeof window === 'undefined' ? null : anioDeTexto(new URLSearchParams(window.location.search).get('ejercicio'));
  const deUrl = pedido !== null ? lista.find((e) => e.label === String(pedido)) : undefined;
  if (deUrl) return deUrl.id;
  const cerrado = lista.filter((e) => e.estado === 'CLOSED').sort((a, b) => b.label.localeCompare(a.label))[0];
  if (cerrado) return cerrado.id;
  const anterior = lista.find((e) => e.label === String(anioEspana() - 1));
  return anterior?.id ?? [...lista].sort((a, b) => b.label.localeCompare(a.label))[0]?.id ?? '';
}

const enlaceCierre = (anio: string) => `/dashboard/contabilidad/cierre-ejercicio?ejercicio=${encodeURIComponent(anio)}`;

interface Ejercicio {
  id: string;
  label: string;
  fechaInicio: string;
  fechaFin: string;
  estado: 'OPEN' | 'CLOSED';
  closingDate: string | null;
  legalizationDeadline: string | null;
  accountsDepositDeadline: string | null;
  /** ARI-08: fechas anotadas y plazos que calcula el servidor (null hasta cerrar). */
  fechaFormulacion: string | null;
  fechaAprobacionJunta: string | null;
  formulationDeadline: string | null;
  approvalDeadline: string | null;
}

interface Libro {
  id: string;
  type: string;
  status: string;
  filePath: string;
  /** SHA-256 (hex) del PDF; '' si no hay PDF. */
  hash: string;
  updatedAt: string;
}

/** Resultado de generar un libro (POST /books/generate). */
interface ResultadoLibro {
  type: string;
  status: string;
  motivo?: string;
  avisos?: string[];
}

interface Expediente {
  id: string;
  status: string;
  size: number;
  createdAt: string;
  filedAt: string | null;
  registryEntryNumber: string | null;
  csv: string | null;
  diligencePath: string | null;
}

interface Cuentas {
  id: string;
  modelo: string;
  version: number;
  isLatestVersion: boolean;
  status: string;
  createdAt: string;
  filedAt: string | null;
  registryEntryNumber: string | null;
  csv: string | null;
  /** Lo que se guardo al generar (bloqueos, avisos y XBRL desde ARI-05). */
  dataJson?: {
    bloqueos?: string[];
    /** Los que el administrador no puede saltarse (todos menos la memoria). */
    bloqueosNoForzables?: string[];
    /** Marcada como lista por el administrador con la memoria incompleta. */
    forzadaLista?: { userId: string; fecha: string };
    avisos?: string[];
    avisosXbrl?: string[];
    xbrl?: string | null;
    /** De un borrador no llega el XML, solo si lo tiene guardado (G5-R3). */
    tieneXbrl?: boolean;
    xbrlNoGenerado?: string | null;
    /** Version retirada al deshacer el cierre: el backend ya no sirve su XBRL. */
    cierreDeshecho?: unknown;
    estados?: { balance?: { descuadre?: number }; sociedad?: { nif?: string } };
  } | null;
}

interface ResultadoCuentas {
  version: number;
  status: string;
  bloqueos?: string[];
  avisos?: string[];
  avisosXbrl?: string[];
}

const NOMBRE_LIBRO: Record<string, string> = {
  DIARIO: 'Libro Diario',
  INVENTARIOS_CUENTAS_ANUALES: 'Libro de Inventarios y Cuentas Anuales',
  ACTAS: 'Libro de Actas',
  SOCIOS: 'Libro Registro de Socios',
  CONTRATOS: 'Libro Registro de Contratos con el socio único',
};

const ESTADO: Record<string, { label: string; color: string }> = {
  // Libros
  PENDING: { label: 'Pendiente', color: 'bg-amber-100 text-amber-800' },
  GENERATED: { label: 'Generado', color: 'bg-blue-100 text-blue-800' },
  PACKAGE_READY: { label: 'En expediente', color: 'bg-indigo-100 text-indigo-800' },
  SIN_DATOS: { label: 'No lo lleva la app', color: 'bg-slate-100 text-slate-700' },
  ERROR: { label: 'Error al generar', color: 'bg-red-100 text-red-800' },
  OBSOLETO: { label: 'Obsoleto: regenéralo', color: 'bg-amber-100 text-amber-800' },
  // Expedientes
  CREATED: { label: 'ZIP preparado', color: 'bg-blue-100 text-blue-800' },
  ACCEPTED: { label: 'Legalizado', color: 'bg-green-100 text-green-800' },
  REJECTED: { label: 'Rechazado', color: 'bg-red-100 text-red-800' },
  // Cuentas anuales
  DRAFT: { label: 'Borrador', color: 'bg-slate-100 text-slate-700' },
  READY: { label: 'Lista para presentar', color: 'bg-blue-100 text-blue-800' },
  FILED: { label: 'Presentada', color: 'bg-indigo-100 text-indigo-800' },
  APROBADO: { label: 'Depositada', color: 'bg-green-100 text-green-800' },
  DEFECTOS: { label: 'Con defectos', color: 'bg-amber-100 text-amber-800' },
  RECHAZADO: { label: 'Rechazada', color: 'bg-red-100 text-red-800' },
};

const MODELOS = [
  { valor: 'PYME', label: 'PYMES', ayuda: 'Para la mayoría de pymes: balance y PyG abreviados, memoria PYMES.' },
  { valor: 'ABREVIADO', label: 'Abreviado', ayuda: 'Balance, ECPN y memoria abreviados.' },
  { valor: 'NORMAL', label: 'Normal', ayuda: 'Para empresas que superan los límites del abreviado. Todavía sin XBRL.' },
];

function Estado({ status }: { status: string }) {
  const e = ESTADO[status] ?? { label: status, color: 'bg-slate-100 text-slate-700' };
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${e.color}`}>{e.label}</span>;
}

/** Aviso tras generar los libros: cuantos salen, cuales no lleva la app y cuales fallaron. */
function resumenLibros(r: ResultadoLibro[]): { tipo: 'ok' | 'error'; texto: string } {
  const nombre = (t: string) => NOMBRE_LIBRO[t] ?? t;
  const generados = r.filter((x) => x.status === 'GENERATED');
  const sinDatos = r.filter((x) => x.status === 'SIN_DATOS');
  const errores = r.filter((x) => x.status === 'ERROR');
  const partes = [`Libros generados: ${generados.length}.`];
  if (sinDatos.length) partes.push(`No los lleva la aplicación: ${sinDatos.map((x) => nombre(x.type)).join(', ')}.`);
  if (errores.length) partes.push(`Con error: ${errores.map((x) => `${nombre(x.type)} (${x.motivo ?? 'sin detalle'})`).join(', ')}.`);
  const avisos = Array.from(new Set(r.flatMap((x) => x.avisos ?? [])));
  partes.push(...avisos);
  return { tipo: errores.length ? 'error' : 'ok', texto: partes.join(' ') };
}

function fecha(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('es-ES');
}

/** Días que faltan hasta la fecha límite, contando desde hoy en España. */
function diasHasta(iso: string | null): number | null {
  if (!iso) return null;
  return diasEntre(hoyIso(), iso.slice(0, 10));
}

function Plazo({ titulo, fechaLimite, hecho, textoHecho = 'Hecho' }: { titulo: string; fechaLimite: string | null; hecho: boolean; textoHecho?: string }) {
  const dias = diasHasta(fechaLimite);
  let nota = 'Se calcula al cerrar el ejercicio';
  let color = 'text-slate-500';
  if (hecho) {
    nota = textoHecho;
    color = 'text-green-700';
  } else if (dias !== null) {
    nota = dias < 0 ? `Vencido hace ${-dias} días` : dias === 0 ? 'Vence hoy' : `Quedan ${dias} días`;
    color = dias < 0 ? 'text-red-700' : dias <= 30 ? 'text-amber-700' : 'text-slate-600';
  }
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-600">{titulo}</p>
      <p className="mt-1 text-xl font-semibold text-slate-900 tabular-nums">{fecha(fechaLimite)}</p>
      <p className={`mt-1 text-sm ${color}`}>{nota}</p>
    </div>
  );
}

/** ARI-08: fecha de formulación y de aprobación por la junta del ejercicio. */
function FechasCuentasForm({
  ejercicio,
  puedeEditar,
  ocupado,
  onGuardar,
}: {
  ejercicio: Ejercicio;
  puedeEditar: boolean;
  ocupado: boolean;
  onGuardar: (cuerpo: ReturnType<typeof cuerpoFechasCuentas>) => void;
}) {
  const [formulacion, setFormulacion] = useState(ejercicio.fechaFormulacion ?? '');
  const [aprobacion, setAprobacion] = useState(ejercicio.fechaAprobacionJunta ?? '');
  useEffect(() => {
    setFormulacion(ejercicio.fechaFormulacion ?? '');
    setAprobacion(ejercicio.fechaAprobacionJunta ?? '');
  }, [ejercicio.id, ejercicio.fechaFormulacion, ejercicio.fechaAprobacionJunta]);
  const cuerpo = cuerpoFechasCuentas(ejercicio, { fechaFormulacion: formulacion, fechaAprobacionJunta: aprobacion });
  const hayCambios = Object.keys(cuerpo).length > 0;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <p className="text-sm text-slate-600">Fechas de las cuentas anuales</p>
      <label className="mt-2 block text-sm text-slate-700">
        Formuladas por los administradores el
        <input
          type="date"
          value={formulacion}
          onChange={(e) => setFormulacion(e.target.value)}
          disabled={!puedeEditar || ocupado}
          className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
        />
      </label>
      <label className="mt-2 block text-sm text-slate-700">
        Aprobadas por la junta el
        <input
          type="date"
          value={aprobacion}
          onChange={(e) => setAprobacion(e.target.value)}
          disabled={!puedeEditar || ocupado}
          className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1 text-sm"
        />
      </label>
      {puedeEditar && (
        <button
          type="button"
          onClick={() => onGuardar(cuerpo)}
          disabled={!hayCambios || ocupado}
          className="mt-3 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {ocupado ? 'Guardando…' : 'Guardar fechas'}
        </button>
      )}
      <p className="mt-2 text-xs text-slate-500">Con la fecha de aprobación, el depósito vence un mes después.</p>
    </div>
  );
}

type Dialogo =
  | { tipo: 'presentarCuentas'; cuentas: Cuentas }
  | { tipo: 'resolucion'; cuentas: Cuentas }
  | { tipo: 'forzarLista'; cuentas: Cuentas }
  | { tipo: 'presentarExpediente'; expediente: Expediente }
  | { tipo: 'diligencia'; expediente: Expediente };

export default function RegistroMercantilPage() {
  const puedeEditar = tieneAlgunPermiso(getUser(), ['contabilidad:write']);
  // Solo el administrador de la empresa marca como lista un borrador con la memoria incompleta (ARI-05).
  const esAdmin = tieneAlgunPermiso(getUser(), ['admin:empresa']);

  const [ejercicios, setEjercicios] = useState<Ejercicio[]>([]);
  const [fyId, setFyId] = useState('');
  const [libros, setLibros] = useState<Libro[]>([]);
  const [expedientes, setExpedientes] = useState<Expediente[]>([]);
  const [cuentas, setCuentas] = useState<Cuentas[]>([]);
  const [modelo, setModelo] = useState('PYME');

  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error' | 'atencion'; texto: string; lineas?: string[] } | null>(null);
  const [ocupado, setOcupado] = useState('');
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  const [verMemoria, setVerMemoria] = useState(false);

  const ejercicio = useMemo(() => ejercicios.find((e) => e.id === fyId) ?? null, [ejercicios, fyId]);

  const cargarEjercicios = useCallback(async (seleccionar?: string) => {
    const lista = (await apiFetch<Ejercicio[]>(companyPath('/fiscal-years'))).sort((a, b) => b.label.localeCompare(a.label));
    setEjercicios(lista);
    setFyId((actual) => seleccionar ?? (lista.some((e) => e.id === actual) ? actual : ejercicioPorDefecto(lista)));
  }, []);

  const cargarDetalle = useCallback(async (id: string) => {
    if (!id) return;
    const [l, x, c] = await Promise.all([
      apiFetch<Libro[]>(`/fiscal-years/${id}/books`),
      apiFetch<Expediente[]>(`/fiscal-years/${id}/legalization-packages`),
      apiFetch<Cuentas[]>(`/fiscal-years/${id}/annual-accounts`),
    ]);
    setLibros(l);
    setExpedientes(x);
    setCuentas(c);
  }, []);

  useEffect(() => {
    cargarEjercicios()
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setCargando(false));
  }, [cargarEjercicios]);

  useEffect(() => {
    setLibros([]);
    setExpedientes([]);
    setCuentas([]);
    cargarDetalle(fyId).catch((e) => setError(errorMessage(e)));
  }, [fyId, cargarDetalle]);

  /**
   * Ejecuta una accion, recarga y muestra el resultado. `ok` es el texto fijo
   * o una funcion que lo construye con la respuesta (p. ej. libros con error).
   */
  const accion = async (
    clave: string,
    fn: () => Promise<unknown>,
    ok: string | ((r: unknown) => { tipo: 'ok' | 'error'; texto: string }),
  ) => {
    setOcupado(clave);
    setAviso(null);
    try {
      const r = await fn();
      await Promise.all([cargarEjercicios(fyId || undefined), cargarDetalle(fyId)]);
      setAviso(typeof ok === 'string' ? { tipo: 'ok', texto: ok } : ok(r));
    } catch (e) {
      setAviso({ tipo: 'error', texto: errorMessage(e) });
    } finally {
      setOcupado('');
    }
  };

  const crearEjercicio = async (anio: string) => {
    setOcupado('crear');
    setAviso(null);
    try {
      const fy = await apiFetch<Ejercicio>(companyPath('/fiscal-years'), {
        method: 'POST',
        body: JSON.stringify({ anio: Number(anio) }),
      });
      refrescarAniosEmpresa();
      await cargarEjercicios(fy.id);
      setAviso({ tipo: 'ok', texto: `Ejercicio ${anio} creado.` });
    } catch (e) {
      setAviso({ tipo: 'error', texto: errorMessage(e) });
    } finally {
      setOcupado('');
    }
  };

  const generarLibros = () => {
    const tipos = libros.length ? libros.map((l) => l.type) : ['DIARIO', 'INVENTARIOS_CUENTAS_ANUALES'];
    return accion(
      'libros',
      () => apiFetch<ResultadoLibro[]>(`/fiscal-years/${fyId}/books/generate`, { method: 'POST', body: JSON.stringify({ tipos }) }),
      (r) => resumenLibros(Array.isArray(r) ? (r as ResultadoLibro[]) : []),
    );
  };

  const crearExpediente = () =>
    accion(
      'expediente',
      () => apiFetch(`/fiscal-years/${fyId}/legalization-package`, { method: 'POST', body: '{}' }),
      'ZIP con los libros en PDF preparado. No es el fichero de envío al Registro: carga cada PDF en el programa de legalización de libros de los Registradores, que genera la solicitud, y presenta desde allí con tu certificado.',
    );

  // No usa accion(): el aviso depende de la respuesta (bloqueos y avisos del servidor).
  const generarCuentas = async () => {
    setOcupado('cuentas');
    setAviso(null);
    try {
      const r = await apiFetch<ResultadoCuentas>(`/fiscal-years/${fyId}/annual-accounts/generate`, {
        method: 'POST',
        body: JSON.stringify({ modelo }),
      });
      await Promise.all([cargarEjercicios(fyId || undefined), cargarDetalle(fyId)]);
      const bloqueos = r.bloqueos ?? [];
      const avisos = r.avisos ?? r.avisosXbrl ?? [];
      if (bloqueos.length) {
        setAviso({ tipo: 'atencion', texto: `Versión v${r.version} generada como BORRADOR. Antes de presentarla:`, lineas: [...bloqueos, ...avisos] });
      } else if (avisos.length) {
        setAviso({ tipo: 'atencion', texto: `Versión v${r.version} lista para presentar, con avisos:`, lineas: avisos });
      } else {
        setAviso({ tipo: 'ok', texto: `Versión v${r.version} lista para presentar.` });
      }
    } catch (e) {
      setAviso({ tipo: 'error', texto: errorMessage(e) });
    } finally {
      setOcupado('');
    }
  };

  // ARI-08: los avisos de plazo (3 y 6 meses) no impiden guardar.
  const guardarFechasCuentas = async (cuerpo: ReturnType<typeof cuerpoFechasCuentas>) => {
    setOcupado('fechasCuentas');
    setAviso(null);
    try {
      const r = await apiFetch<{ avisos?: string[] }>(`/fiscal-years/${fyId}/fechas-cuentas`, { method: 'PUT', body: JSON.stringify(cuerpo) });
      await cargarEjercicios(fyId || undefined);
      const avisos = r.avisos ?? [];
      setAviso(avisos.length ? { tipo: 'atencion', texto: 'Fechas guardadas, con avisos:', lineas: avisos } : { tipo: 'ok', texto: 'Fechas guardadas.' });
    } catch (e) {
      setAviso({ tipo: 'error', texto: errorMessage(e) });
    } finally {
      setOcupado('');
    }
  };

  const descargar = (clave: string, ruta: string, nombre: string) =>
    accion(clave, () => apiDownload(ruta, nombre), 'Descarga iniciada.');

  if (cargando) {
    return <p className="py-24 text-center text-slate-600">Cargando Registro Mercantil...</p>;
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
        No se ha podido cargar el Registro Mercantil: {error}
      </div>
    );
  }

  const cerrado = ejercicio?.estado === 'CLOSED';
  const librosGenerados = libros.filter((l) => l.filePath).length;
  // Los OBSOLETO (de antes de deshacer el cierre) no entran en el ZIP hasta regenerarlos.
  const librosEmpaquetables = libros.filter((l) => l.filePath && (l.status === 'GENERATED' || l.status === 'PACKAGE_READY')).length;
  const legalizado = expedientes.some((x) => x.status === 'ACCEPTED');
  const depositado = cuentas.some((c) => c.status === 'APROBADO');
  // Años que se pueden crear: del siguiente a dos atrás (en hora de España).
  const anioActual = anioEspana();
  const aniosLibres = [anioActual + 1, anioActual, anioActual - 1, anioActual - 2].map(String).filter((a) => !ejercicios.some((e) => e.label === a));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold text-slate-900">Registro Mercantil</h1>
            <Tooltip text="Tras cerrar el ejercicio: legaliza los libros (4 meses desde el cierre) y deposita las cuentas anuales (1 mes desde su aprobación por la junta, y como tarde 7 meses desde el cierre)." />
          </div>
          <p className="mt-2 text-slate-600">Legalización de libros y depósito de cuentas anuales.</p>
        </div>
        {ejercicios.length > 0 && (
          <div>
            <label htmlFor="ejercicio" className="block text-sm font-medium text-slate-700">Ejercicio</label>
            <select
              id="ejercicio"
              value={fyId}
              onChange={(e) => setFyId(e.target.value)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {ejercicios.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label} {e.estado === 'CLOSED' ? '(cerrado)' : '(abierto)'}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {aviso && (
        <div
          role={aviso.tipo === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-4 rounded-lg border px-4 py-3 text-sm ${
            aviso.tipo === 'ok'
              ? 'border-green-200 bg-green-50 text-green-800'
              : aviso.tipo === 'atencion'
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <div>
            {aviso.texto}
            {aviso.lineas && aviso.lineas.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {aviso.lineas.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            )}
          </div>
          <button onClick={() => setAviso(null)} aria-label="Cerrar aviso"><X size={16} /></button>
        </div>
      )}

      {!ejercicio ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <CalendarCheck size={32} className="mx-auto text-slate-400" />
          <p className="mt-3 text-slate-700">Todavía no hay ningún ejercicio contable.</p>
          {puedeEditar ? (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {aniosLibres.map((a) => (
                <button
                  key={a}
                  onClick={() => crearEjercicio(a)}
                  disabled={ocupado === 'crear'}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Crear ejercicio {a}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Pide a un contable de la empresa que lo cree.</p>
          )}
        </div>
      ) : (
        <>
          {/* Estado y plazos */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-sm text-slate-600">Ejercicio {ejercicio.label}</p>
              <p className="mt-1 flex items-center gap-2 text-xl font-semibold text-slate-900">
                {cerrado && <Lock size={18} />}
                {cerrado ? 'Cerrado' : 'Abierto'}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {cerrado ? `Cierre: ${fecha(ejercicio.closingDate)}` : `Del ${fecha(ejercicio.fechaInicio)} al ${fecha(ejercicio.fechaFin)}`}
              </p>
              {/* El cierre (regularizacion, cierre y apertura del siguiente) se hace en su pantalla. */}
              <Link
                href={enlaceCierre(ejercicio.label)}
                className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700"
              >
                {cerrado ? 'Ver o deshacer el cierre' : 'Cerrar en Cierre y traspaso de saldos'} <ArrowRight size={14} />
              </Link>
            </div>
            <Plazo titulo="Legalización de libros" fechaLimite={ejercicio.legalizationDeadline} hecho={legalizado} />
            <Plazo titulo={tituloDeposito(ejercicio.fechaAprobacionJunta)} fechaLimite={ejercicio.accountsDepositDeadline} hecho={depositado} />
          </section>

          {/* ARI-08: formulación (cierre + 3 meses) y aprobación por la junta (cierre + 6 meses) */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Plazo
              titulo="Formulación de las cuentas (3 meses desde el cierre)"
              fechaLimite={ejercicio.formulationDeadline}
              hecho={!!ejercicio.fechaFormulacion}
              textoHecho={`Formuladas el ${fecha(ejercicio.fechaFormulacion)}`}
            />
            <Plazo
              titulo="Aprobación por la junta (6 meses desde el cierre)"
              fechaLimite={ejercicio.approvalDeadline}
              hecho={!!ejercicio.fechaAprobacionJunta}
              textoHecho={`Aprobadas el ${fecha(ejercicio.fechaAprobacionJunta)}`}
            />
            <FechasCuentasForm
              ejercicio={ejercicio}
              puedeEditar={puedeEditar}
              ocupado={ocupado === 'fechasCuentas'}
              onGuardar={guardarFechasCuentas}
            />
          </section>

          {/* 1. Legalizacion de libros */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <Books size={20} className="text-slate-500" />
                <h2 className="text-lg font-semibold text-slate-900">1. Legalización de libros</h2>
              </div>
              {puedeEditar && (
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={generarLibros}
                    disabled={!cerrado || ocupado === 'libros'}
                    title={cerrado ? undefined : 'Cierra el ejercicio antes de generar los libros'}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {ocupado === 'libros' ? 'Generando...' : librosGenerados ? 'Regenerar libros' : 'Generar libros'}
                  </button>
                  <button
                    onClick={crearExpediente}
                    disabled={!librosEmpaquetables || ocupado === 'expediente'}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {ocupado === 'expediente' ? 'Preparando...' : 'Preparar ZIP de libros'}
                  </button>
                </div>
              )}
            </header>
            <p className="px-5 pt-4 text-sm text-slate-600">
              La aplicación genera los libros en PDF. La legalización se presenta con el programa de los Registradores:
              carga allí los PDF, firma y envía. Después anota aquí la presentación y sube la diligencia.
            </p>
            {!cerrado && (
              <p className="px-5 pt-4 text-sm text-slate-600">
                Los libros se generan cuando el ejercicio está cerrado. El cierre se hace en{' '}
                <Link href={enlaceCierre(ejercicio.label)} className="font-medium text-blue-600 underline">
                  Cierre y traspaso de saldos
                </Link>
                : regulariza, cierra el año, abre el siguiente y bloquea los asientos de ese año.
              </p>
            )}
            <ul className="divide-y divide-slate-100">
              {libros.length === 0 ? (
                <li className="px-5 py-4 text-sm text-slate-500">Sin libros todavía.</li>
              ) : (
                libros.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                    <FilePdf size={18} className="text-slate-400" />
                    <span className="flex-1 text-sm text-slate-800">{NOMBRE_LIBRO[l.type] ?? l.type}</span>
                    {l.hash && (
                      <span className="font-mono text-xs text-slate-500" title={l.hash}>
                        SHA-256 {l.hash.slice(0, 12)}…
                      </span>
                    )}
                    <Estado status={l.status} />
                    {l.filePath && (
                      <button
                        onClick={() => descargar(`libro-${l.id}`, `/books/${l.id}/download`, `libro-${l.type.toLowerCase()}-${ejercicio.label}.pdf`)}
                        className="flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700"
                      >
                        <DownloadSimple size={16} /> PDF
                      </button>
                    )}
                  </li>
                ))
              )}
            </ul>
            {expedientes.length > 0 && (
              <div className="border-t border-slate-200 px-5 py-4">
                <h3 className="mb-2 text-sm font-semibold text-slate-700">Seguimiento de la legalización</h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="text-left text-slate-500">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Preparado</th>
                        <th className="py-2 pr-4 font-medium">Estado</th>
                        <th className="py-2 pr-4 font-medium">Nº de entrada</th>
                        <th className="py-2 pr-4 font-medium">Presentado</th>
                        <th className="py-2 font-medium"><span className="sr-only">Acciones</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {expedientes.map((x) => (
                        <tr key={x.id}>
                          <td className="py-2 pr-4 tabular-nums">{fecha(x.createdAt)}</td>
                          <td className="py-2 pr-4"><Estado status={x.status} /></td>
                          <td className="py-2 pr-4 font-mono">{x.registryEntryNumber ?? '—'}</td>
                          <td className="py-2 pr-4 tabular-nums">{fecha(x.filedAt)}</td>
                          <td className="py-2">
                            <div className="flex flex-wrap justify-end gap-3">
                              <button
                                onClick={() => descargar(`exp-${x.id}`, `/legalization-packages/${x.id}/download`, `expediente-legalizacion-${ejercicio.label}.zip`)}
                                className="flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700"
                              >
                                <FileArchive size={16} /> ZIP
                              </button>
                              {puedeEditar && x.status === 'CREATED' && (
                                <button onClick={() => setDialogo({ tipo: 'presentarExpediente', expediente: x })} className="font-medium text-slate-700 hover:text-slate-900">
                                  Anotar presentación
                                </button>
                              )}
                              {puedeEditar && x.status === 'FILED' && (
                                <button onClick={() => setDialogo({ tipo: 'diligencia', expediente: x })} className="flex items-center gap-1 font-medium text-slate-700 hover:text-slate-900">
                                  <UploadSimple size={16} /> Subir diligencia
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* 2. Deposito de cuentas anuales */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <Stamp size={20} className="text-slate-500" />
                <h2 className="text-lg font-semibold text-slate-900">2. Depósito de cuentas anuales</h2>
              </div>
              {puedeEditar && (
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="modelo" className="text-sm text-slate-600">Modelo</label>
                  <select
                    id="modelo"
                    value={modelo}
                    onChange={(e) => setModelo(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                    title={MODELOS.find((m) => m.valor === modelo)?.ayuda}
                  >
                    {MODELOS.map((m) => (
                      <option key={m.valor} value={m.valor}>{m.label}</option>
                    ))}
                  </select>
                  <button
                    onClick={generarCuentas}
                    disabled={ocupado === 'cuentas'}
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {ocupado === 'cuentas' ? 'Generando...' : cuentas.length ? 'Generar nueva versión' : 'Generar cuentas anuales'}
                  </button>
                </div>
              )}
            </header>
            <p className="px-5 pt-4 text-sm text-slate-600">
              Balance, cuenta de pérdidas y ganancias, estado de cambios en el patrimonio neto, estado de flujos de efectivo y memoria, a partir de los asientos contabilizados. Completa antes los datos para la memoria (apartado 3).
              {!cerrado && ' Puedes generar un borrador antes de cerrar para revisarlo.'} El fichero XBRL se importa en el programa D2 del Colegio de Registradores; allí se completan la hoja de identificación y la certificación, se firma y se envía.
            </p>
            <div className="overflow-x-auto px-5 py-4">
              {cuentas.length === 0 ? (
                <p className="text-sm text-slate-500">Todavía no se han generado.</p>
              ) : (
                <table className="w-full min-w-[720px] text-sm">
                  <caption className="sr-only">Historial de versiones y presentaciones de las cuentas anuales</caption>
                  <thead className="text-left text-slate-500">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Versión</th>
                      <th className="py-2 pr-4 font-medium">Modelo</th>
                      <th className="py-2 pr-4 font-medium">Generada</th>
                      <th className="py-2 pr-4 font-medium">Estado</th>
                      <th className="py-2 pr-4 font-medium">Nº de entrada</th>
                      <th className="py-2 pr-4 font-medium">Presentada</th>
                      <th className="py-2 font-medium"><span className="sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cuentas.map((c) => (
                      <tr key={c.id} className={c.isLatestVersion ? '' : 'text-slate-500'}>
                        <td className="py-2 pr-4 tabular-nums">
                          v{c.version}
                          {c.isLatestVersion && <span className="ml-2 text-xs text-slate-500">(última)</span>}
                        </td>
                        <td className="py-2 pr-4">{MODELOS.find((m) => m.valor === c.modelo)?.label ?? c.modelo}</td>
                        <td className="py-2 pr-4 tabular-nums">{fecha(c.createdAt)}</td>
                        <td className="py-2 pr-4">
                          <Estado status={c.status} />
                          {c.dataJson?.bloqueos && c.dataJson.bloqueos.length > 0 && (
                            <details className="mt-1 text-xs text-slate-600">
                              <summary className="cursor-pointer">Por qué es borrador</summary>
                              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                                {c.dataJson.bloqueos.map((b, i) => (
                                  <li key={i}>{b}</li>
                                ))}
                              </ul>
                            </details>
                          )}
                          {c.dataJson?.forzadaLista && (
                            <p className="mt-1 max-w-xs text-xs text-amber-700">
                              Marcada como lista por el administrador el {fecha(c.dataJson.forzadaLista.fecha)}, con la memoria sin comprobar.
                            </p>
                          )}
                          {/* Versiones generadas antes de las comprobaciones (sin bloqueos guardados). */}
                          {c.status === 'READY' &&
                            c.dataJson?.estados &&
                            c.dataJson.bloqueos === undefined &&
                            ((c.dataJson?.estados?.balance?.descuadre ?? 0) !== 0 || !c.dataJson?.estados?.sociedad?.nif) && (
                              <p className="mt-1 max-w-xs text-xs text-amber-700">
                                Generada sin comprobaciones: el balance no cuadra o falta el NIF. Genera una versión nueva.
                              </p>
                            )}
                        </td>
                        <td className="py-2 pr-4 font-mono">{c.registryEntryNumber ?? '—'}</td>
                        <td className="py-2 pr-4 tabular-nums">{fecha(c.filedAt)}</td>
                        <td className="py-2">
                          <div className="flex flex-wrap justify-end gap-3">
                            <button
                              onClick={() => descargar(`cuentas-${c.id}`, `/annual-accounts/${c.id}/download`, `cuentas-anuales-${ejercicio.label}-v${c.version}.pdf`)}
                              className="flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700"
                            >
                              <DownloadSimple size={16} /> PDF
                            </button>
                            {puedeDescargarXbrl(c) && (
                              <button
                                onClick={() => descargar(`xbrl-${c.id}`, `/annual-accounts/${c.id}/xbrl`, `cuentas-anuales-${ejercicio.label}-v${c.version}.xbrl`)}
                                className="flex items-center gap-1 font-medium text-blue-600 hover:text-blue-700"
                                title="Balance y cuenta de pérdidas y ganancias en XBRL (taxonomía PGC2007) para importar en el programa D2 del Registro"
                              >
                                <DownloadSimple size={16} /> XBRL
                              </button>
                            )}
                            {/* D11: el XBRL de un borrador no se descarga. */}
                            {xbrlPendienteDeLista(c) && (
                              <span className="text-slate-500" title="El fichero XBRL es el que se importa en el programa del Registro: se descarga cuando las cuentas estén listas para presentar.">
                                XBRL: cuando estén listas
                              </span>
                            )}
                            {c.dataJson?.xbrlNoGenerado && (
                              <span className="text-slate-500" title={c.dataJson.xbrlNoGenerado}>XBRL no disponible</span>
                            )}
                            {/* Solo se presenta la ultima version; las anteriores quedan como historial. */}
                            {puedeEditar && c.isLatestVersion && (c.status === 'READY' || c.status === 'DEFECTOS') && (
                              <button onClick={() => setDialogo({ tipo: 'presentarCuentas', cuentas: c })} className="font-medium text-slate-700 hover:text-slate-900">
                                {c.status === 'DEFECTOS' ? 'Anotar subsanación' : 'Anotar presentación'}
                              </button>
                            )}
                            {puedeForzarLista(c, esAdmin) && (
                              <button onClick={() => setDialogo({ tipo: 'forzarLista', cuentas: c })} className="font-medium text-slate-700 hover:text-slate-900">
                                Marcar como lista
                              </button>
                            )}
                            {puedeEditar && c.status === 'FILED' && (
                              <button onClick={() => setDialogo({ tipo: 'resolucion', cuentas: c })} className="font-medium text-slate-700 hover:text-slate-900">
                                Anotar resolución
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          {/* 3. Datos de la memoria */}
          <section className="rounded-lg border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setVerMemoria((v) => !v)}
              aria-expanded={verMemoria}
              className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
            >
              <span className="flex items-center gap-2">
                <NotePencil size={20} className="text-slate-500" />
                <span className="text-lg font-semibold text-slate-900">3. Datos para la memoria</span>
              </span>
              {verMemoria ? <CaretUp size={18} /> : <CaretDown size={18} />}
            </button>
            {verMemoria && (
              <div className="border-t border-slate-200">
                <DatosMemoria fyId={ejercicio.id} ejercicio={ejercicio.label} puedeEditar={puedeEditar} />
              </div>
            )}
          </section>
        </>
      )}

      {dialogo && (
        <DialogoRegistro
          dialogo={dialogo}
          onCerrar={() => setDialogo(null)}
          onEnviar={(fn, ok) => accion('dialogo', fn, ok).then(() => setDialogo(null))}
          ocupado={ocupado === 'dialogo'}
        />
      )}
    </div>
  );
}

function DialogoRegistro({
  dialogo,
  onCerrar,
  onEnviar,
  ocupado,
}: {
  dialogo: Dialogo;
  onCerrar: () => void;
  onEnviar: (fn: () => Promise<unknown>, ok: string) => void;
  ocupado: boolean;
}) {
  const [entrada, setEntrada] = useState('');
  const [csv, setCsv] = useState('');
  const [fechaPresentacion, setFechaPresentacion] = useState(hoyIso());
  const [resolucion, setResolucion] = useState('APROBADO');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [falta, setFalta] = useState('');
  const [asumo, setAsumo] = useState(false);
  const [motivo, setMotivo] = useState('');

  const titulo = {
    presentarCuentas: 'Anotar presentación de las cuentas',
    resolucion: 'Anotar resolución del Registro',
    forzarLista: 'Marcar las cuentas como listas para presentar',
    presentarExpediente: 'Anotar presentación del expediente',
    diligencia: 'Subir diligencia de legalización',
  }[dialogo.tipo];

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    setFalta('');
    if (dialogo.tipo === 'presentarCuentas') {
      if (!entrada.trim()) return setFalta('Escribe el número de entrada del justificante.');
      onEnviar(
        () =>
          apiFetch(`/annual-accounts/${dialogo.cuentas.id}/filing`, {
            method: 'POST',
            body: JSON.stringify({ registryEntryNumber: entrada.trim(), csv: csv.trim() || undefined, filedAt: fechaPresentacion }),
          }),
        'Presentación anotada.',
      );
    } else if (dialogo.tipo === 'resolucion') {
      onEnviar(
        () => apiFetch(`/annual-accounts/${dialogo.cuentas.id}/resolution`, { method: 'POST', body: JSON.stringify({ status: resolucion }) }),
        'Resolución anotada.',
      );
    } else if (dialogo.tipo === 'forzarLista') {
      const sinMotivo = faltaMotivoForzar(dialogo.cuentas, motivo);
      if (sinMotivo) return setFalta(sinMotivo);
      if (!asumo) return setFalta('Marca la casilla para confirmar que asumes la revisión de la memoria.');
      onEnviar(
        () => apiFetch(`/annual-accounts/${dialogo.cuentas.id}/forzar-lista`, { method: 'POST', body: JSON.stringify(cuerpoForzarLista(motivo)) }),
        `Versión v${dialogo.cuentas.version} marcada como lista para presentar.`,
      );
    } else if (dialogo.tipo === 'presentarExpediente') {
      if (!entrada.trim()) return setFalta('Escribe el número de entrada del justificante.');
      onEnviar(
        () =>
          apiFetch(`/legalization-packages/${dialogo.expediente.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'FILED', registryEntryNumber: entrada.trim(), csvJustificante: csv.trim() || undefined, filedAt: fechaPresentacion }),
          }),
        'Presentación anotada.',
      );
    } else {
      if (!archivo) return setFalta('Elige el PDF de la diligencia.');
      const muyGrande = errorTamanoSubida(archivo);
      if (muyGrande) return setFalta(muyGrande);
      const datos = new FormData();
      datos.append('archivo', archivo);
      onEnviar(
        () => apiFetch(`/legalization-packages/${dialogo.expediente.id}/diligence`, { method: 'POST', body: datos }),
        'Diligencia guardada: libros legalizados.',
      );
    }
  };

  const conDatosPresentacion = dialogo.tipo === 'presentarCuentas' || dialogo.tipo === 'presentarExpediente';
  const entradaRef = useFocoAlAbrir<HTMLInputElement>(conDatosPresentacion);
  const campo = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" role="dialog" aria-modal="true" aria-labelledby="dialogo-titulo">
      <form onSubmit={enviar} className="mx-4 w-full max-w-md space-y-4 rounded-lg bg-white p-6 shadow-lg">
        <div className="flex items-center justify-between">
          <h2 id="dialogo-titulo" className="text-lg font-semibold text-slate-900">{titulo}</h2>
          <button type="button" onClick={onCerrar} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Cerrar"><X size={20} /></button>
        </div>

        {conDatosPresentacion && (
          <>
            <p className="text-sm text-slate-600">Datos del justificante que te da sede.registradores.org al presentar.</p>
            <div>
              <label htmlFor="d-entrada" className="block text-sm font-medium text-slate-700">Número de entrada</label>
              <input ref={entradaRef} id="d-entrada" value={entrada} onChange={(e) => setEntrada(e.target.value)} className={`${campo} font-mono`} />
            </div>
            <div>
              <label htmlFor="d-csv" className="block text-sm font-medium text-slate-700">CSV del justificante <span className="font-normal text-slate-500">(opcional)</span></label>
              <input id="d-csv" value={csv} onChange={(e) => setCsv(e.target.value)} className={`${campo} font-mono`} />
            </div>
            <div>
              <label htmlFor="d-fecha" className="block text-sm font-medium text-slate-700">Fecha de presentación</label>
              <input id="d-fecha" type="date" value={fechaPresentacion} onChange={(e) => setFechaPresentacion(e.target.value)} className={campo} />
            </div>
          </>
        )}

        {dialogo.tipo === 'resolucion' && (
          <fieldset className="space-y-2">
            <legend className="text-sm text-slate-600">¿Qué ha resuelto el Registro?</legend>
            {[
              ['APROBADO', 'Depositadas', 'Las cuentas quedan depositadas.'],
              ['DEFECTOS', 'Con defectos', 'Hay que subsanar y volver a presentar.'],
              ['RECHAZADO', 'Rechazadas', 'No admite subsanación.'],
            ].map(([valor, label, ayuda]) => (
              <label key={valor} className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm">
                <input type="radio" name="resolucion" value={valor} checked={resolucion === valor} onChange={() => setResolucion(valor)} className="mt-0.5" />
                <span className="font-medium text-slate-800">
                  {label}
                  <span className="font-normal block text-slate-500">{ayuda}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {dialogo.tipo === 'forzarLista' && (
          <div className="space-y-3 text-sm">
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800">{TEXTO_CONFIRMAR_FORZAR}</p>
            {(dialogo.cuentas.dataJson?.bloqueos ?? []).length > 0 && (
              <div>
                <p className="text-slate-600">Lo que la aplicación ve pendiente:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-600">
                  {(dialogo.cuentas.dataJson?.bloqueos ?? []).map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
            )}
            {memoriaIncompleta(dialogo.cuentas) && (
              <div>
                <label htmlFor="d-motivo" className="block font-medium text-slate-700">Por qué das por buena la memoria así</label>
                <textarea
                  id="d-motivo"
                  rows={3}
                  maxLength={MOTIVO_FORZAR_MAX}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  aria-describedby="d-motivo-ayuda"
                  className={campo}
                />
                <p id="d-motivo-ayuda" className="mt-1 text-xs text-slate-500">
                  Entre 10 y 500 caracteres. Por ejemplo: «La sociedad no tiene trabajadores, ese dato no aplica».
                </p>
              </div>
            )}
            <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
              <input type="checkbox" checked={asumo} onChange={(e) => setAsumo(e.target.checked)} className="mt-0.5" />
              <span className="text-slate-800">He revisado la memoria y asumo que está completa.</span>
            </label>
          </div>
        )}

        {dialogo.tipo === 'diligencia' && (
          <div>
            <label htmlFor="d-archivo" className="block text-sm font-medium text-slate-700">PDF de la diligencia</label>
            <input id="d-archivo" type="file" accept="application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" />
            <p className="mt-1 text-xs text-slate-500">El expediente quedará como legalizado.</p>
          </div>
        )}

        {falta && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{falta}</p>}

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={onCerrar} disabled={ocupado} className="flex-1 rounded-lg bg-slate-100 px-4 py-2 font-medium text-slate-700 hover:bg-slate-200">
            Cancelar
          </button>
          <button type="submit" disabled={ocupado} className="flex-1 rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {ocupado ? 'Guardando...' : dialogo.tipo === 'forzarLista' ? 'Marcar como lista' : 'Guardar'}
          </button>
        </div>
      </form>
    </div>
  );
}
