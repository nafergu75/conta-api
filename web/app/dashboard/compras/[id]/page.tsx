'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowUUpLeft, PencilSimple, Prohibit, X } from '@phosphor-icons/react';
import { getCompanyId, getUser, tieneAlgunPermiso } from '@/lib/auth';
import { ApiError, apiFetch, campoDelError, companyPath, errorMessage } from '@/lib/api';
import { formatoImporte } from '@/lib/moneda';
import {
  claseEstadoGasto,
  claseEstadoPago,
  claseInsigniaAbono,
  conflictoGasto,
  esTipoGasto,
  fechaCorta,
  hoyIso,
  textoEstadoAbono,
  textoEstadoAsiento,
  textoPeriodoModelo,
  TIPO_GASTO_INFO,
  type ConflictoGasto,
  type GastoDetalle,
} from '@/lib/compras';
import { leerAvisosGasto } from '@/lib/rectificativasGasto';
import { conNombreNumeroFiscal } from '@/lib/fiscal';
import ContabilizarButton from '@/components/ContabilizarButton';
import CobrosFactura from '@/components/CobrosFactura';
import AplicacionesAbono from '@/components/compras/AplicacionesAbono';
import { textoIvaIntraFicha } from '@/lib/ivaIntraGasto';
import { useFocoAlAbrir } from '@/lib/useFocoAlAbrir';

