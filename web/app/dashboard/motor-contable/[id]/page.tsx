'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle, Clock, PencilSimple, Prohibit, WarningCircle, type Icon as IconoPhosphor } from '@phosphor-icons/react';
import { ApiError, apiFetch, companyPath, errorMessage } from '@/lib/api';
import { getUser, tieneAlgunPermiso } from '@/lib/auth';
import { formatoImporte } from '@/lib/moneda';
import { conflictoGasto, enlaceRecibidaTarde, fechaCorta, type Rectificar303, textoPeriodoModelo } from '@/lib/compras';
import { ConfirmationModal } from '@/components/dashboard/ConfirmationModal';
import { leerTrasGuardar } from '@/components/contabilidad/FormularioAsiento';

interface JournalEntryLine {
  id: string;
  accountCode: string;
  accountName?: string;
  descripcion?: string;
  debe: number | string;
  haber: number | string;
  referencia?: string | null;
}

interface JournalEntry {
  id: string;
  numeroAsiento: string;
  fecha: string;
  descripcion: string;
  origen: string;
  estado: string;
  invoiceId?: string | null;
  invoiceType?: string | null;
  lineas?: JournalEntryLine[];
}

/** GET /accounting/journal-entries/:id responde { asiento, lineas, factura, validaciones, ... } sin sobre data. */
interface DetalleAsiento {
  asiento?: JournalEntry;
  lineas?: JournalEntryLine[];
  data?: JournalEntry;
  permitidoAprobar?: boolean;
  validaciones?: { errores?: string[] };
  esManual?: boolean;
  permitidoEditar?: boolean;
  permitidoAnular?: boolean;
  /** En un asiento manual anulado con contraasiento (invoiceType MANUAL_ANULADO): el contraasiento. */
  anuladoPor?: { id: string; numeroAsiento: string } | null;
}

/** POST /accounting/journal-entries/:id/anular */
interface RespuestaAnular {
  revertido: string | null;
  contraasiento: { id: string; numero: string } | null;
}

/** Motivos del servidor cuando la fecha cae en un periodo que no esta abierto. */
const MOTIVOS_PERIODO = ['periodo_bloqueado', 'periodo_cerrado', 'ejercicio_cerrado'];
const motivoDelError = (e: unknown) => {
  const d = e instanceof ApiError ? e.detalles : undefined;
  const m = d && typeof d === 'object' ? (d as { motivo?: unknown }).motivo : undefined;
  return typeof m === 'string' ? m : undefined;
};

const ESTADO_CONFIG: Record<string, { color: string; label: string; icon: IconoPhosphor }> = {
  DRAFT: { color: 'bg-amber-50 text-amber-800 border-amber-200', label: 'Borrador', icon: Clock },
  PENDING_REVIEW: { color: 'bg-yellow-50 text-yellow-700 border-yellow-200', label: 'Pendiente de revisar', icon: Clock },
  POSTED: { color: 'bg-green-50 text-green-700 border-green-200', label: 'En firme', icon: CheckCircle },
  REVERSED: { color: 'bg-red-50 text-red-700 border-red-200', label: 'Anulado', icon: WarningCircle },
  // Asiento de 2026 hecho en la app y retirado al traer la contabilidad de la gestoría.
  SUSTITUIDO: { color: 'bg-slate-100 text-slate-700 border-slate-200', label: 'Retirado (2026 lo lleva la gestoría)', icon: WarningCircle },
};

const ORIGEN: Record<string, string> = {
  FACTURA_INGRESO: 'Factura de venta',
  FACTURA_GASTO: 'Factura de gasto',
  TESORERIA: 'Tesorería',
  AJUSTE_MANUAL: 'Asiento manual',
  APERTURA: 'Apertura',
  APERTURA_AJUSTE: 'Ajuste de la apertura',
  AMORTIZACION: 'Amortización',
  NOMINA: 'Nómina',
  NOMINA_PAGO: 'Pago de nóminas',
  HISTORICO: 'Diario de la gestoría',
  HISTORICO_APERTURA: 'Apertura de la gestoría',
  HISTORICO_REGULARIZACION: 'Regularización de la gestoría',
  HISTORICO_CIERRE: 'Cierre de la gestoría',
};

