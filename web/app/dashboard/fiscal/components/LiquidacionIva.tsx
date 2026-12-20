'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError, apiFetch, companyPath, errorMessage } from '@/lib/api';
import { getUser, tieneAlgunPermiso } from '@/lib/auth';
import { fechaCorta } from '@/lib/compras';
import { formatoImporte } from '@/lib/moneda';
import { ConfirmationModal } from '@/components/dashboard/ConfirmationModal';

/**
 * 303 presentado: asiento de liquidación del IVA del periodo (las 472 y 477 a
 * la 4750 o la 4700). GET/POST /tax-models/303/liquidacion-iva (y /anular).
 */

export interface LineaAsiento {
  cuenta: string;
  nombre: string;
  debe: number;
  haber: number;
}

export interface AsientoHecho {
  asientoId: string;
  numero: string;
  fecha: string;
}

interface VistaLiquidacion {
  ejercicio: number;
  periodo: string;
  fechaPorDefecto: string;
  presentado: boolean;
  lineas: LineaAsiento[];
  repercutido: number;
  soportado: number;
  resultadoContable: number;
  resultado303: number;
  diferencia: number;
  motivosBloqueo: string[];
  asiento: AsientoHecho | null;
  descuadrado: boolean;
}

const eur = (n: number) => formatoImporte(n, 'EUR');

/** details del error del backend, como objeto (o vacío). */
export function detallesDe(e: unknown): Record<string, unknown> {
  const d = e instanceof ApiError ? e.detalles : undefined;
  return d && typeof d === 'object' ? (d as Record<string, unknown>) : {};
}

