'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowCounterClockwise, ArrowRight, CheckCircle, LockKey, LockKeyOpen } from '@phosphor-icons/react';
import { Tooltip } from '@/app/dashboard/components/Tooltip';
import { ApiError, apiFetch, companyPath, errorMessage } from '@/lib/api';
import { getUser, tieneAlgunPermiso } from '@/lib/auth';
import { boton, botonSecundario, campo, Dato, eur, fechaEs, Mensajes, num } from '../importacion';
import SelectorAnio from '@/components/SelectorAnio';
import { anioDeTexto, anioEspana, rangoAnios } from '@/lib/anios';
import { useAniosEmpresa } from '@/lib/useAniosEmpresa';
import { AplicacionResultado } from '@/components/contabilidad/AplicacionResultado';
import { avisosQueConfirmar, cuerpoCierre, faltaConfirmarAvisos, puedeConfirmarCierre, TEXTO_CASILLA_AVISOS } from '@/lib/cierreEjercicio';

/**
 * Cierre del ejercicio y traspaso de saldos: regularizacion (6/7 a la 129),
 * cierre de las cuentas de balance y apertura del ejercicio siguiente.
 */

interface Linea {
  cuenta: string;
  nombre: string;
  debe: number;
  haber: number;
}

interface VistaCierre {
  ejercicio: number;
  estado: 'ABIERTO' | 'CERRADO';
  ingresos: number;
  gastos: number;
  resultado: number;
  resultadoAnteriores: number;
  periodosAbiertos: number;
  bancos: { exigido: boolean; cuadra: boolean; descuadradas: number };
  borradores?: { total: number; efectoResultado: number; enlace: string };
  asientos: Array<{ tipo: 'REGULARIZACION' | 'CIERRE' | 'APERTURA'; fecha: string; concepto: string; lineas: Linea[]; debe: number; haber: number }>;
  cierreExistente: Array<{ id: string; numero: string; tipo: string; fecha: string }>;
  siguiente: { ejercicio: number; existe: boolean; apertura: { id: string; numero: string } | null; otrosAsientos: number; cerrado: boolean };
  avisos: string[];
  /** D10: los avisos que hay que confirmar con la casilla para poder cerrar. */
  avisosAConfirmar?: string[];
  motivosBloqueo: string[];
  puedeCerrar: boolean;
  puedeDeshacer: boolean;
  motivoNoDeshacer: string | null;
  /**
   * Adonde ir en vez de deshacer: en un ejercicio cerrado sin asientos que se
   * puede reabrir, Configuracion > Ejercicios y periodos.
   */
  enlaceNoDeshacer?: string | null;
}

/** Solo rutas de la propia app (el enlace lo da el servidor). */
const enlaceInterno = (e: string | null | undefined) => (e && e.startsWith('/dashboard/') ? e : null);

const NOMBRE_TIPO: Record<string, string> = {
  REGULARIZACION: 'Regularización',
  CIERRE: 'Cierre',
  APERTURA: 'Apertura',
};

