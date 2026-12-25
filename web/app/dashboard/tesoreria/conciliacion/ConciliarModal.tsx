'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal } from '@/components/admin/comunes';
import { BuscadorCuenta } from '@/components/contabilidad/BuscadorCuenta';
import { errorMessage } from '@/lib/api';
import { ANIO_GESTORIA, partidasApi, type PartidaVista } from '@/lib/arranque';
import { fechaCorta } from '@/lib/compras';
import { conciliacionApi, type FacturaPropuesta, type Propuestas, type TipoOrigen } from '@/lib/conciliacion';
import { formatoImporte } from '@/lib/moneda';

export interface MovimientoAConciliar {
  id: string;
  fecha: string;
  importe: number;
  concepto: string;
}

type Eleccion = { tipo: TipoOrigen | 'partida_2026'; id: string };

const MENSAJE: Record<Eleccion['tipo'], string> = {
  asiento: 'Movimiento casado con su asiento. No se ha apuntado nada nuevo.',
  factura_ingreso: 'Movimiento conciliado y registrado en la factura de venta.',
  factura_gasto: 'Movimiento conciliado y registrado en la factura de gasto.',
  partida_2026: `Movimiento conciliado con la factura de ${ANIO_GESTORIA}.`,
  cuenta: 'Movimiento conciliado y apuntado en esa cuenta.',
};

/**
 * Conciliar un movimiento eligiendo de una lista: primero el asiento, si el
 * dinero ya está apuntado (solo se enlaza); si no, la factura que cobra o paga;
 * y, sin documento (comisiones, intereses…), la cuenta contable.
 */
