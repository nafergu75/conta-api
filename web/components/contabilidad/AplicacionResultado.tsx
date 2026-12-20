'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError, apiFetch, companyPath, errorMessage } from '@/lib/api';
import { getUser, tieneAlgunPermiso } from '@/lib/auth';
import { fechaCorta } from '@/lib/compras';
import { formatoImporte, parseImporte, redondear2 } from '@/lib/moneda';
import { ConfirmationModal } from '@/components/dashboard/ConfirmationModal';
import { Dato, Mensajes, boton, botonSecundario, campo } from '@/app/dashboard/contabilidad/importacion';

/**
 * Cierre del ejercicio > Aplicación del resultado: el reparto que aprueba la
 * junta (reserva legal, voluntarias, dividendos, compensar pérdidas,
 * remanente) sale de la 129 con un asiento en el ejercicio siguiente.
 * GET/POST/DELETE /periodos/cierre/aplicacion-resultado?ejercicio=N.
 */

type Destino = 'reservaLegal' | 'reservasVoluntarias' | 'dividendos' | 'compensacionPerdidas' | 'remanente';

interface VistaAplicacion {
  ejercicio: number;
  resultado: number;
  perdidasAnteriores: number;
  capital: number;
  reservaLegal: number;
  reservaLegalMinima: number;
  propuesta: Record<Destino, number>;
  avisos: string[];
  motivosBloqueo: string[];
  asiento: { asientoId: string; numero: string; fecha: string } | null;
}

const DESTINOS: Array<{ clave: Destino; nombre: string }> = [
  { clave: 'reservaLegal', nombre: 'Reserva legal (112)' },
  { clave: 'reservasVoluntarias', nombre: 'Reservas voluntarias (113)' },
  { clave: 'dividendos', nombre: 'Dividendos (526)' },
  { clave: 'compensacionPerdidas', nombre: 'Compensar pérdidas de años anteriores (121)' },
  { clave: 'remanente', nombre: 'Remanente (120)' },
];

const eur = (n: number) => formatoImporte(n, 'EUR');
const paraEditar = (n: number) => (n ? formatoImporte(n, 'EUR', { sinSimbolo: true }) : '');
/** Importe escrito; vacío cuenta como 0 y lo que no se entiende, NaN. */
const leer = (t: string) => (t.trim() ? parseImporte(t) : 0);

