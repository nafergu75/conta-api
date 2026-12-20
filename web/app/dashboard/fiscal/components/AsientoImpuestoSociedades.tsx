'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch, companyPath, errorMessage } from '@/lib/api';
import { getUser, tieneAlgunPermiso } from '@/lib/auth';
import { fechaCorta } from '@/lib/compras';
import { formatoImporte } from '@/lib/moneda';
import { ConfirmationModal } from '@/components/dashboard/ConfirmationModal';
import { detallesDe, EnlaceAsiento, TablaAsiento, type AsientoHecho, type LineaAsiento } from './LiquidacionIva';

/**
 * Modelo 200: asiento del gasto por Impuesto sobre Sociedades del ejercicio
 * (las cuentas las decide el servidor; aquí solo se enseñan). GET/POST /tax-models/200/asiento-impuesto (y /anular). Lleva las mismas
 * opciones que el borrador de la pantalla, para que la cuota sea la misma.
 */

interface VistaAsientoIS {
  ejercicio: number;
  fecha: string;
  cuota: number;
  tipo: unknown;
  saldo473: number;
  lineas: LineaAsiento[];
  avisos: string[];
  motivosBloqueo: string[];
  asiento: AsientoHecho | null;
  descuadrado: boolean;
}

const eur = (n: number) => formatoImporte(n, 'EUR');

export function AsientoImpuestoSociedades({
  ejercicio,
  opciones,
  recarga = 0,
}: {
  ejercicio: number;
  /** Las opciones del borrador (incnAnterior, bins, pf1...), como texto. */
  opciones: Record<string, string>;
  recarga?: number;
}) {
  const user = getUser();
  const puede = tieneAlgunPermiso(user, ['impuestos:write', 'contabilidad:write']);
  const veAsiento = tieneAlgunPermiso(user, ['contabilidad:read', 'contabilidad:write']);
  const [vista, setVista] = useState<VistaAsientoIS | null>(null);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  /** 409 descuadre_473: la explicación, y se ofrece «Apuntar igualmente». */
  const [diferencias, setDiferencias] = useState('');
  const [anulando, setAnulando] = useState(false);

  // Clave estable de las opciones (el objeto se crea en cada render).
  const query = new URLSearchParams(opciones).toString();

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setVista(await apiFetch<VistaAsientoIS>(companyPath(`/tax-models/200/asiento-impuesto?ejercicio=${ejercicio}${query ? `&${query}` : ''}`)));
    } catch (e) {
      setVista(null);
      setError(errorMessage(e));
    } finally {
      setCargando(false);
    }
  }, [ejercicio, query]);

  useEffect(() => {
    setError('');
    setAviso('');
    setDiferencias('');
    cargar();
  }, [cargar, recarga]);

  const apuntar = async (aceptarDiferencias = false) => {
    setOcupado(true);
    setError('');
    setAviso('');
    setDiferencias('');
    try {
      const r = await apiFetch<{ asiento: AsientoHecho }>(companyPath('/tax-models/200/asiento-impuesto'), {
        method: 'POST',
        body: JSON.stringify({ ejercicio, opciones: Object.fromEntries(new URLSearchParams(query)), ...(aceptarDiferencias ? { aceptarDiferencias: true } : {}) }),
      });
      setAviso(`Impuesto apuntado con el asiento ${r.asiento.numero} del ${fechaCorta(r.asiento.fecha)}.`);
      await cargar();
    } catch (e) {
      const d = detallesDe(e);
      if (e instanceof ApiError && e.status === 409 && d.motivo === 'descuadre_473') {
        setDiferencias(`${errorMessage(e)} Revisa las retenciones y los pagos fraccionados de arriba, o apunta el impuesto igualmente.`);
      } else {
        setError(errorMessage(e));
        if (d.motivo === 'ya_contabilizado') await cargar();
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
      await apiFetch(companyPath('/tax-models/200/asiento-impuesto/anular'), { method: 'POST', body: JSON.stringify({ ejercicio }) });
      setAnulando(false);
      setAviso('Asiento del impuesto anulado.');
      await cargar();
    } catch (e) {
      setAnulando(false);
      setError(errorMessage(e));
    } finally {
      setOcupado(false);
    }
  };

  if (!vista) {
    if (cargando) return null;
    return error ? (
      <section className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <h2 className="font-semibold">Asiento del impuesto</h2>
        <p className="mt-1">{error}</p>
      </section>
    ) : null;
  }

  const v = vista;

  return (
    <section className={`space-y-4 rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-800 md:p-6 ${cargando ? 'opacity-60' : ''}`}>
      <div>
        <h2 className="text-base font-semibold text-slate-900">Asiento del impuesto</h2>
        <p className="mt-1 text-slate-600">
          Apunta en la contabilidad de {v.ejercicio} el gasto por Impuesto sobre Sociedades, con los datos de arriba. Si los cambias, pulsa «Recalcular» antes de
          apuntarlo.
        </p>
      </div>

      {v.asiento ? (
        <div className="space-y-3">
          <p>
            Apuntado con el asiento <EnlaceAsiento asiento={v.asiento} veAsiento={veAsiento} /> del {fechaCorta(v.asiento.fecha)}.
          </p>
          {v.descuadrado && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-700">
              El borrador o la contabilidad han cambiado desde que se apuntó: anula el asiento y vuelve a apuntarlo.
            </p>
          )}
          {puede && (
            <button
              type="button"
              disabled={ocupado}
              onClick={() => setAnulando(true)}
              className="rounded-lg border border-red-300 px-4 py-2 font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              Anular
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Cuota del impuesto</p>
              <p className="mt-1 text-base font-semibold tabular-nums">{eur(v.cuota)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Saldo de la 473 (retenciones y pagos a cuenta)</p>
              <p className="mt-1 text-base font-semibold tabular-nums">{eur(v.saldo473)}</p>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-500">Fecha del asiento</p>
              <p className="mt-1 text-base font-semibold tabular-nums">{fechaCorta(v.fecha)}</p>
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
            <button
              type="button"
              disabled={ocupado || v.motivosBloqueo.length > 0}
              onClick={() => apuntar()}
              className="rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {ocupado ? 'Apuntando…' : 'Apuntar el impuesto'}
            </button>
          ) : (
            <p className="text-slate-600">Para apuntarlo hace falta el permiso de escritura en Impuestos o en Contabilidad.</p>
          )}
        </div>
      )}

      {v.avisos.length > 0 && (
        <ul className="list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 pl-8 text-amber-800">
          {v.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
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
        title="Anular el asiento del impuesto"
        message={`Se borra el asiento ${v.asiento?.numero ?? ''} del Impuesto sobre Sociedades de ${v.ejercicio}.`}
        confirmLabel="Anular"
        isDangerous
        isLoading={ocupado}
        onConfirm={anular}
        onCancel={() => setAnulando(false)}
      />
    </section>
  );
}
