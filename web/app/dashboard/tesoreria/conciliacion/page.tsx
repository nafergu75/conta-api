'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { apiFetch, companyPath, errorMessage } from '@/lib/api';
import { getUser, tieneAlgunPermiso } from '@/lib/auth';
import { mensajeSinAcceso, PantallaSinAcceso } from '@/components/dashboard/SinAcceso';
import { conciliacionApi } from '@/lib/conciliacion';
import { conQueSeConcilio } from '@/lib/referenciaConciliacion';
import { ConfirmationModal } from '@/components/dashboard/ConfirmationModal';
import { TablaMovimientos } from '../components/TablaMovimientos';
import { ConciliarModal } from './ConciliarModal';

interface CuentaBancaria {
  id: string;
  iban: string;
  bancoNombre?: string;
  estado: string;
}

/** El servidor devuelve como mucho estos movimientos, los más recientes (CAL-13). */
const TOPE_MOVIMIENTOS = 1000;

interface Movimiento {
  id: string;
  fecha: string;
  importe: number;
  concepto: string;
  estado: 'pendiente' | 'conciliado' | 'rechazado';
  /** Con qué está conciliado (asiento:…, cobro:…, subcuenta:…). */
  referencia?: string;
  tipo?: 'entrada' | 'salida' | 'desconocido';
}