export function ConciliarModal({
  movimiento,
  onClose,
  onConciliado,
}: {
  movimiento: MovimientoAConciliar;
  onClose: () => void;
  onConciliado: (mensaje: string) => void;
}) {
  const entra = movimiento.importe > 0;
  const [propuestas, setPropuestas] = useState<Propuestas | null>(null);
  const [partidas, setPartidas] = useState<PartidaVista[]>([]);
  const [buscar, setBuscar] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [elegido, setElegido] = useState<Eleccion | null>(null);
  const [error, setError] = useState('');
  /** No se han podido leer las propuestas al abrir: sin ellas no se sabe si el dinero ya está apuntado. */
  const [falloCarga, setFalloCarga] = useState('');
  const [intento, setIntento] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const primera = useRef(true);

  // Propuestas al abrir y, al escribir en el buscador, las facturas que coinciden.
  useEffect(() => {
    let vivo = true;
    const inicial = primera.current;
    setBuscando(true);
    const espera = setTimeout(
      () => {
        conciliacionApi
          .propuestas(movimiento.id, buscar.trim())
          .then((r) => {
            if (!vivo) return;
            primera.current = false;
            setPropuestas(r);
            setError('');
            setFalloCarga('');
            // Si la factura marcada ya no sale, se desmarca: no se concilia con algo que no se ve.
            setElegido((x) => ((x?.tipo === 'factura_ingreso' || x?.tipo === 'factura_gasto') && !r.facturas.some((f) => f.id === x.id) ? null : x));
            // El asiento que casa va marcado: el único o, entre recibos iguales de varios meses, el de su fecha.
            const [cerca, otro] = r.asientos;
            if (inicial && cerca && (!otro || (cerca.dias <= 5 && otro.dias > cerca.dias))) setElegido({ tipo: 'asiento', id: cerca.id });
          })
          .catch((e) => {
            if (!vivo) return;
            if (inicial) setFalloCarga(errorMessage(e));
            else setError(errorMessage(e));
          })
          .finally(() => vivo && setBuscando(false));
      },
      inicial ? 0 : 300,
    );
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [movimiento.id, buscar, intento]);

  // Facturas que la gestoría dejó pendientes: si la empresa no tiene, el apartado no sale.
  useEffect(() => {
    let vivo = true;
    partidasApi
      .listar({ tipo: entra ? 'COBRO' : 'PAGO', estado: 'ABIERTAS' })
      .then((r) => vivo && setPartidas(r.partidas))
      .catch(() => vivo && setPartidas([]));
    return () => {
      vivo = false;
    };
  }, [entra]);

  const elegida = (tipo: Eleccion['tipo'], id: string) => elegido?.tipo === tipo && elegido.id === id;
  const cuenta = elegido?.tipo === 'cuenta' ? elegido.id : '';

  const guardar = async () => {
    if (!elegido?.id || guardando) return;
    setGuardando(true);
    setError('');
    try {
      if (elegido.tipo === 'partida_2026') await partidasApi.conciliar(movimiento.id, elegido.id);
      else await conciliacionApi.conciliar(movimiento.id, elegido.tipo, elegido.id);
      onConciliado(MENSAJE[elegido.tipo]);
    } catch (e) {
      setError(errorMessage(e));
      setGuardando(false);
    }
  };

  const boton = !elegido?.id
    ? 'Elige con qué conciliarlo'
    : elegido.tipo === 'asiento'
      ? 'Casar con ese asiento'
      : elegido.tipo === 'cuenta'
        ? `Apuntar en la ${elegido.id}`
        : entra
          ? 'Registrar el cobro'
          : 'Registrar el pago';

  return (
    <Modal titulo="Conciliar movimiento" onClose={() => !guardando && onClose()} ancho="max-w-2xl">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg bg-slate-50 p-4">
          <p className="min-w-0 break-words text-sm text-slate-700">
            {movimiento.concepto}
            <span className="block text-xs text-slate-500">
              {fechaCorta(movimiento.fecha)} · {entra ? 'entrada' : 'salida'}
            </span>
          </p>
          <p className="font-mono text-lg font-semibold text-slate-900">{formatoImporte(movimiento.importe)}</p>
        </div>

        {propuestas === null && falloCarga ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
            <p className="min-w-0">No se ha podido mirar con qué casa este movimiento. {falloCarga}</p>
            <button
              type="button"
              onClick={() => {
                setFalloCarga('');
                setIntento((n) => n + 1);
              }}
              className="shrink-0 rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-medium hover:bg-rose-100"
            >
              Reintentar
            </button>
          </div>
        ) : propuestas === null ? (
          <div role="status" className="h-32 animate-pulse rounded-lg bg-slate-100">
            <span className="sr-only">Buscando con qué casa…</span>
          </div>
        ) : (
          <>
            {propuestas.asientos.length > 0 && (
              <Apartado titulo="Ya está apuntado" ayuda="Este dinero ya tiene asiento. Cásalo con él y no se apunta dos veces.">
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {propuestas.asientos.map((a) => (
                    <Opcion key={a.id} marcada={elegida('asiento', a.id)} onElegir={() => setElegido({ tipo: 'asiento', id: a.id })} derecha={fechaCorta(a.fecha)}>
                      {a.descripcion}
                      <span className="block font-mono text-xs text-slate-500">{a.numero}</span>
                    </Opcion>
                  ))}
                </div>
              </Apartado>
            )}

            <Apartado
              titulo={entra ? 'Cobra una factura' : 'Paga una factura'}
              ayuda="Se registra en la factura con la fecha y el importe del movimiento. Salen las que tienen pendiente ese importe o más."
            >
              {propuestas.otraMoneda ? (
                <p className="text-sm text-slate-600">
                  Esta cuenta está en {propuestas.otraMoneda}. Registra {entra ? 'el cobro' : 'el pago'} desde la factura, con su cambio, y vuelve aquí para casar el movimiento con ese
                  asiento.
                </p>
              ) : (
                <>
                  <label htmlFor="conc-buscar" className="sr-only">
                    Buscar factura por número o nombre
                  </label>
                  <input
                    id="conc-buscar"
                    type="search"
                    value={buscar}
                    onChange={(e) => {
                      setBuscar(e.target.value);
                      setElegido((x) => (x?.tipo === 'factura_ingreso' || x?.tipo === 'factura_gasto' ? null : x));
                    }}
                    placeholder="Buscar por número o nombre"
                    className="mb-2 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                  <div aria-busy={buscando} aria-live="polite">
                    {propuestas.facturas.length === 0 ? (
                      <p className="text-sm text-slate-500">
                        {buscar.trim() ? 'Ninguna factura pendiente coincide.' : 'No hay ninguna factura pendiente por ese importe o más.'}
                      </p>
                    ) : (
                      <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                        {propuestas.facturas.map((f) => (
                          <Opcion
                            key={f.id}
                            marcada={elegida(f.tipoOrigen, f.id)}
                            onElegir={() => setElegido({ tipo: f.tipoOrigen, id: f.id })}
                            derecha={formatoImporte(f.pendiente)}
                            nota={f.exacta ? 'Mismo importe' : entra ? 'Cobro parcial' : 'Pago parcial'}
                          >
                            {f.tercero}
                            <span className="block text-xs text-slate-500">{detalleFactura(f)}</span>
                          </Opcion>
                        ))}
                      </div>
                    )}
                    {propuestas.hayMasFacturas && <p className="mt-1 text-xs text-slate-500">Hay más: búscala por su número o por el nombre.</p>}
                  </div>
                </>
              )}
            </Apartado>

            {partidas.length > 0 && (
              <Apartado titulo={`Factura de ${ANIO_GESTORIA} de la gestoría`}>
                <label htmlFor="conc-partida" className="sr-only">
                  Factura de {ANIO_GESTORIA}
                </label>
                <select
                  id="conc-partida"
                  value={elegido?.tipo === 'partida_2026' ? elegido.id : ''}
                  onChange={(e) => setElegido(e.target.value ? { tipo: 'partida_2026', id: e.target.value } : null)}
                  className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                >
                  <option value="">Elige la factura…</option>
                  {partidas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.tercero || p.subcuenta} · {p.sinDetalle ? 'saldo sin detalle' : p.numeroDocumento} · queda {formatoImporte(p.pendiente)}
                    </option>
                  ))}
                </select>
              </Apartado>
            )}

            <Apartado titulo="Sin factura" ayuda="Comisiones (626), intereses (662 o 769)… Si no sabes qué es, la 555 lo deja pendiente de aclarar.">
              <label htmlFor="conc-cuenta" className="text-sm text-slate-700">
                Cuenta contable
              </label>
              <BuscadorCuenta
                id="conc-cuenta"
                valor={cuenta}
                placeholder="626 o «comisiones»"
                onCambiar={(codigo) => setElegido((x) => (codigo ? { tipo: 'cuenta', id: codigo } : x?.tipo === 'cuenta' ? null : x))}
              />
            </Apartado>
          </>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-900 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={guardar}
            disabled={!elegido?.id || guardando}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-50"
          >
            {guardando ? 'Guardando…' : boton}
          </button>
        </div>
      </div>
    </Modal>
  );
}

const detalleFactura = (f: FacturaPropuesta): string =>
  [f.numero, f.numeroProveedor && f.numeroProveedor !== f.numero ? `su n.º ${f.numeroProveedor}` : '', fechaCorta(f.fecha)].filter(Boolean).join(' · ');

function Apartado({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-sm font-semibold text-slate-900">{titulo}</legend>
      {ayuda && <p className="mb-2 mt-0.5 text-xs text-slate-500">{ayuda}</p>}
      {children}
    </fieldset>
  );
}

function Opcion({ marcada, onElegir, derecha, nota, children }: { marcada: boolean; onElegir: () => void; derecha: string; nota?: string; children: ReactNode }) {
  return (
    <label className={`flex cursor-pointer items-start gap-3 px-3 py-2 text-sm ${marcada ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
      <input type="radio" name="conc-opcion" checked={marcada} onChange={onElegir} className="mt-1" />
      <span className="min-w-0 flex-1 break-words text-slate-900">{children}</span>
      <span className="shrink-0 text-right text-slate-900">
        {derecha}
        {nota && <span className="block text-xs text-slate-500">{nota}</span>}
      </span>
    </label>
  );
}