const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Tabla cuenta / debe / haber de un asiento propuesto, con totales. */
export function TablaAsiento({ lineas }: { lineas: LineaAsiento[] }) {
  const debe = lineas.reduce((s, l) => s + l.debe, 0);
  const haber = lineas.reduce((s, l) => s + l.haber, 0);
  const importe = (n: number) => (n ? formatoImporte(n, 'EUR', { sinSimbolo: true }) : '');
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full min-w-[480px] text-sm">
        <thead className="bg-slate-50 text-left text-slate-500">
          <tr>
            <th className="px-3 py-2 font-medium">Cuenta</th>
            <th className="px-3 py-2 font-medium">Nombre</th>
            <th className="px-3 py-2 text-right font-medium">Debe</th>
            <th className="px-3 py-2 text-right font-medium">Haber</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-slate-900">
          {lineas.map((l, i) => (
            <tr key={`${l.cuenta}-${i}`}>
              <td className="px-3 py-1.5 font-mono">{l.cuenta}</td>
              <td className="px-3 py-1.5 text-slate-700">{l.nombre}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{importe(l.debe)}</td>
              <td className="px-3 py-1.5 text-right tabular-nums">{importe(l.haber)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot className="bg-slate-50 font-semibold text-slate-900">
          <tr>
            <td className="px-3 py-2" colSpan={2}>
              Total
            </td>
            <td className="px-3 py-2 text-right tabular-nums">{formatoImporte(debe, 'EUR', { sinSimbolo: true })}</td>
            <td className="px-3 py-2 text-right tabular-nums">{formatoImporte(haber, 'EUR', { sinSimbolo: true })}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** Número del asiento, con enlace si la persona puede ver la contabilidad. */
export function EnlaceAsiento({ asiento, veAsiento }: { asiento: AsientoHecho; veAsiento: boolean }) {
  return veAsiento ? (
    <Link href={`/dashboard/motor-contable/${encodeURIComponent(asiento.asientoId)}`} className="font-mono font-semibold underline">
      {asiento.numero}
    </Link>
  ) : (
    <span className="font-mono font-semibold">{asiento.numero}</span>
  );
}

export function LiquidacionIva({ ejercicio, periodo, recarga = 0 }: { ejercicio: number; periodo: string; recarga?: number }) {
  const user = getUser();
  const puede = tieneAlgunPermiso(user, ['impuestos:write', 'contabilidad:write']);
  const veAsiento = tieneAlgunPermiso(user, ['contabilidad:read', 'contabilidad:write']);
  const [vista, setVista] = useState<VistaLiquidacion | null>(null);
  const [cargando, setCargando] = useState(true);
  const [fecha, setFecha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  /** 409 por diferencias: la explicación, y se ofrece «Apuntar igualmente». */
  const [diferencias, setDiferencias] = useState('');
  /** 400 por periodo cerrado o bloqueado: hay que elegir otra fecha. */
  const [pideFecha, setPideFecha] = useState(false);
  const [anulando, setAnulando] = useState(false);
  const [fechaAnular, setFechaAnular] = useState('');
  const [pideFechaAnular, setPideFechaAnular] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setVista(await apiFetch<VistaLiquidacion>(companyPath(`/tax-models/303/liquidacion-iva?ejercicio=${ejercicio}&periodo=${encodeURIComponent(periodo)}`)));
    } catch (e) {
      setVista(null);
      setError(errorMessage(e));
    } finally {
      setCargando(false);
    }
  }, [ejercicio, periodo]);

  useEffect(() => {
    setError('');
    setAviso('');
    setDiferencias('');
    setPideFecha(false);
    setPideFechaAnular(false);
    setFecha('');
    setFechaAnular('');
    cargar();
  }, [cargar, recarga]);

  const apuntar = async (aceptarDiferencias = false) => {
    setOcupado(true);
    setError('');
    setAviso('');
    setDiferencias('');
    try {
      const r = await apiFetch<{ asiento: AsientoHecho }>(companyPath('/tax-models/303/liquidacion-iva'), {
        method: 'POST',
        body: JSON.stringify({ ejercicio, periodo, ...(fecha ? { fecha } : {}), ...(aceptarDiferencias ? { aceptarDiferencias: true } : {}) }),
      });
      setPideFecha(false);
      setAviso(`Liquidación apuntada con el asiento ${r.asiento.numero} del ${fechaCorta(r.asiento.fecha)}.`);
      await cargar();
    } catch (e) {
      const d = detallesDe(e);
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 409 && d.motivo === 'descuadre_303') {
        const [cont, mod, dif] = [numero(d.contabilidad), numero(d.modelo), numero(d.diferencia)];
        setDiferencias(
          cont !== null && mod !== null
            ? `La contabilidad da ${eur(cont)} y el 303 presentado, ${eur(mod)}${dif !== null ? ` (${eur(dif)} de diferencia)` : ''}. Suele ser una factura del periodo que se ha cambiado o apuntado fuera de plazo. Revísalo o apunta la liquidación igualmente con lo que dice la contabilidad.`
            : `${errorMessage(e)} Revísalo o apunta la liquidación igualmente.`,
        );
      } else if (status === 409 && d.motivo === 'sin_saldo_4700') {
        setDiferencias(`${errorMessage(e)} Puedes revisarlo o apuntar la liquidación igualmente.`);
      } else if (status === 400) {
        setPideFecha(true);
        setError(`${errorMessage(e)} Elige otra fecha, en un mes abierto, y vuelve a apuntarla.`);
      } else {
        setError(errorMessage(e));
        if (d.motivo === 'ya_liquidado') await cargar();
      }
    } finally {
      setOcupado(false);
    }
  };

  const anular = async () => {
    setOcupado(true);
    setError('');
    setAviso('');
    try {
      const r = await apiFetch<{ revertido: boolean; contraasiento: { id: string; numero: string } | null }>(companyPath('/tax-models/303/liquidacion-iva/anular'), {
        method: 'POST',
        body: JSON.stringify({ ejercicio, periodo, ...(fechaAnular ? { fecha: fechaAnular } : {}) }),
      });
      setAnulando(false);
      setPideFechaAnular(false);
      setFechaAnular('');
      setAviso(r.contraasiento ? `Liquidación anulada con el contraasiento ${r.contraasiento.numero}.` : 'Liquidación anulada.');
      await cargar();
    } catch (e) {
      setAnulando(false);
      if (e instanceof ApiError && e.status === 400) {
        setPideFechaAnular(true);
        setError(`${errorMessage(e)} Elige la fecha del contraasiento, en un mes abierto, y vuelve a anular.`);
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setOcupado(false);
    }
  };

  if (!vista) {
    if (cargando) return null;
    return error ? (
      <section className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <h2 className="font-semibold">Liquidación del IVA en la contabilidad</h2>
        <p className="mt-1">{error}</p>
      </section>
    ) : null;
  }

  const v = vista;
  const hayDiferencia = Math.round(v.diferencia * 100) !== 0;

  return (
    <section className={`space-y-4 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-800 md:p-6 ${cargando ? 'opacity-60' : ''}`}>
      <div>
        <h2 className="text-base font-semibold text-slate-900">Liquidación del IVA en la contabilidad</h2>
        <p className="mt-1 text-slate-600">
          Con el 303 presentado, este asiento salda las cuentas de IVA del periodo (472 y 477) contra Hacienda. Así el saldo de la contabilidad coincide con lo
          declarado.
        </p>
      </div>

      {v.asiento ? (
        <div className="space-y-3">
          <p>
            Apuntada con el asiento <EnlaceAsiento asiento={v.asiento} veAsiento={veAsiento} /> del {fechaCorta(v.asiento.fecha)}.
          </p>
          {v.descuadrado && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">
              El 303 o la contabilidad han cambiado desde que se apuntó: anula la liquidación y vuelve a apuntarla.
            </p>
          )}
          {puede && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              {pideFechaAnular && (
                <div>
                  <label htmlFor={`liq-iva-anular-${periodo}`} className="mb-1 block text-xs font-medium text-slate-700">
                    Fecha del contraasiento
                  </label>
                  <input
                    id={`liq-iva-anular-${periodo}`}
                    type="date"
                    value={fechaAnular}
                    onChange={(e) => setFechaAnular(e.target.value)}
                    className="w-full rounded-lg border border-amber-400 bg-white px-3 py-2 text-sm sm:w-auto"
                  />
                </div>
              )}
              <button
                type="button"
                disabled={ocupado}
                onClick={() => setAnulando(true)}
                className="self-start rounded-lg border border-red-300 px-4 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
              >
                Anular
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Según la contabilidad</p>
              <p className="mt-1 text-base font-semibold tabular-nums">{eur(v.resultadoContable)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Casilla [46] del 303</p>
              <p className="mt-1 text-base font-semibold tabular-nums">{eur(v.resultado303)}</p>
            </div>
            <div className={`rounded-lg border p-3 ${hayDiferencia ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`}>
              <p className="text-xs text-slate-500">Diferencia</p>
              <p className={`mt-1 text-base font-semibold tabular-nums ${hayDiferencia ? 'text-amber-800' : 'text-emerald-700'}`}>
                {hayDiferencia ? eur(v.diferencia) : 'Cuadra'}
              </p>
            </div>
          </div>

          {v.lineas.length > 0 && (
            <div>
              <p className="mb-2 font-medium text-slate-900">Asiento que se va a apuntar</p>
              <TablaAsiento lineas={v.lineas} />
            </div>
          )}

          {v.motivosBloqueo.length > 0 && (
            <ul role="alert" className="list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 pl-8 text-amber-900">
              {v.motivosBloqueo.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}

          {puede ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div>
                <label htmlFor={`liq-iva-fecha-${periodo}`} className="mb-1 block text-xs font-medium text-slate-700">
                  Fecha del asiento
                </label>
                <input
                  id={`liq-iva-fecha-${periodo}`}
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className={`w-full rounded-lg border bg-white px-3 py-2 text-sm sm:w-auto ${pideFecha ? 'border-amber-400' : 'border-slate-300'}`}
                />
                <p className="mt-1 text-xs text-slate-500">
                  Vacía: {v.fechaPorDefecto ? `el ${fechaCorta(v.fechaPorDefecto)}` : 'el último día del periodo'}.
                </p>
              </div>
              <button
                type="button"
                disabled={ocupado || v.motivosBloqueo.length > 0}
                onClick={() => apuntar()}
                className="self-start rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50 sm:mb-5"
              >
                {ocupado ? 'Apuntando…' : 'Apuntar la liquidación'}
              </button>
            </div>
          ) : (
            <p className="text-slate-600">Para apuntarla hace falta el permiso de escritura en Impuestos o en Contabilidad.</p>
          )}
        </div>
      )}

      {diferencias && (
        <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
          <p>{diferencias}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={ocupado}
              onClick={() => apuntar(true)}
              className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
            >
              Apuntar igualmente
            </button>
            <button type="button" disabled={ocupado} onClick={() => setDiferencias('')} className="font-medium text-amber-900 hover:underline">
              Cancelar
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">
          {error}
        </p>
      )}
      {aviso && (
        <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-green-800">
          {aviso}
        </p>
      )}

      <ConfirmationModal
        isOpen={anulando}
        title="Anular la liquidación del IVA"
        message={`Se anula el asiento ${v.asiento?.numero ?? ''} y las cuentas de IVA del periodo vuelven a quedar con su saldo.`}
        confirmLabel="Anular"
        isDangerous
        isLoading={ocupado}
        onConfirm={anular}
        onCancel={() => setAnulando(false)}
      />
    </section>
  );
}