function ConciliacionPageInner() {
  const searchParams = useSearchParams();
  const cuentaParam = searchParams.get('cuenta');

  const [cuentas, setCuentas] = useState<CuentaBancaria[]>([]);
  const [selectedCuenta, setSelectedCuenta] = useState<string>(cuentaParam || '');
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtroEstado, setFiltroEstado] = useState<'pendiente' | 'conciliado' | 'todos'>('pendiente');
  const [modalMovimiento, setModalMovimiento] = useState<Movimiento | null>(null);
  const [aDeshacer, setADeshacer] = useState<Movimiento | null>(null);
  const [deshaciendo, setDeshaciendo] = useState(false);
  const [errorCarga, setErrorCarga] = useState('');
  const [aviso, setAviso] = useState('');
  const [sinAcceso, setSinAcceso] = useState<string | null>(null);
  /** Las cuentas no han cargado: no se sabe si hay o no. */
  const [falloCuentas, setFalloCuentas] = useState(false);
  // La sesion vive en localStorage: se lee tras montar. Conciliar y deshacer piden tesoreria:write.
  const [puedeConciliar, setPuedeConciliar] = useState(false);

  useEffect(() => {
    setPuedeConciliar(tieneAlgunPermiso(getUser(), ['tesoreria:write']));
    fetchCuentas();
  }, []);

  useEffect(() => {
    if (selectedCuenta) {
      fetchMovimientos();
    }
  }, [selectedCuenta, filtroEstado]);

  const fetchCuentas = async () => {
    try {
      const cuentasActivas = (await apiFetch<CuentaBancaria[]>(companyPath('/treasury/bank-accounts'))) || [];
      setCuentas(cuentasActivas);
      if (cuentaParam) {
        setSelectedCuenta(cuentaParam);
      } else if (cuentasActivas.length > 0) {
        setSelectedCuenta(cuentasActivas[0].id);
      }
    } catch (error) {
      const sin = mensajeSinAcceso(error);
      if (sin) setSinAcceso(sin);
      else {
        setErrorCarga(errorMessage(error));
        setFalloCuentas(true);
      }
    }
  };

  const fetchMovimientos = async () => {
    if (!selectedCuenta) return;
    setLoading(true);
    try {
      let path = `/treasury/bank-accounts/${selectedCuenta}/movements`;
      if (filtroEstado !== 'todos') {
        path += `?estado=${filtroEstado}`;
      }
      setMovimientos((await apiFetch<Movimiento[]>(companyPath(path))) || []);
    } catch (error) {
      const sin = mensajeSinAcceso(error);
      if (sin) setSinAcceso(sin);
      else setErrorCarga(errorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const deshacer = async () => {
    if (!aDeshacer) return;
    setDeshaciendo(true);
    setErrorCarga('');
    setAviso('');
    try {
      await conciliacionApi.deshacer(aDeshacer.id);
      setAviso('Conciliación deshecha: el movimiento vuelve a estar pendiente.');
      fetchMovimientos();
    } catch (error) {
      setErrorCarga(errorMessage(error));
    } finally {
      setDeshaciendo(false);
      setADeshacer(null);
    }
  };

  if (sinAcceso) return <PantallaSinAcceso titulo="Conciliación bancaria" mensaje={sinAcceso} />;

  return (
    <>
      <div className="space-y-6">
        {errorCarga && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {errorCarga}
          </div>
        )}
        {aviso && (
          <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            {aviso}
          </div>
        )}
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Conciliación Bancaria</h1>
          <p className="mt-2 text-slate-600">
            {puedeConciliar
              ? 'Reconcilia movimientos bancarios con facturas y asientos contables'
              : 'Consulta qué movimientos del banco están conciliados y cuáles siguen pendientes'}
          </p>
        </div>

        {falloCuentas ? null : cuentas.length === 0 ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-center">
            <p className="text-sm text-amber-900">
              No hay cuentas bancarias. Debes crear una cuenta en la sección de
              <Link href="/dashboard/tesoreria/cuentas" className="font-medium underline">
                {' '}
                Cuentas Bancarias
              </Link>
              .
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Selecciona una cuenta</span>
                <select
                  value={selectedCuenta}
                  onChange={(e) => setSelectedCuenta(e.target.value)}
                  className="mt-2 block w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                >
                  {cuentas.map((cuenta) => (
                    <option key={cuenta.id} value={cuenta.id}>
                      {cuenta.bancoNombre || 'Cuenta'} - {cuenta.iban}
                    </option>
                  ))}
                </select>
              </label>

              {selectedCuenta && (
                <div className="flex gap-2">
                  <button
                    onClick={() => setFiltroEstado('pendiente')}
                    className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                      filtroEstado === 'pendiente'
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Pendientes
                  </button>
                  <button
                    onClick={() => setFiltroEstado('conciliado')}
                    className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                      filtroEstado === 'conciliado'
                        ? 'bg-green-600 text-white'
                        : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Conciliados
                  </button>
                  <button
                    onClick={() => setFiltroEstado('todos')}
                    className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
                      filtroEstado === 'todos'
                        ? 'bg-slate-600 text-white'
                        : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Todos
                  </button>
                </div>
              )}
            </div>

            {selectedCuenta && !loading && movimientos.length >= TOPE_MOVIMIENTOS && (
              <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
                Se muestran los {TOPE_MOVIMIENTOS.toLocaleString('es-ES')} movimientos más recientes. Los anteriores no
                aparecen en esta lista.
              </p>
            )}

            {selectedCuenta && (
              <TablaMovimientos
                movimientos={movimientos}
                onConciliar={
                  puedeConciliar
                    ? (id) => {
                        setErrorCarga('');
                        setAviso('');
                        setModalMovimiento(movimientos.find((m) => m.id === id) ?? null);
                      }
                    : undefined
                }
                onDeshacer={puedeConciliar ? (id) => setADeshacer(movimientos.find((m) => m.id === id) ?? null) : undefined}
                loading={loading}
              />
            )}
          </>
        )}
      </div>

      {modalMovimiento && (
        <ConciliarModal
          key={modalMovimiento.id}
          movimiento={modalMovimiento}
          onClose={() => setModalMovimiento(null)}
          onConciliado={(mensaje) => {
            setModalMovimiento(null);
            setAviso(mensaje);
            fetchMovimientos();
          }}
        />
      )}

      <ConfirmationModal
        isOpen={aDeshacer !== null}
        title="Deshacer la conciliación"
        message={
          aDeshacer?.referencia?.startsWith('subcuenta:')
            ? `Se anula el asiento que se creó en la ${conQueSeConcilio(aDeshacer.referencia).texto.toLowerCase()} y el movimiento vuelve a estar pendiente.`
            : 'El movimiento se suelta de su asiento y vuelve a estar pendiente. El asiento no se toca.'
        }
        confirmLabel="Deshacer"
        isLoading={deshaciendo}
        onConfirm={deshacer}
        onCancel={() => setADeshacer(null)}
      />
    </>
  );
}

export default function ConciliacionPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Cargando...</div>}>
      <ConciliacionPageInner />
    </Suspense>
  );
}