export default function CierreEjercicioPage() {
  // Cerrar el ejercicio y deshacer el cierre: solo el administrador de la empresa (admin:empresa).
  const puedeCerrar = tieneAlgunPermiso(getUser(), ['admin:empresa']);
  // Año en curso en España, calculado al abrir la pantalla (no al cargar el módulo).
  const anioActual = anioEspana();
  const aniosEmpresa = useAniosEmpresa();
  // Por defecto, el año pasado, pero nunca antes del primer ejercicio dado de alta
  // (una empresa que empieza este año abre este año); sin ejercicios, el actual.
  const primerAlta = aniosEmpresa.ejercicios.length ? Math.min(...aniosEmpresa.ejercicios.map((e) => e.anio)) : null;
  const porDefecto = primerAlta === null ? anioActual : Math.max(primerAlta, anioActual - 1);
  const [elegido, setEjercicio] = useState<number | null>(null);
  const ejercicio = elegido ?? porDefecto;
  // Desde Configuración o Registro Mercantil se llega con ?ejercicio=AAAA. Hasta
  // leerlo (y saber los ejercicios de la empresa) no se carga nada: si no,
  // llegarían dos vistas y podría quedar la otra.
  const [urlLeida, setUrlLeida] = useState(false);
  useEffect(() => {
    const pedido = anioDeTexto(new URLSearchParams(window.location.search).get('ejercicio'));
    if (pedido !== null && pedido <= anioActual + 1) setEjercicio(pedido);
    setUrlLeida(true);
  }, [anioActual]);
  const [reemplazarApertura, setReemplazarApertura] = useState(false);
  const [vista, setVista] = useState<VistaCierre | null>(null);
  const [cargando, setCargando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  // D10: casilla «Lo sé, cierro igualmente». Vale solo para los avisos de la vista que se está viendo.
  const [asumoAvisos, setAsumoAvisos] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    setAsumoAvisos(false);
    try {
      setVista(await apiFetch<VistaCierre>(companyPath(`/periodos/cierre?ejercicio=${ejercicio}${reemplazarApertura ? '&reemplazarApertura=1' : ''}`)));
    } catch (e) {
      setVista(null);
      setError(errorMessage(e));
    } finally {
      setCargando(false);
    }
  }, [ejercicio, reemplazarApertura]);

  useEffect(() => {
    if (urlLeida && aniosEmpresa.listo) cargar();
  }, [cargar, urlLeida, aniosEmpresa.listo]);

  const cerrar = async () => {
    setOcupado(true);
    setError('');
    try {
      const r = await apiFetch<{ resultadoEjercicio: number; numeros: Record<string, string> }>(companyPath(`/periodos/cierre?ejercicio=${ejercicio}`), {
        method: 'POST',
        body: JSON.stringify(cuerpoCierre(vista, { reemplazarApertura, asumoAvisos })),
      });
      setAviso(
        `Ejercicio ${ejercicio} cerrado con un resultado de ${eur.format(r.resultadoEjercicio)}. Asientos: ${Object.entries(r.numeros)
          .map(([t, n]) => `${NOMBRE_TIPO[t] ?? t} ${n}`)
          .join(', ')}. El ${ejercicio + 1} ya está abierto con los saldos traspasados.`,
      );
      setConfirmando(false);
      setReemplazarApertura(false);
      aniosEmpresa.recargar();
      await cargar();
    } catch (e) {
      // D10: ha salido un aviso que no estaba en pantalla. Se recalcula la vista para enseñarlo con su casilla.
      if (e instanceof ApiError && faltaConfirmarAvisos(e.detalles)) await cargar();
      setError(errorMessage(e));
    } finally {
      setOcupado(false);
    }
  };

  const deshacer = async () => {
    // B8-CIE-05-R1: solo si es verdad. Un cierre que entró con el diario importado no bloqueó los meses.
    const mesesAntes =
      (vista?.periodosAbiertos ?? 0) < 12
        ? ` Los meses del ${ejercicio} seguirán bloqueados: para apuntar en uno tendrás que desbloquearlo en Configuración > Ejercicios y periodos.`
        : '';
    if (!window.confirm(`Se anularán la regularización y el cierre del ${ejercicio} y la apertura del ${ejercicio + 1}, y el ejercicio volverá a estar abierto.${mesesAntes} ¿Continuar?`)) return;
    setOcupado(true);
    setError('');
    try {
      const r = await apiFetch<{ anulados: number; mesesBloqueados?: number; cuentasAnualesRetiradas?: Array<{ id: string; version: number; estadoAnterior: string; forzada: boolean }> }>(companyPath(`/periodos/cierre?ejercicio=${ejercicio}`), { method: 'DELETE' });
      // Las cuentas anuales generadas salen de un cierre que ya no existe: el servidor las deja en borrador (las listas también).
      const retiradas = r.cuentasAnualesRetiradas?.length ?? 0;
      const avisoCuentas =
        retiradas > 0
          ? ` ${retiradas === 1 ? '1 versión de las cuentas anuales ha quedado' : `${retiradas} versiones de las cuentas anuales han quedado`} en borrador: genera una nueva tras volver a cerrar.`
          : '';
      // B8-CIE-05-R1: los meses que el servidor dice que siguen bloqueados (0 si el cierre no los bloqueó).
      const avisoMeses =
        (r.mesesBloqueados ?? 0) > 0
          ? ` Sus meses siguen bloqueados: desbloquea en Configuración > Ejercicios y periodos el que tengas que corregir.`
          : '';
      setAviso(`Cierre del ${ejercicio} deshecho: ${r.anulados} asientos anulados. El ejercicio vuelve a estar abierto.${avisoMeses}${avisoCuentas}`);
      aniosEmpresa.recargar();
      await cargar();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setOcupado(false);
    }
  };

  // Del primer ejercicio dado de alta (o el primer año con datos) al siguiente al actual, con su estado.
  const estadoDe = new Map(aniosEmpresa.ejercicios.map((e) => [e.anio, e.estado]));
  const primerEjercicio = aniosEmpresa.ejercicios.length ? Math.min(...aniosEmpresa.ejercicios.map((e) => e.anio)) : aniosEmpresa.primero;
  const anios = rangoAnios({ primero: Math.min(primerEjercicio, anioActual - 1), actual: anioActual, extra: 1, incluir: [ejercicio] });
  // Sin la lista de la empresa (respaldo) no se sabe qué años están dados de alta.
  const conoceEjercicios = aniosEmpresa.listo && !aniosEmpresa.respaldo;
  const sufijo = (a: number) => {
    const e = estadoDe.get(a);
    return e === 'ABIERTO' ? '(abierto)' : e ? '(cerrado)' : conoceEjercicios ? '(sin crear)' : '';
  };
  // El año elegido no está dado de alta: no hay nada que cerrar todavía.
  const sinCrear = conoceEjercicios && !estadoDe.has(ejercicio);

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Cierre y traspaso de saldos</h1>
          <Tooltip text="Lleva gastos e ingresos a la cuenta 129, cierra las cuentas de balance y abre el ejercicio siguiente con los mismos saldos. Se puede deshacer mientras el año siguiente solo tenga la apertura." />
        </div>
        <p className="mt-2 text-slate-600">Revisa el resumen y los asientos que se van a crear antes de cerrar.</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <SelectorAnio
          id="cierre-ejercicio"
          valor={ejercicio}
          anios={anios}
          sufijo={sufijo}
          onChange={(a) => {
            if (a === null) return;
            setEjercicio(a);
            setAviso('');
            setConfirmando(false);
            setReemplazarApertura(false);
          }}
          className={`${campo} w-44`}
        />
        {vista && !sinCrear && (
          <span
            className={`mb-1 inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-medium ${
              vista.estado === 'CERRADO' ? 'bg-slate-100 text-slate-700' : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {vista.estado === 'CERRADO' ? <LockKey size={16} /> : <LockKeyOpen size={16} />}
            {vista.estado === 'CERRADO' ? 'Cerrado' : 'Abierto'}
          </span>
        )}
      </div>

      {aviso && (
        <p className="flex gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle size={18} className="mt-0.5 shrink-0" /> <span>{aviso}</span>
        </p>
      )}
      {error && <Mensajes errores={[error]} />}
      {cargando && !vista && <p className="text-sm text-slate-500">Calculando...</p>}

      {sinCrear && (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
          No hay ejercicio {ejercicio} dado de alta, así que no hay nada que cerrar. Si lo necesitas, créalo en{' '}
          <Link href="/dashboard/configuracion/ejercicios" className="font-medium text-blue-700 underline">
            Configuración &gt; Ejercicios
          </Link>
          .
        </p>
      )}

      {vista && !sinCrear && vista.estado === 'ABIERTO' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Dato titulo="Ingresos (grupo 7)" valor={eur.format(vista.ingresos)} />
            <Dato titulo="Gastos (grupo 6)" valor={eur.format(vista.gastos)} />
            <Dato titulo={vista.resultado >= 0 ? 'Beneficio' : 'Pérdida'} valor={eur.format(vista.resultado)} tono={vista.resultado >= 0 ? 'bien' : 'mal'} />
            <Dato titulo="Meses aún abiertos" valor={vista.periodosAbiertos} />
          </div>

          <Mensajes errores={vista.motivosBloqueo} avisos={vista.avisos} />

          {(vista.borradores?.total ?? 0) > 0 && enlaceInterno(vista.borradores?.enlace) && (
            <Link
              href={enlaceInterno(vista.borradores?.enlace) as string}
              className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 hover:underline"
            >
              Ir al Motor contable <ArrowRight size={14} />
            </Link>
          )}

          {vista.siguiente.apertura && puedeCerrar && (
            <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-4 text-sm">
              <input type="checkbox" className="mt-1" checked={reemplazarApertura} onChange={(e) => setReemplazarApertura(e.target.checked)} />
              <span>
                Sustituir la apertura existente del {vista.siguiente.ejercicio} ({vista.siguiente.apertura.numero}) por la que sale de este cierre.
              </span>
            </label>
          )}

          {vista.asientos.map((a) => (
            <details key={a.tipo} className="rounded-lg border border-slate-200 bg-white" open={a.tipo === 'REGULARIZACION' && a.lineas.length <= 12}>
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span className="font-medium text-slate-900">
                  {a.concepto} <span className="font-normal text-slate-500">· {fechaEs(a.fecha)} · {a.lineas.length} apuntes</span>
                </span>
                <span className="tabular-nums text-slate-700">{eur.format(a.debe)}</span>
              </summary>
              <div className="overflow-x-auto border-t border-slate-100">
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="bg-slate-50 text-left text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Cuenta</th>
                      <th className="px-3 py-2 font-medium">Nombre</th>
                      <th className="px-3 py-2 text-right font-medium">Debe</th>
                      <th className="px-3 py-2 text-right font-medium">Haber</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {a.lineas.map((l) => (
                      <tr key={l.cuenta}>
                        <td className="px-3 py-1.5 font-mono">{l.cuenta}</td>
                        <td className="px-3 py-1.5 text-slate-700">{l.nombre}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{l.debe ? num.format(l.debe) : ''}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{l.haber ? num.format(l.haber) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 font-semibold text-slate-900">
                    <tr>
                      <td className="px-3 py-2" colSpan={2}>
                        Total
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{num.format(a.debe)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{num.format(a.haber)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </details>
          ))}

          {!puedeCerrar && (
            <p className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">Cerrar el ejercicio lo hace el administrador de la empresa.</p>
          )}
          {puedeCerrar && (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              {!confirmando ? (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-slate-600">
                    Se crearán {vista.asientos.length} asientos, se bloquearán los meses del {vista.ejercicio} y se abrirá el {vista.siguiente.ejercicio}
                    {vista.siguiente.existe ? '' : ' (se crea el ejercicio)'}.
                  </p>
                  <button onClick={() => setConfirmando(true)} disabled={!vista.puedeCerrar || ocupado} className={boton}>
                    <LockKey size={16} /> Cerrar ejercicio y abrir el siguiente
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm font-medium text-slate-900">
                    ¿Cerrar el ejercicio {vista.ejercicio} con un {vista.resultado >= 0 ? 'beneficio' : 'resultado negativo'} de {eur.format(vista.resultado)}?
                  </p>
                  <p className="text-sm text-slate-600">
                    Después no se podrán añadir asientos al {vista.ejercicio}. Si te equivocas, podrás deshacer el cierre mientras el {vista.siguiente.ejercicio} no tenga más
                    asientos que la apertura.
                  </p>
                  {avisosQueConfirmar(vista).length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                      <p className="font-medium">Antes de cerrar, ten en cuenta:</p>
                      <ul className="mt-1 list-disc space-y-1 pl-5">
                        {avisosQueConfirmar(vista).map((a) => (
                          <li key={a}>{a}</li>
                        ))}
                      </ul>
                      <label className="mt-3 flex items-start gap-2 font-medium">
                        <input type="checkbox" className="mt-1" checked={asumoAvisos} disabled={ocupado} onChange={(e) => setAsumoAvisos(e.target.checked)} />
                        <span>{TEXTO_CASILLA_AVISOS}</span>
                      </label>
                    </div>
                  )}
                  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                    <button
                      onClick={() => {
                        setConfirmando(false);
                        setAsumoAvisos(false);
                      }}
                      disabled={ocupado}
                      className={botonSecundario}
                    >
                      Cancelar
                    </button>
                    <button onClick={cerrar} disabled={ocupado || !puedeConfirmarCierre(vista, asumoAvisos)} className={boton}>
                      {ocupado ? 'Cerrando...' : 'Sí, cerrar el ejercicio'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {vista && vista.estado === 'CERRADO' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
            <p className="font-medium text-slate-900">El ejercicio {vista.ejercicio} está cerrado.</p>
            {vista.cierreExistente.length > 0 && (
              <ul className="mt-2 space-y-1 text-slate-600">
                {vista.cierreExistente.map((a) => (
                  <li key={a.id}>
                    {NOMBRE_TIPO[a.tipo] ?? a.tipo}: <span className="font-mono">{a.numero}</span> del {fechaEs(a.fecha)}
                  </li>
                ))}
                {vista.siguiente.apertura && (
                  <li>
                    Apertura del {vista.siguiente.ejercicio}: <span className="font-mono">{vista.siguiente.apertura.numero}</span>
                  </li>
                )}
              </ul>
            )}
          </div>
          {puedeCerrar &&
            (vista.puedeDeshacer ? (
              <button onClick={deshacer} disabled={ocupado} className={botonSecundario}>
                <ArrowCounterClockwise size={16} /> {ocupado ? 'Deshaciendo...' : 'Deshacer cierre'}
              </button>
            ) : (
              vista.motivoNoDeshacer && (
                <p className="text-sm text-slate-500">
                  {vista.motivoNoDeshacer}
                  {enlaceInterno(vista.enlaceNoDeshacer) && (
                    <>
                      {' '}
                      <Link
                        href={enlaceInterno(vista.enlaceNoDeshacer) as string}
                        className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                      >
                        Ir a Ejercicios y periodos <ArrowRight size={14} />
                      </Link>
                    </>
                  )}
                </p>
              )
            ))}
          {/* Con el ejercicio cerrado: el reparto del resultado que aprueba la junta (al anularlo o apuntarlo cambia si se puede deshacer el cierre). */}
          <AplicacionResultado ejercicio={vista.ejercicio} onCambio={cargar} />
        </div>
      )}
    </div>
  );
}