export default function GastoDetailPage() {
  const gastoId = useParams().id as string;
  const companyId = getCompanyId();
  const user = getUser();
  const puedeEscribir = tieneAlgunPermiso(user, ['compras:write']);
  const puedePagar = tieneAlgunPermiso(user, ['compras:write', 'contabilidad:write']);
  const puedeContabilizar = tieneAlgunPermiso(user, ['contabilidad:write']);
  const veContabilidad = tieneAlgunPermiso(user, ['contabilidad:read', 'contabilidad:write']);
  const veImpuestos = tieneAlgunPermiso(user, ['impuestos:read', 'impuestos:write']);

  const [gasto, setGasto] = useState<GastoDetalle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noExiste, setNoExiste] = useState(false);
  const [aviso, setAviso] = useState('');
  // Avisos del servidor al guardar (p. ej. preparar la rectificativa de un 303 presentado).
  const [avisosGuardado, setAvisosGuardado] = useState<string[]>([]);
  const [recienGuardada, setRecienGuardada] = useState(false);
  const [anulando, setAnulando] = useState(false);

  const loadGasto = useCallback(async () => {
    try {
      setGasto(await apiFetch<GastoDetalle>(companyPath(`/expense-invoices/${encodeURIComponent(gastoId)}`)));
      setError('');
      setNoExiste(false);
    } catch (err) {
      setError(errorMessage(err));
      setNoExiste(err instanceof ApiError && err.status === 404);
    } finally {
      setLoading(false);
    }
  }, [gastoId]);

  useEffect(() => {
    loadGasto();
  }, [loadGasto]);

  // Aviso tras guardar desde el alta o la modificacion (?guardada=1, ?modificada=1).
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.has('guardada')) setRecienGuardada(true);
    else if (p.has('modificada')) setAviso('Cambios guardados.');
    // Solo si los hay: en desarrollo el efecto corre dos veces y la segunda lectura ya sale vacía.
    const avisos = leerAvisosGasto(gastoId);
    if (avisos.length) setAvisosGuardado(avisos);
  }, [gastoId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl p-4 md:p-6">
        <div className="text-center text-slate-500">Cargando factura de gasto...</div>
      </div>
    );
  }

  if (!gasto) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 p-4 md:p-6">
        <Link href="/dashboard/compras" className="inline-flex items-center gap-2 text-sm text-blue-600 hover:underline">
          <ArrowLeft size={16} /> Volver a Compras
        </Link>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-700">{noExiste ? 'Factura de gasto no encontrada.' : error || 'No se pudo cargar la factura.'}</div>
      </div>
    );
  }

  const fmt = (n: number) => formatoImporte(Number(n) || 0, gasto.monedaCuenta);
  const anulada = gasto.estado === 'ANULADA';
  // Abono (total negativo) o rectificativa que aumenta.
  const esAbono = gasto.totalFactura < 0;
  const rect = gasto.rectificativa;
  const queEs = gasto.esRectificativa ? (esAbono ? 'Abono' : 'Rectificativa') : 'Gasto';
  const textoGuardada = gasto.esRectificativa
    ? `${esAbono ? 'Abono guardado' : 'Rectificativa guardada'}: ya está en la contabilidad y en el libro de IVA${esAbono && gasto.estado === 'ACCOUNTED' && gasto.compensaciones.some((c) => c.origen === 'AUTO' && c.estado === 'ACTIVO') ? ', y descontado de lo pendiente de la factura que rectifica' : ''}.`
    : 'Factura guardada: ya está en la contabilidad y en el libro de IVA.';
  const porPagos = (m?: string | null) => !!m && m.startsWith('La factura tiene pagos');
  const bloqueadaPorPagos =
    !gasto.acciones.editar.permitido && !gasto.acciones.anular.permitido && porPagos(gasto.acciones.editar.motivo) && porPagos(gasto.acciones.anular.motivo);
  // Un abono con devoluciones y además aplicado a mano a otras facturas: los dos pasos de una vez.
  const conAplicacionesManuales = esAbono && gasto.compensaciones.some((c) => c.abonoId === gasto.id && c.origen === 'MANUAL' && c.estado === 'ACTIVO');
  // El recordatorio fijo del 303 ya lo dice: no se repite el aviso del guardado.
  const avisosVisibles = gasto.rectificar303 ? avisosGuardado.filter((a) => !/^Registrada en .*ya está presentado/.test(a)) : avisosGuardado;
  const unaDeFuera = !!rect && !rect.periodo && rect.originales.length === 1 && !rect.originales[0].id;
  // Sin cuenta en las lineas, el asiento usa la del tipo de gasto.
  const cuenta =
    gasto.cuentaGasto ?? (gasto.lineas.some((l) => l.accountCode) ? 'Varias (ver líneas)' : esTipoGasto(gasto.tipoGasto) ? TIPO_GASTO_INFO[gasto.tipoGasto].cuenta : null);
  // Con varias cuentas, la de cada linea (la que no tiene propia va a la del tipo de gasto).
  const variasCuentas = !gasto.cuentaGasto && gasto.lineas.some((l) => l.accountCode);
  /** Línea con parte del IVA no deducible (FIS-04). */
  const deducibleParcial = (l: { porcentajeDeducible?: number }) => l.porcentajeDeducible !== undefined && l.porcentajeDeducible !== 100;
  const cuentaDeLinea = (l: { accountCode: string | null }) => l.accountCode ?? (esTipoGasto(gasto.tipoGasto) ? TIPO_GASTO_INFO[gasto.tipoGasto].cuenta : '');

  return (
    <div className="mx-auto max-w-4xl p-4 pb-24 md:p-6">
      {/* Encabezado */}
      <div className="mb-6 flex flex-wrap items-start gap-3">
        <Link href="/dashboard/compras" className="rounded-lg p-2 transition hover:bg-slate-100" aria-label="Volver a Compras">
          <ArrowLeft size={20} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold text-slate-900 md:text-3xl">
            {queEs} {gasto.numeroCompleto}
          </h1>
          <p className="mt-1 break-words text-slate-600">
            {gasto.esRectificativa ? 'Rectificativa' : 'Factura'} {gasto.numeroFacturaProveedor ?? <span className="italic">sin número del proveedor</span>} de{' '}
            <Link href={`/dashboard/proveedores/${gasto.supplier.id}`} className="font-medium text-blue-600 hover:underline">
              {gasto.supplier.nombreFiscal}
            </Link>
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {gasto.esRectificativa && <span className={claseInsigniaAbono}>{esAbono ? 'Abono' : 'Rectificativa'}</span>}
            <span className={claseEstadoGasto(gasto.estado)}>{gasto.estadoTexto}</span>
            {!anulada && <span className={claseEstadoPago(gasto.estadoPago, gasto.vencida)}>{esAbono ? textoEstadoAbono(gasto.estadoPago, gasto.estado) : gasto.estadoPagoTexto}</span>}
          </div>
        </div>
      </div>

      {(aviso || recienGuardada) && (
        <div role="status" className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <span>{aviso || textoGuardada}</span>
          <button
            type="button"
            onClick={() => {
              setAviso('');
              setRecienGuardada(false);
            }}
            aria-label="Cerrar aviso"
            className="shrink-0"
          >
            <X size={16} />
          </button>
        </div>
      )}
      {gasto.rectificar303 && !anulada && (
        <div role="note" className="mb-4 flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p>{gasto.rectificar303.aviso}</p>
          {gasto.rectificar303.enlace && veImpuestos && (
            <Link href={gasto.rectificar303.enlace} className="self-start font-semibold underline">
              Ver el 303 del {textoPeriodoModelo(gasto.rectificar303.ejercicio, gasto.rectificar303.periodo)}
            </Link>
          )}
        </div>
      )}
      {avisosVisibles.length > 0 && (
        <div role="note" className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <ul className="flex flex-col gap-1">
            {avisosVisibles.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <button type="button" onClick={() => setAvisosGuardado([])} aria-label="Cerrar los avisos" className="shrink-0">
            <X size={16} />
          </button>
        </div>
      )}
      {error && <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-700">{error}</div>}

      {/* Acciones */}
      {puedeEscribir && !anulada && (
        <div className="mb-6 flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {gasto.acciones.editar.permitido ? (
              <Link
                href={`/dashboard/compras/${gasto.id}/editar`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <PencilSimple size={16} /> Modificar
              </Link>
            ) : (
              <button type="button" disabled className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-400">
                <PencilSimple size={16} /> Modificar
              </button>
            )}
            <button
              type="button"
              onClick={() => setAnulando(true)}
              disabled={!gasto.acciones.anular.permitido}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Prohibit size={16} /> Anular
            </button>
            {/* Un DUA no admite abonos (el servidor da 409): se anula y se registra de nuevo. */}
            {gasto.estado !== 'DRAFT' && !gasto.esRectificativa && !gasto.importacionDua && (
              <Link
                href={`/dashboard/compras/nueva?tipo=rectificativa&original=${encodeURIComponent(gasto.id)}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ArrowUUpLeft size={16} /> Registrar abono o rectificativa
              </Link>
            )}
          </div>
          {bloqueadaPorPagos && conAplicacionesManuales ? (
            <p className="text-sm text-slate-600">
              Tiene devoluciones y está aplicado a otras facturas: para modificarlo o anularlo, anula antes unas y otras (más abajo, en{' '}
              <a href="#pagos" className="font-semibold text-blue-600 hover:underline">
                Devoluciones recibidas
              </a>{' '}
              y en{' '}
              <a href="#aplicaciones" className="font-semibold text-blue-600 hover:underline">
                Aplicado a otras facturas
              </a>
              ).
            </p>
          ) : bloqueadaPorPagos ? (
            // Los dos motivos dicen casi lo mismo («...antes de modificarla» / «...antes de anularla»): uno solo, y dónde están los pagos.
            <p className="text-sm text-slate-600">
              {esAbono
                ? 'Tiene devoluciones registradas: para modificarlo o anularlo, anula antes sus devoluciones (más abajo, en '
                : 'Tiene pagos registrados: para modificarla o anularla, anula antes sus pagos (más abajo, en '}
              <a href="#pagos" className="font-semibold text-blue-600 hover:underline">
                {esAbono ? 'Devoluciones recibidas' : 'Pagos'}
              </a>
              ).
            </p>
          ) : (
            <>
              {!gasto.acciones.editar.permitido && gasto.acciones.editar.motivo && <p className="text-sm text-slate-600">{gasto.acciones.editar.motivo}</p>}
              {!gasto.acciones.anular.permitido && gasto.acciones.anular.motivo && gasto.acciones.anular.motivo !== gasto.acciones.editar.motivo && (
                <p className="text-sm text-slate-600">{gasto.acciones.anular.motivo}</p>
              )}
            </>
          )}
        </div>
      )}

      {/* Anulada */}
      {anulada && gasto.anulacion && (
        <div className="mb-6 rounded-lg border border-slate-300 bg-slate-100 p-4 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Factura anulada el {fechaCorta(gasto.anulacion.fecha)}</p>
          {gasto.anulacion.motivo && <p className="mt-1 break-words">Motivo: {gasto.anulacion.motivo}</p>}
          {gasto.anulacion.contraasientoId &&
            (veContabilidad ? (
              <Link href={`/dashboard/motor-contable/${gasto.anulacion.contraasientoId}`} className="mt-1 inline-block font-semibold text-blue-600 hover:underline">
                Ver el contraasiento
              </Link>
            ) : (
              <p className="mt-1">Se hizo un contraasiento con esa fecha.</p>
            ))}
        </div>
      )}

      {/* Que rectifica */}
      {rect && (
        <div className="mb-6 rounded-lg border border-violet-200 bg-violet-50 p-4 text-sm text-slate-800">
          <p>
            {rect.periodo ? (
              <>
                Rectifica las compras del {fechaCorta(rect.periodo.desde)} al {fechaCorta(rect.periodo.hasta)}
              </>
            ) : (
              <>
                Rectifica {rect.originales.length > 1 ? 'las facturas ' : 'la factura '}
                {rect.originales.map((o, i) => (
                  <span key={`${o.id ?? o.numero}-${i}`}>
                    {i > 0 && ', '}
                    {o.id ? (
                      <Link href={`/dashboard/compras/${o.id}`} className="font-semibold text-blue-600 hover:underline">
                        {o.numero ?? o.numeroCompleto}
                      </Link>
                    ) : (
                      <span className="font-semibold">{o.numero ?? 'sin número'}</span>
                    )}
                    {o.fecha ? ` del ${fechaCorta(o.fecha)}` : ''}
                    {!o.id && !unaDeFuera && ' (de fuera de la app)'}
                  </span>
                ))}
              </>
            )}{' '}
            ({unaDeFuera ? 'de fuera de la app, ' : ''}
            {rect.tipo === 'S' ? 'por sustitución' : 'por diferencias'}). Causa: {rect.causaTexto.charAt(0).toLowerCase() + rect.causaTexto.slice(1)}.
          </p>
          {rect.motivo && <p className="mt-1 break-words text-slate-600">Motivo: {rect.motivo}</p>}
          {rect.imputacionIva.casillas === '28-29' && (
            <p className="mt-1 text-slate-600">
              Su IVA cuenta en el 303 del periodo de la factura que corrige (fecha {fechaCorta(rect.imputacionIva.fecha)}), no en el de su registro.
            </p>
          )}
        </div>
      )}

      {/* Datos */}
      <div className="mb-6 rounded-lg border border-slate-200 bg-white p-4 md:p-6">
        <dl className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <div>
            <dt className="text-sm text-slate-600">Fecha de la factura</dt>
            <dd className="font-semibold text-slate-900">{fechaCorta(gasto.fechaEmision)}</dd>
          </div>
          {gasto.fechaRegistro && (
            <div>
              <dt className="text-sm text-slate-600">Fecha de registro</dt>
              <dd className="font-semibold text-slate-900">{fechaCorta(gasto.fechaRegistro)}</dd>
            </div>
          )}
          {/* Un abono no se paga ni vence: su vencimiento no significa nada. */}
          {!esAbono && (
            <div>
              <dt className="text-sm text-slate-600">Vencimiento</dt>
              <dd className={`font-semibold ${gasto.vencida ? 'text-rose-700' : 'text-slate-900'}`}>{fechaCorta(gasto.fechaVencimiento) || '—'}</dd>
            </div>
          )}
          <div>
            <dt className="text-sm text-slate-600">Tipo de gasto</dt>
            <dd className="font-semibold text-slate-900">{gasto.tipoGastoTexto}</dd>
          </div>
          {gasto.tipoIvaIsp ? (
            <div>
              <dt className="text-sm text-slate-600">IVA</dt>
              <dd className="font-semibold text-slate-900">Inversión del sujeto pasivo al {gasto.tipoIvaIsp} %</dd>
            </div>
          ) : null}
          {gasto.tipoIvaIntra ? (
            <div>
              <dt className="text-sm text-slate-600">IVA</dt>
              <dd className="font-semibold text-slate-900">{textoIvaIntraFicha(gasto.tipoGasto, gasto.tipoIvaIntra)}</dd>
            </div>
          ) : null}
          {/* Un DUA no es gasto: no tiene cuenta de gasto (su asiento es 472 contra el acreedor). */}
          {gasto.importacionDua ? (
            <div>
              <dt className="text-sm text-slate-600">IVA</dt>
              <dd className="font-semibold text-slate-900">IVA de importación pagado en la aduana (casillas [32]/[33] del 303)</dd>
            </div>
          ) : (
            <div>
              <dt className="text-sm text-slate-600">Cuenta</dt>
              <dd className="font-mono font-semibold text-slate-900">{cuenta ?? '—'}</dd>
            </div>
          )}
          <div>
            <dt className="text-sm text-slate-600">Proveedor</dt>
            <dd className="break-words text-slate-900">
              {gasto.supplier.nombreFiscal}
              <span className="block font-mono text-sm text-slate-500">{conNombreNumeroFiscal(gasto.supplier.nifCif, gasto.supplier.pais)}</span>
            </dd>
          </div>
        </dl>
        {gasto.observaciones && <p className="mt-4 whitespace-pre-line break-words border-t border-slate-200 pt-4 text-sm text-slate-700">{gasto.observaciones}</p>}
      </div>

      {/* Lineas */}
      <div className="mb-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-4 py-3 md:px-6">
          <h2 className="text-lg font-semibold text-slate-900">{gasto.importacionDua ? 'IVA del DUA' : 'Conceptos'}</h2>
        </div>
        {gasto.importacionDua ? (
          <ul className="divide-y divide-slate-200">
            {gasto.lineas.map((l) => (
              <li key={l.id} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between md:px-6">
                <span className="break-words font-medium text-slate-900">{l.descripcion}</span>
                <span className="text-slate-600">
                  Base del DUA <span className="font-mono">{fmt(l.baseImportacion ?? 0)}</span> · IVA {l.tipoIva} %: <span className="font-mono">{fmt(l.ivaImporte)}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
        <>
        <table className="hidden w-full text-sm xl:table">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              <th className="px-6 py-3 text-left font-semibold text-slate-700">Descripción</th>
              <th className="px-6 py-3 text-right font-semibold text-slate-700">Cantidad</th>
              <th className="px-6 py-3 text-right font-semibold text-slate-700">Precio</th>
              <th className="px-6 py-3 text-right font-semibold text-slate-700">Base</th>
              <th className="px-6 py-3 text-right font-semibold text-slate-700">IVA</th>
              <th className="px-6 py-3 text-right font-semibold text-slate-700">IRPF</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {gasto.lineas.map((l) => (
              <tr key={l.id}>
                <td className="px-6 py-3 text-slate-900">
                  {l.descripcion}
                  {variasCuentas && <span className="ml-2 font-mono text-xs text-slate-500">{cuentaDeLinea(l)}</span>}
                </td>
                <td className="px-6 py-3 text-right font-mono text-slate-700">{String(l.cantidad).replace('.', ',')}</td>
                <td className="px-6 py-3 text-right font-mono text-slate-700">{fmt(l.precioUnitario)}</td>
                <td className="px-6 py-3 text-right font-mono text-slate-700">{fmt(l.baseLine)}</td>
                <td className="px-6 py-3 text-right font-mono text-slate-700">
                  {l.tipoIva} % ({fmt(l.ivaImporte)})
                  {deducibleParcial(l) && <span className="block font-sans text-xs text-slate-500">IVA deducible {l.porcentajeDeducible} %</span>}
                </td>
                <td className="px-6 py-3 text-right font-mono text-slate-700">{l.tipoRetencion > 0 ? `${l.tipoRetencion} % (${fmt(l.retencionImporte)})` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="divide-y divide-slate-200 xl:hidden">
          {gasto.lineas.map((l) => (
            <li key={l.id} className="px-4 py-3 text-sm">
              <p className="break-words font-medium text-slate-900">
                {l.descripcion}
                {variasCuentas && <span className="ml-2 font-mono text-xs font-normal text-slate-500">{cuentaDeLinea(l)}</span>}
              </p>
              <p className="text-slate-600">
                {String(l.cantidad).replace('.', ',')} × {fmt(l.precioUnitario)} = <span className="font-mono">{fmt(l.baseLine)}</span>
              </p>
              <p className="text-slate-600">
                IVA {l.tipoIva} %: {fmt(l.ivaImporte)}
                {deducibleParcial(l) && ` · IVA deducible ${l.porcentajeDeducible} %`}
                {l.tipoRetencion > 0 && ` · IRPF ${l.tipoRetencion} %: ${fmt(l.retencionImporte)}`}
              </p>
            </li>
          ))}
        </ul>
        </>
        )}
      </div>

      {/* Totales */}
      <div className="mb-6 rounded-lg border border-slate-200 bg-slate-50 p-4 md:p-6">
        <dl className="space-y-2 text-slate-900">
          <div className="flex justify-between">
            <dt>{gasto.importacionDua ? 'Base imponible del DUA (informativa)' : 'Base imponible'}</dt>
            <dd className="font-mono font-semibold">
              {fmt(gasto.importacionDua ? gasto.lineas.reduce((a, l) => a + Math.round((l.baseImportacion ?? 0) * 100), 0) / 100 : gasto.baseTotal)}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt>IVA soportado</dt>
            <dd className="font-mono font-semibold">{fmt(gasto.ivaTotal)}</dd>
          </div>
          {gasto.retencionTotal !== 0 && (
            <div className="flex justify-between">
              <dt>Retención IRPF</dt>
              <dd className="font-mono font-semibold">{fmt(-gasto.retencionTotal)}</dd>
            </div>
          )}
          <div className="flex justify-between border-t border-slate-300 pt-2 text-lg font-bold">
            <dt>{esAbono ? 'Total del abono' : 'Total a pagar'}</dt>
            <dd className={`font-mono ${esAbono ? 'text-rose-700' : ''}`}>{fmt(gasto.totalFactura)}</dd>
          </div>
          {!anulada && esAbono && (
            <div className="flex justify-between text-sm text-slate-600">
              <dt>A tu favor (sin devolver ni aplicar)</dt>
              <dd className="font-mono">{fmt(gasto.aFavor ?? 0)}</dd>
            </div>
          )}
          {!anulada && !esAbono && (gasto.importePagado !== 0 || gasto.rectificativas.length > 0) && (
            <div className="flex justify-between text-sm text-slate-600">
              <dt>{gasto.rectificativas.length ? 'Pendiente de pago (ya descontados sus abonos)' : 'Pendiente de pago'}</dt>
              <dd className="font-mono">{fmt(gasto.pendiente)}</dd>
            </div>
          )}
        </dl>
      </div>

      {/* Contabilizacion */}
      <div id="contabilizacion" className="mb-6 scroll-mt-20 rounded-lg border border-slate-200 bg-white p-4 md:p-6">
        <h2 className="mb-3 font-semibold text-slate-900">Contabilización</h2>
        {gasto.asiento ? (
          <p className="text-sm text-slate-700">
            Asiento{' '}
            {veContabilidad ? (
              <Link href={`/dashboard/motor-contable/${gasto.asiento.id}`} className="font-mono font-semibold text-blue-600 hover:underline">
                {gasto.asiento.numeroAsiento}
              </Link>
            ) : (
              <span className="font-mono font-semibold">{gasto.asiento.numeroAsiento}</span>
            )}{' '}
            · {textoEstadoAsiento(gasto.asiento.estado)} · {fechaCorta(gasto.asiento.fecha)}
          </p>
        ) : (
          !gasto.acciones.contabilizar && <p className="text-sm text-slate-600">Sin asiento.</p>
        )}
        {gasto.asiento && (gasto.asiento.estado === 'DRAFT' || gasto.asiento.estado === 'PENDING_REVIEW') && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Pendiente de revisar: aprueba el asiento en el Motor contable para que cuente en el IVA y en los modelos.
          </p>
        )}
        {gasto.acciones.contabilizar && (
          <div className="mt-2 space-y-2">
            <p className="text-sm text-slate-600">Esta factura se registró antes de que el alta la contabilizara sola. Contabilízala para que entre en el libro de IVA.</p>
            {puedeContabilizar && companyId ? (
              <ContabilizarButton invoiceId={gastoId} companyId={companyId} tipo="GASTO" onSuccess={() => loadGasto()} />
            ) : (
              <p className="text-sm text-slate-500">Para contabilizarla hace falta el permiso de escritura en Contabilidad.</p>
            )}
          </div>
        )}
      </div>

      {/* Rectificativas de esta factura */}
      {gasto.rectificativas.length > 0 && (
        <div className="mb-6 rounded-lg border border-slate-200 bg-white p-4 md:p-6">
          <h2 className="mb-3 font-semibold text-slate-900">Rectificativas</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {gasto.rectificativas.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <Link href={`/dashboard/compras/${r.id}`} className="font-semibold text-blue-600 hover:underline">
                  {r.numero ?? r.numeroCompleto}
                </Link>
                <span className="text-slate-600">
                  {fechaCorta(r.fecha)} · registro {r.numeroCompleto} · {r.tipo === 'S' ? 'por sustitución' : 'por diferencias'}
                </span>
                <span className={`ml-auto font-mono font-semibold ${r.total < 0 ? 'text-rose-700' : 'text-slate-900'}`}>{fmt(r.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Pagos (o, en un abono, devoluciones): no en borradores del lector ni en anuladas.
          La clave cambia con lo compensado: al aplicar o anular un abono, el resumen se vuelve a pedir. */}
      {gasto.totalFactura !== 0 && gasto.estado !== 'DRAFT' && !anulada && (
        <div id="pagos" className="mb-6 scroll-mt-20">
          <CobrosFactura key={`pagos-${gasto.compensaciones.filter((c) => c.estado === 'ACTIVO').reduce((t, c) => t + c.importe, 0)}`} tipo="GASTO" abono={esAbono} facturaId={gastoId} puedeEditar={puedePagar} fechaFactura={gasto.fechaEmision} onCambio={loadGasto} />
        </div>
      )}

      {/* Abonos: aplicaciones a otras facturas; facturas: abonos que le han restado */}
      {!anulada && (
        <div id="aplicaciones" className="mb-6 scroll-mt-20">
          <AplicacionesAbono gasto={gasto} puedeEditar={puedePagar} onCambio={loadGasto} />
        </div>
      )}

      {anulando && (
        <ModalAnular
          gasto={gasto}
          onCerrar={() => setAnulando(false)}
          onIrAContabilizar={() => {
            setAnulando(false);
            // Se recarga: la ficha ensena ya el boton Contabilizar con lo que hay ahora.
            loadGasto().then(() => document.getElementById('contabilizacion')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
          }}
          onVolverAAbrir={() => {
            setAnulando(false);
            loadGasto();
          }}
          onAnulada={(contraasiento) => {
            setAnulando(false);
            setRecienGuardada(false);
            setAviso(contraasiento ? 'Factura anulada con un contraasiento: el libro de IVA y los modelos la restan en el periodo de la anulación.' : 'Factura anulada: su asiento y su anotación en el libro de IVA quedan sin efecto.');
            loadGasto();
          }}
        />
      )}
    </div>
  );
}

function ModalAnular({
  gasto,
  onCerrar,
  onAnulada,
  onIrAContabilizar,
  onVolverAAbrir,
}: {
  gasto: GastoDetalle;
  onCerrar: () => void;
  onAnulada: (contraasiento: boolean) => void;
  /** 409 { accion: 'contabilizar' }: factura anterior de un trimestre declarado. */
  onIrAContabilizar: () => void;
  /** 409 de factura cambiada mientras tanto. */
  onVolverAAbrir: () => void;
}) {
  const conContraasiento = gasto.acciones.anular.conContraasiento;
  const [motivo, setMotivo] = useState('');
  const motivoRef = useFocoAlAbrir<HTMLTextAreaElement>();
  const [fecha, setFecha] = useState(hoyIso());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [campo, setCampo] = useState<string | undefined>();
  const [conflicto, setConflicto] = useState<ConflictoGasto | null>(null);
  // El contraasiento no puede ser anterior a la factura (el servidor da 400 en 'fecha').
  const fechaMinima = (gasto.fechaRegistro || gasto.fechaEmision || '').slice(0, 10) || undefined;

  // Escape cierra la ventana, como la de «Registrar pago».
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onCerrar]);

  const anular = async (e: React.FormEvent) => {
    e.preventDefault();
    if (motivo.trim().length < 3) {
      setError('Indica el motivo de la anulación.');
      setCampo('motivo');
      return;
    }
    setGuardando(true);
    setError('');
    setCampo(undefined);
    setConflicto(null);
    try {
      const r = await apiFetch<{ contraasiento: boolean }>(companyPath(`/expense-invoices/${encodeURIComponent(gasto.id)}/anular`), {
        method: 'POST',
        body: JSON.stringify({ motivo: motivo.trim(), ...(conContraasiento && fecha ? { fecha } : {}) }),
      });
      onAnulada(!!r?.contraasiento);
    } catch (err) {
      setError(errorMessage(err));
      setCampo(campoDelError(err));
      setConflicto(conflictoGasto(err));
    } finally {
      setGuardando(false);
    }
  };

  const campoCls =
    'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-accent-600 aria-[invalid=true]:border-red-500 aria-[invalid=true]:bg-red-50';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4" role="presentation" onClick={onCerrar}>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- solo evita que el clic dentro cierre el diálogo; no es un control */}
      <form
        onSubmit={anular}
        role="dialog"
        aria-modal="true"
        aria-labelledby="anular-titulo"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 id="anular-titulo" className="text-lg font-semibold text-slate-900">
            Anular el gasto {gasto.numeroCompleto}
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="p-1.5 text-slate-500 hover:text-slate-900">
            <X size={20} />
          </button>
        </div>
        <p className="mb-4 text-sm text-slate-600">
          {conContraasiento
            ? 'El periodo de la factura está cerrado o declarado: se hará un contraasiento con esta fecha, que resta la factura en el libro de IVA y en los modelos de ese periodo.'
            : 'Su asiento y su anotación en el libro de IVA quedan sin efecto. Después podrás registrarla de nuevo con el mismo número si hace falta.'}
        </p>
        <label htmlFor="anular-motivo" className="mb-1 block text-sm font-medium text-slate-700">
          Motivo *
        </label>
        <textarea ref={motivoRef} id="anular-motivo" rows={3} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-invalid={campo === 'motivo'} className={campoCls} />
        {conContraasiento && (
          <div className="mt-4">
            <label htmlFor="anular-fecha" className="mb-1 block text-sm font-medium text-slate-700">
              Fecha del contraasiento
            </label>
            <input
              id="anular-fecha"
              type="date"
              value={fecha}
              min={fechaMinima}
              onChange={(e) => setFecha(e.target.value)}
              aria-invalid={campo === 'fecha'}
              className={campoCls}
            />
            {fechaMinima && <p className="mt-1 text-xs text-slate-500">No puede ser anterior al {fechaCorta(fechaMinima)}.</p>}
          </div>
        )}
        {error && (
          <div role="alert" className="mt-4 flex flex-col gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            <p>{error}</p>
            {conflicto?.contabilizar && (
              <button type="button" onClick={onIrAContabilizar} className="self-start font-semibold underline">
                Ir a Contabilizar
              </button>
            )}
            {conflicto?.cambiada && (
              <button type="button" onClick={onVolverAAbrir} className="self-start font-semibold underline">
                Volver a abrirla
              </button>
            )}
          </div>
        )}
        <div className="mt-5 flex gap-3">
          <button type="button" onClick={onCerrar} className="flex-1 rounded-lg border border-slate-300 py-2.5 font-semibold text-slate-700 hover:bg-slate-50">
            Cancelar
          </button>
          <button type="submit" disabled={guardando} className="flex-1 rounded-lg bg-rose-600 py-2.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
            {guardando ? 'Anulando...' : 'Anular factura'}
          </button>
        </div>
      </form>
    </div>
  );
}