const num = (v: unknown) => Number(v) || 0;
/** La fecha llega como ISO (DateTime): se toma el dia tal cual, sin pasar por la hora local. */
const fecha = (iso: string) => fechaCorta(String(iso ?? '').slice(0, 10)) || '—';

export default function AsientoDetailPage() {
  const params = useParams();
  const asientoId = params.id as string;

  const user = getUser();
  const puedeAprobar = tieneAlgunPermiso(user, ['contabilidad:write']);

  const [asiento, setAsiento] = useState<JournalEntry | null>(null);
  const [lineas, setLineas] = useState<JournalEntryLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noExiste, setNoExiste] = useState(false);
  const [approving, setApproving] = useState(false);
  const [aviso, setAviso] = useState('');
  // Al aprobar el borrador de un gasto de un trimestre presentado: la factura que hay que corregir.
  const [facturaRecibidaTarde, setFacturaRecibidaTarde] = useState<string | null>(null);
  // Abono que reduce el IVA de un 303 ya presentado: se aprueba si se confirma.
  const [rectificar303, setRectificar303] = useState<Rectificar303 | null>(null);
  const [permisos, setPermisos] = useState({ editar: false, anular: false });
  // Motivos del servidor cuando un borrador no se puede aprobar (amortización sin cálculo en vigor, D13).
  const [noAprobable, setNoAprobable] = useState<string[] | null>(null);
  const [anuladoPor, setAnuladoPor] = useState<{ id: string; numeroAsiento: string } | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  // Enlace al contraasiento tras anular desde esta pantalla.
  const [contraasiento, setContraasiento] = useState<{ id: string; numero: string } | null>(null);
  const [anular, setAnular] = useState({ abierto: false, cargando: false, pedirFecha: false, fecha: '', motivo: '', error: '' });

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      const r = await apiFetch<DetalleAsiento & Partial<JournalEntry>>(companyPath(`/accounting/journal-entries/${encodeURIComponent(asientoId)}`));
      // Antes se leia data.data || data y el asiento quedaba sin estado: la pantalla se rompia.
      const a = (r.asiento ?? r.data ?? r) as JournalEntry;
      setAsiento(a);
      setLineas(r.lineas ?? a.lineas ?? []);
      setPermisos({ editar: r.permitidoEditar === true, anular: r.permitidoAnular === true });
      setNoAprobable(r.permitidoAprobar === false ? (r.validaciones?.errores ?? []) : null);
      setAnuladoPor(r.anuladoPor ?? null);
      setError('');
      setNoExiste(false);
    } catch (err) {
      setError(errorMessage(err));
      setNoExiste(err instanceof ApiError && err.status === 404);
    } finally {
      setLoading(false);
    }
  }, [asientoId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Al llegar desde el alta o la edicion: avisos del servidor y, si no se pudo contabilizar, el motivo.
  useEffect(() => {
    const t = leerTrasGuardar(asientoId);
    if (!t) return;
    if (t.mensaje) setAviso(t.mensaje);
    setAvisos(t.avisos ?? []);
    if (t.errorAprobar) setError(`El borrador está guardado, pero no se ha podido contabilizar. Motivo: ${t.errorAprobar}`);
  }, [asientoId]);

  const cerrarAnular = () => setAnular({ abierto: false, cargando: false, pedirFecha: false, fecha: '', motivo: '', error: '' });

  const handleAnular = async () => {
    // MC-07: el servidor exige el motivo de la anulación.
    if (!anular.motivo.trim()) {
      setAnular((s) => ({ ...s, error: 'Indica el motivo de la anulación.' }));
      return;
    }
    if (anular.pedirFecha && !anular.fecha) {
      setAnular((s) => ({ ...s, error: 'Elige la fecha del contraasiento.' }));
      return;
    }
    setAnular((s) => ({ ...s, cargando: true, error: '' }));
    try {
      const r = await apiFetch<RespuestaAnular>(companyPath(`/accounting/journal-entries/${encodeURIComponent(asientoId)}/anular`), {
        method: 'POST',
        body: JSON.stringify({
          ...(anular.pedirFecha ? { fecha: anular.fecha } : {}),
          motivo: anular.motivo.trim(),
        }),
      });
      cerrarAnular();
      setError('');
      setAvisos([]);
      setContraasiento(r.contraasiento);
      setAviso(r.contraasiento ? `Anulado con el asiento ${r.contraasiento.numero}.` : 'Asiento anulado.');
      await cargar();
    } catch (err) {
      const motivo = motivoDelError(err);
      if (err instanceof ApiError && err.status === 400 && motivo && MOTIVOS_PERIODO.includes(motivo)) {
        // El periodo del asiento (y hoy) no está abierto: se pide una fecha para el contraasiento y se repite.
        setAnular((s) => ({ ...s, cargando: false, pedirFecha: true, error: errorMessage(err) }));
        return;
      }
      setAnular((s) => ({ ...s, cargando: false, error: errorMessage(err) }));
    }
  };

  const handleApprove = async (confirmaRectificar303 = false) => {
    if (!confirmaRectificar303 && !confirm('¿Aprobar este asiento? Quedará en firme.')) return;
    try {
      setApproving(true);
      setError('');
      setRectificar303(null);
      await apiFetch(companyPath(`/accounting/journal-entries/${encodeURIComponent(asientoId)}/approve`), {
        method: 'POST',
        body: JSON.stringify({ observaciones: 'Aprobado desde el detalle del asiento', ...(confirmaRectificar303 ? { confirmaRectificar303: true } : {}) }),
      });
      setAviso(asiento?.origen === 'FACTURA_GASTO' ? 'Aprobado: la factura ya cuenta en el IVA y en los modelos.' : 'Aprobado: el asiento está en firme.');
      await cargar();
    } catch (err) {
      setError(errorMessage(err));
      const c = conflictoGasto(err);
      // También con rectificar_303 por el art. 80: si llegó más tarde, se pone esa fecha en la factura.
      setFacturaRecibidaTarde((c?.fechaRegistro || c?.rectificar303?.campo === 'fechaRegistro') && c.facturaId ? c.facturaId : null);
      setRectificar303(c?.rectificar303 ?? null);
    } finally {
      setApproving(false);
    }
  };

  if (loading && !asiento) {
    return (
      <div className="p-4 md:p-6 max-w-5xl mx-auto">
        <div className="text-center text-slate-500">Cargando asiento...</div>
      </div>
    );
  }

  if (!asiento) {
    return (
      <div className="p-4 md:p-6 max-w-5xl mx-auto space-y-4">
        <Link href="/dashboard/motor-contable" className="inline-flex items-center gap-2 text-sm text-blue-600 hover:underline">
          <ArrowLeft size={16} /> Volver al Motor contable
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">{noExiste ? 'Asiento no encontrado.' : error || 'No se pudo cargar el asiento.'}</div>
      </div>
    );
  }

  const config = ESTADO_CONFIG[asiento.estado] ?? { color: 'bg-slate-100 text-slate-700 border-slate-200', label: asiento.estado || 'Sin estado', icon: Clock };
  const Icon = config.icon;

  const totalDebe = lineas.reduce((sum, l) => sum + num(l.debe), 0);
  const totalHaber = lineas.reduce((sum, l) => sum + num(l.haber), 0);
  const cuadrado = Math.abs(totalDebe - totalHaber) < 0.005;
  // Solo los asientos de facturas apuntan a una factura: en un contraasiento manual, invoiceId es el asiento anulado.
  const enlaceFactura = !asiento.invoiceId
    ? null
    : asiento.invoiceType === 'GASTO' || asiento.origen === 'FACTURA_GASTO'
      ? `/dashboard/compras/${asiento.invoiceId}`
      : asiento.invoiceType === 'INGRESO' || asiento.origen === 'FACTURA_INGRESO'
        ? `/dashboard/facturas/${asiento.invoiceId}`
        : null;
  const esAnulado = asiento.invoiceType === 'MANUAL_ANULADO';
  const esContraasiento = asiento.invoiceType === 'MANUAL_ANULACION' && !!asiento.invoiceId;
  const enBorrador = asiento.estado === 'DRAFT' || asiento.estado === 'PENDING_REVIEW';

  return (
    <div className="p-4 pb-24 md:p-6 max-w-5xl mx-auto">
      {/* Encabezado */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Link href="/dashboard/motor-contable" className="p-2 hover:bg-slate-100 rounded-lg transition" aria-label="Volver al Motor contable">
            <ArrowLeft size={20} />
          </Link>
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-bold text-slate-900">Asiento</h1>
            <p className="text-slate-600 mt-1 font-mono break-all">{asiento.numeroAsiento}</p>
          </div>
        </div>
        <span className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-semibold border ${config.color}`}>
          <Icon size={16} />
          {config.label}
        </span>
      </div>

      {error && (
        <div role="alert" className="mb-4 p-4 bg-red-50 border border-red-200 rounded-md text-red-700">
          {error}
          {facturaRecibidaTarde && (
            <Link href={enlaceRecibidaTarde(facturaRecibidaTarde)} className="mt-2 block font-semibold underline">
              Poner la fecha en que la recibiste
            </Link>
          )}
          {rectificar303 && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={approving}
                onClick={() => handleApprove(true)}
                className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                Aprobar y avisarme de rectificar el 303
              </button>
              {rectificar303.enlace && (
                <Link href={rectificar303.enlace} className="font-semibold underline">
                  Ver el 303{rectificar303.periodo ? ` del ${textoPeriodoModelo(rectificar303.ejercicio, rectificar303.periodo)}` : ''}
                </Link>
              )}
            </div>
          )}
        </div>
      )}
      {aviso && (
        <div role="status" className="mb-4 p-4 bg-green-50 border border-green-200 rounded-md text-green-800">
          {aviso}
          {contraasiento && (
            <Link href={`/dashboard/motor-contable/${encodeURIComponent(contraasiento.id)}`} className="ml-2 font-semibold underline">
              Ver el contraasiento
            </Link>
          )}
        </div>
      )}
      {avisos.length > 0 && (
        <div role="status" className="mb-4 p-4 bg-amber-50 border border-amber-200 rounded-md text-sm text-amber-900">
          <ul className="list-disc space-y-1 pl-5">
            {avisos.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      )}
      {esAnulado && (
        <p className="mb-4 rounded-md border border-slate-200 bg-slate-50 p-4 text-slate-800">
          {anuladoPor ? (
            <>
              Anulado con el asiento{' '}
              <Link href={`/dashboard/motor-contable/${encodeURIComponent(anuladoPor.id)}`} className="font-mono font-semibold text-blue-600 hover:underline">
                {anuladoPor.numeroAsiento}
              </Link>
              .
            </>
          ) : (
            'Asiento anulado.'
          )}
        </p>
      )}
      {esContraasiento && (
        <p className="mb-4 rounded-md border border-slate-200 bg-slate-50 p-4 text-slate-800">
          Este asiento anula otro.{' '}
          <Link href={`/dashboard/motor-contable/${encodeURIComponent(asiento.invoiceId as string)}`} className="font-semibold text-blue-600 hover:underline">
            Ver el asiento anulado
          </Link>
        </p>
      )}

      {/* Información general */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 md:p-6 mb-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <p className="text-sm text-slate-600">Fecha</p>
            <p className="font-semibold text-slate-900">{fecha(asiento.fecha)}</p>
          </div>
          <div>
            <p className="text-sm text-slate-600">Origen</p>
            <p className="font-semibold text-slate-900">{ORIGEN[asiento.origen] ?? asiento.origen}</p>
          </div>
          <div className="col-span-2">
            <p className="text-sm text-slate-600">Factura</p>
            {enlaceFactura ? (
              <Link href={enlaceFactura} className="font-semibold text-blue-600 hover:underline">
                Ver la factura
              </Link>
            ) : (
              <p className="text-slate-500">—</p>
            )}
          </div>
        </div>
        <div className="mt-4">
          <p className="text-sm text-slate-600">Descripción</p>
          <p className="text-slate-900 mt-1 break-words">{asiento.descripcion}</p>
        </div>
        {asiento.origen === 'FACTURA_GASTO' && (
          <p className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
            Para cambiar importes o cuentas, modifica la factura: así el libro de IVA se rehace también.
          </p>
        )}
      </div>

      {/* Líneas del asiento */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden mb-6">
        <div className="px-4 md:px-6 py-4 border-b border-slate-200">
          <h2 className="text-lg font-semibold text-slate-900">Líneas</h2>
        </div>
        {/* Escritorio: tabla. Móvil: tarjetas (sin scroll horizontal). */}
        <table className="hidden md:table w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="px-6 py-3 text-left font-semibold text-slate-700">Cuenta</th>
              <th className="px-6 py-3 text-left font-semibold text-slate-700">Descripción</th>
              <th className="px-6 py-3 text-right font-semibold text-slate-700">Debe</th>
              <th className="px-6 py-3 text-right font-semibold text-slate-700">Haber</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {lineas.map((linea) => (
              <tr key={linea.id} className="hover:bg-slate-50">
                <td className="px-6 py-3 font-mono font-semibold text-slate-900">{linea.accountCode}</td>
                <td className="px-6 py-3 text-slate-700">{linea.accountName || linea.descripcion || '—'}</td>
                <td className="px-6 py-3 text-right font-mono text-slate-700">{num(linea.debe) !== 0 ? formatoImporte(num(linea.debe), 'EUR', { sinSimbolo: true }) : '—'}</td>
                <td className="px-6 py-3 text-right font-mono text-slate-700">{num(linea.haber) !== 0 ? formatoImporte(num(linea.haber), 'EUR', { sinSimbolo: true }) : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-slate-50 border-t border-slate-200 font-semibold">
            <tr>
              <td colSpan={2} className="px-6 py-3 text-slate-900">
                Totales
              </td>
              <td className="px-6 py-3 text-right font-mono text-slate-900">{formatoImporte(totalDebe, 'EUR', { sinSimbolo: true })}</td>
              <td className="px-6 py-3 text-right font-mono text-slate-900">{formatoImporte(totalHaber, 'EUR', { sinSimbolo: true })}</td>
            </tr>
          </tfoot>
        </table>
        <ul className="md:hidden divide-y divide-slate-200">
          {lineas.map((linea) => (
            <li key={linea.id} className="px-4 py-3 text-sm">
              <div className="flex justify-between gap-2">
                <span className="font-mono font-semibold text-slate-900">{linea.accountCode}</span>
                <span className="font-mono text-slate-900">
                  {num(linea.debe) !== 0 ? `Debe ${formatoImporte(num(linea.debe), 'EUR', { sinSimbolo: true })}` : `Haber ${formatoImporte(num(linea.haber), 'EUR', { sinSimbolo: true })}`}
                </span>
              </div>
              <p className="text-slate-600 break-words">{linea.accountName || linea.descripcion || '—'}</p>
            </li>
          ))}
          <li className="px-4 py-3 text-sm font-semibold text-slate-900 bg-slate-50">
            Debe {formatoImporte(totalDebe, 'EUR', { sinSimbolo: true })} · Haber {formatoImporte(totalHaber, 'EUR', { sinSimbolo: true })}
          </li>
        </ul>
      </div>

      {/* Cuadre */}
      <div className={`border rounded-lg p-4 mb-6 ${cuadrado ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
        <div className="flex items-center gap-2">
          {cuadrado ? <CheckCircle size={20} className="text-green-600" /> : <WarningCircle size={20} className="text-red-600" />}
          <h3 className={`font-semibold ${cuadrado ? 'text-green-900' : 'text-red-900'}`}>{cuadrado ? 'El asiento cuadra' : 'El asiento no cuadra'}</h3>
        </div>
        {!cuadrado && <p className="mt-1 text-red-800">Diferencia: {formatoImporte(Math.abs(totalDebe - totalHaber), 'EUR')}</p>}
      </div>

      {/* Acciones */}
      {enBorrador && noAprobable && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-3 text-sm text-amber-900">
          <p>Asiento en borrador: no cuenta en la contabilidad.</p>
          {noAprobable.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      )}
      {enBorrador && !noAprobable && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-3">
          <p className="text-sm text-amber-900">
            {asiento.origen === 'FACTURA_GASTO'
              ? 'Asiento en borrador: la factura no cuenta en el IVA ni en los modelos hasta que lo apruebes.'
              : 'Asiento en borrador: no cuenta en la contabilidad hasta que lo apruebes.'}
          </p>
          {puedeAprobar ? (
            <button
              onClick={() => handleApprove()}
              disabled={approving}
              className="bg-accent-600 hover:bg-accent-700 disabled:opacity-60 text-white font-semibold py-2 px-4 rounded-lg transition"
            >
              {approving ? 'Aprobando...' : 'Aprobar asiento'}
            </button>
          ) : (
            <p className="text-sm text-amber-900">Para aprobarlo hace falta el permiso de escritura en Contabilidad.</p>
          )}
        </div>
      )}

      {(permisos.editar || permisos.anular) && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {permisos.editar && (
            <Link
              href={`/dashboard/motor-contable/${encodeURIComponent(asientoId)}/editar`}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <PencilSimple size={16} /> Editar
            </Link>
          )}
          {permisos.anular && (
            <button
              type="button"
              onClick={() => setAnular((s) => ({ ...s, abierto: true }))}
              className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-4 py-2 font-semibold text-red-700 transition hover:bg-red-50"
            >
              <Prohibit size={16} /> Anular
            </button>
          )}
        </div>
      )}

      <ConfirmationModal
        isOpen={anular.abierto}
        title="Anular asiento"
        message={
          asiento.estado === 'POSTED'
            ? `¿Anular el asiento ${asiento.numeroAsiento}? Con su mes abierto queda anulado sin más. Con el mes bloqueado o el ejercicio cerrado se hace un contraasiento, con fecha de un mes abierto, que lo deja a cero.`
            : `¿Anular el asiento ${asiento.numeroAsiento}?`
        }
        details={
          <>
            {anular.pedirFecha && (
              <div>
                <label htmlFor="anular-fecha" className="mb-1 block font-medium text-slate-700">
                  Fecha del contraasiento
                </label>
                <input
                  id="anular-fecha"
                  type="date"
                  value={anular.fecha}
                  onChange={(e) => setAnular((s) => ({ ...s, fecha: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
                <p className="mt-1 text-xs text-slate-600">Ese periodo no está abierto: elige una fecha de un periodo abierto.</p>
              </div>
            )}
            <div>
              <label htmlFor="anular-motivo" className="mb-1 block font-medium text-slate-700">
                Motivo
              </label>
              <input
                id="anular-motivo"
                required
                maxLength={500}
                aria-required="true"
                value={anular.motivo}
                onChange={(e) => setAnular((s) => ({ ...s, motivo: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            {anular.error && (
              <p role="alert" className="text-red-700">
                {anular.error}
              </p>
            )}
          </>
        }
        confirmLabel="Anular"
        cancelLabel="Cancelar"
        isDangerous
        isLoading={anular.cargando}
        onConfirm={handleAnular}
        onCancel={cerrarAnular}
      />

      {asiento.estado === 'POSTED' && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-4 text-green-900">
          <p className="font-semibold">Asiento en firme: cuenta en la contabilidad.</p>
        </div>
      )}
    </div>
  );
}