export function AplicacionResultado({ ejercicio, onCambio }: { ejercicio: number; onCambio?: () => void }) {
  const user = getUser();
  const puede = tieneAlgunPermiso(user, ['contabilidad:write']);
  const veAsiento = tieneAlgunPermiso(user, ['contabilidad:read', 'contabilidad:write']);
  const [vista, setVista] = useState<VistaAplicacion | null>(null);
  const [cargando, setCargando] = useState(true);
  const [importes, setImportes] = useState<Record<Destino, string>>({ reservaLegal: '', reservasVoluntarias: '', dividendos: '', compensacionPerdidas: '', remanente: '' });
  const [fecha, setFecha] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  /** 409 que pide confirmar (reserva legal por debajo del mínimo, dividendos con pérdidas). */
  const [confirmar, setConfirmar] = useState('');
  const [anulando, setAnulando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const v = await apiFetch<VistaAplicacion>(companyPath(`/periodos/cierre/aplicacion-resultado?ejercicio=${ejercicio}`));
      setVista(v);
      setImportes({
        reservaLegal: paraEditar(v.propuesta.reservaLegal),
        reservasVoluntarias: paraEditar(v.propuesta.reservasVoluntarias),
        dividendos: paraEditar(v.propuesta.dividendos),
        compensacionPerdidas: paraEditar(v.propuesta.compensacionPerdidas),
        remanente: paraEditar(v.propuesta.remanente),
      });
    } catch (e) {
      setVista(null);
      setError(errorMessage(e));
    } finally {
      setCargando(false);
    }
  }, [ejercicio]);

  useEffect(() => {
    setError('');
    setAviso('');
    setConfirmar('');
    setFecha('');
    cargar();
  }, [cargar]);

  if (!vista) {
    if (cargando) return null;
    return error ? <Mensajes errores={[error]} /> : null;
  }

  const v = vista;
  const perdida = v.resultado < 0;
  const valores = DESTINOS.map((d) => leer(importes[d.clave]));
  const algunoMal = valores.some((n) => Number.isNaN(n) || n < 0);
  const sumaCent = algunoMal ? NaN : valores.reduce((s, n) => s + Math.round(n * 100), 0);
  const diferenciaCent = Math.round(v.resultado * 100) - sumaCent;
  const cuadra = perdida || diferenciaCent === 0;
  const siguiente = ejercicio + 1;

  const apuntar = async (confirmado = false) => {
    setOcupado(true);
    setError('');
    setAviso('');
    try {
      const destino = perdida
        ? {}
        : Object.fromEntries(DESTINOS.map((d, i) => [d.clave, redondear2(valores[i])]));
      const r = await apiFetch<{ asiento: { numero: string; fecha: string } }>(companyPath(`/periodos/cierre/aplicacion-resultado?ejercicio=${ejercicio}`), {
        method: 'POST',
        body: JSON.stringify({ fecha, destino, ...(confirmado ? { confirmar: true } : {}) }),
      });
      setConfirmar('');
      setAviso(`Aplicación del resultado apuntada con el asiento ${r.asiento.numero} del ${fechaCorta(r.asiento.fecha)}.`);
      await cargar();
      onCambio?.();
    } catch (e) {
      const d = e instanceof ApiError && e.detalles && typeof e.detalles === 'object' ? (e.detalles as Record<string, unknown>) : {};
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 409 && d.aviso === 'reserva_legal') {
        const minimo = typeof d.minimo === 'number' ? d.minimo : null;
        setConfirmar(
          `${errorMessage(e)}${minimo !== null ? ` La ley pide destinar al menos ${eur(minimo)} a la reserva legal hasta que llegue al 20 % del capital.` : ''} ¿Apuntarla así igualmente?`,
        );
      } else if (status === 409 && d.aviso === 'dividendos_con_perdidas') {
        setConfirmar(`${errorMessage(e)} ¿Repartir dividendos igualmente?`);
      } else if (status === 400 && typeof d.diferencia === 'number') {
        setError(`${errorMessage(e)} Faltan por repartir ${eur(d.diferencia)}.`);
      } else {
        setError(errorMessage(e));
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
      await apiFetch(companyPath(`/periodos/cierre/aplicacion-resultado?ejercicio=${ejercicio}`), { method: 'DELETE' });
      setAnulando(false);
      setAviso('Aplicación del resultado anulada.');
      await cargar();
      onCambio?.();
    } catch (e) {
      setAnulando(false);
      setError(errorMessage(e));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section className={`space-y-4 rounded-lg border border-slate-200 bg-white p-4 text-sm ${cargando ? 'opacity-60' : ''}`}>
      <div>
        <h2 className="text-base font-semibold text-slate-900">Aplicación del resultado</h2>
        <p className="mt-1 text-slate-600">
          {perdida
            ? `La pérdida de ${ejercicio} pasa de la 129 a resultados negativos de ejercicios anteriores (121) en la fecha de la junta.`
            : `Reparte el beneficio de ${ejercicio} como lo apruebe la junta. El asiento sale de la 129 con la fecha de la junta, que es de ${siguiente}.`}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Dato titulo={perdida ? 'Pérdida' : 'Beneficio'} valor={eur(v.resultado)} tono={perdida ? 'mal' : 'bien'} />
        <Dato titulo="Pérdidas de años anteriores" valor={eur(v.perdidasAnteriores)} />
        <Dato titulo="Capital" valor={eur(v.capital)} />
        <Dato titulo="Reserva legal actual" valor={`${eur(v.reservaLegal)} (mínimo este año: ${eur(v.reservaLegalMinima)})`} />
      </div>

      {v.asiento ? (
        <div className="space-y-3">
          <p>
            Apuntada con el asiento{' '}
            {veAsiento ? (
              <Link href={`/dashboard/motor-contable/${encodeURIComponent(v.asiento.asientoId)}`} className="font-mono font-semibold underline">
                {v.asiento.numero}
              </Link>
            ) : (
              <span className="font-mono font-semibold">{v.asiento.numero}</span>
            )}{' '}
            del {fechaCorta(v.asiento.fecha)}.
          </p>
          <p className="text-slate-600">Mientras exista este asiento no se puede deshacer el cierre de {ejercicio}.</p>
          {puede && (
            <button type="button" disabled={ocupado} onClick={() => setAnulando(true)} className={botonSecundario}>
              Anular la aplicación
            </button>
          )}
          <Mensajes avisos={v.avisos} />
        </div>
      ) : (
        <div className="space-y-4">
          <Mensajes errores={v.motivosBloqueo} avisos={v.avisos} />

          {!perdida && (
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {DESTINOS.map((d) => (
                  <label key={d.clave} className="block text-sm font-medium text-slate-700">
                    {d.nombre}
                    <input
                      value={importes[d.clave]}
                      onChange={(e) => setImportes((o) => ({ ...o, [d.clave]: e.target.value }))}
                      inputMode="decimal"
                      placeholder="0,00"
                      disabled={!puede}
                      className={`${campo} mt-1 block w-full text-right tabular-nums`}
                    />
                  </label>
                ))}
              </div>
              <p
                role="status"
                className={`rounded-lg border p-3 ${
                  algunoMal ? 'border-red-200 bg-red-50 text-red-700' : cuadra ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                {algunoMal
                  ? 'Hay un importe que no se entiende o es negativo.'
                  : cuadra
                    ? `El reparto suma ${eur(sumaCent / 100)}, el beneficio entero.`
                    : diferenciaCent > 0
                      ? `El reparto suma ${eur(sumaCent / 100)}: faltan ${eur(diferenciaCent / 100)} por repartir.`
                      : `El reparto suma ${eur(sumaCent / 100)}: sobran ${eur(-diferenciaCent / 100)}.`}
              </p>
            </div>
          )}

          {puede ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div>
                <label htmlFor={`aplicacion-fecha-${ejercicio}`} className="mb-1 block text-xs font-medium text-slate-700">
                  Fecha de la junta
                </label>
                <input
                  id={`aplicacion-fecha-${ejercicio}`}
                  type="date"
                  value={fecha}
                  min={`${siguiente}-01-01`}
                  max={`${siguiente}-12-31`}
                  onChange={(e) => setFecha(e.target.value)}
                  className={`${campo} w-full sm:w-auto`}
                />
                <p className="mt-1 text-xs text-slate-500">Un día de {siguiente}.</p>
              </div>
              <button
                type="button"
                disabled={ocupado || !fecha || algunoMal || !cuadra || v.motivosBloqueo.length > 0}
                onClick={() => apuntar()}
                className={`${boton} sm:mb-5`}
              >
                {ocupado ? 'Apuntando…' : 'Apuntar la aplicación'}
              </button>
            </div>
          ) : (
            <p className="text-slate-600">Para apuntarla hace falta el permiso de escritura en Contabilidad.</p>
          )}
        </div>
      )}

      {error && <Mensajes errores={[error]} />}
      {aviso && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-800">
          {aviso}
        </p>
      )}

      <ConfirmationModal
        isOpen={!!confirmar}
        title="Revisa el reparto"
        message={confirmar}
        confirmLabel="Apuntar igualmente"
        isLoading={ocupado}
        onConfirm={() => apuntar(true)}
        onCancel={() => setConfirmar('')}
      />
      <ConfirmationModal
        isOpen={anulando}
        title="Anular la aplicación del resultado"
        message={`Se anula el asiento ${v.asiento?.numero ?? ''}. El resultado de ${ejercicio} vuelve a quedar en la 129 y, si hace falta, se podrá deshacer el cierre.`}
        confirmLabel="Anular"
        isDangerous
        isLoading={ocupado}
        onConfirm={anular}
        onCancel={() => setAnulando(false)}
      />
    </section>
  );
}
