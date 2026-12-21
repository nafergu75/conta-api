'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiDownload, apiFetch, companyPath, errorMessage } from '@/lib/api';
import { CaretLeft, Download, WarningCircle } from '@phosphor-icons/react';
import SelectorAnio from '@/components/SelectorAnio';
import { usePeriodoTrimestral } from '../components/periodoModelo';
import { useAniosEmpresa } from '@/lib/useAniosEmpresa';
import { CargandoModelo, ErrorModelo } from '../components/BorradorAeat';
import { Casillas303, type Casilla303 } from '../components/Casillas303';
import { AvisosModelo } from '../components/AvisosModelo';
import { Declaraciones } from '../components/Declaraciones';
import { LiquidacionIva } from '../components/LiquidacionIva';
import { Tooltip } from '../components/Tooltip';
import { formatoImporte, importeParaEnviar } from '@/lib/moneda';
import { textoOrigenCompensar, type ACompensar303 } from '@/lib/compensar303';

type TipoDeclaracion = 'I' | 'U' | 'C' | 'D' | 'N';

interface Modelo303 {
  /** Id de la fila del calendario; null si aún no existe (abrir la pantalla no la crea). */
  id: string | null;
  ejercicio: number;
  /** Trimestre (1-4); null en el 303 mensual. */
  trimestre: number | null;
  /** 1T-4T o 01-12. */
  periodo: string;
  /** La empresa presenta el 303 cada mes (REDEME, SII, gran empresa o periodicidad mensual). */
  mensual: boolean;
  ivaRepercutido: { total: number; desglose: any[] };
  ivaSoportado: { total: number; desglose: any[] };
  /** Resultado [71]. */
  resultado: number;
  estado: 'vigente' | 'presentado';
  casillas303: Casilla303[];
  tipoDeclaracion: TipoDeclaracion;
  tiposDeclaracion: Array<{ codigo: TipoDeclaracion; nombre: string }>;
  aCompensar: ACompensar303;
  cuentas: Array<{ id: string; iban: string; banco: string | null }>;
  cuentaBancariaId: string | null;
  sinActividad: boolean;
  /** Autoliquidación rectificativa en preparación o presentada. */
  rectificativa: { justificanteAnterior: string } | null;
  /** Diseño de registro de la AEAT con el que se monta el fichero (el del ejercicio del periodo). Opcional: un servidor anterior no lo manda. */
  diseno303?: { ejercicio: number; version: string; exacto: boolean };
  /** Año que llevó la gestoría: el aviso del servidor (sus 303 no se descargan ni se presentan desde aquí). */
  avisoGestoria?: string;
  errores: string[];
  advertencias: string[];
}

/** Lo que elige la persona; vacío = lo que propone el servidor. */
interface Opciones {
  tipoDeclaracion: string;
  aCompensar: string;
  cuentaBancariaId: string;
}

const SIN_OPCIONES: Opciones = { tipoDeclaracion: '', aCompensar: '', cuentaBancariaId: '' };

/** Query del borrador: la misma para la pantalla y para el fichero, así salen iguales. */
function queryOpciones(o: Opciones): string {
  const q = new URLSearchParams();
  if (o.tipoDeclaracion) q.set('tipoDeclaracion', o.tipoDeclaracion);
  if (o.aCompensar.trim()) q.set('aCompensar', importeParaEnviar(o.aCompensar));
  if (o.cuentaBancariaId) q.set('cuentaBancariaId', o.cuentaBancariaId);
  const s = q.toString();
  return s ? `&${s}` : '';
}

const TRIMESTRES = ['1T', '2T', '3T', '4T'];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'].map(
  (nombre, i) => ({ codigo: String(i + 1).padStart(2, '0'), nombre }),
);
const esTrimestre = (periodo: string) => periodo.endsWith('T');

/** Opciones que se guardan con lo presentado: las mismas que la pantalla y el fichero. */
function opcionesPresentar(o: Opciones): Record<string, string> {
  const out: Record<string, string> = {};
  if (o.tipoDeclaracion) out.tipoDeclaracion = o.tipoDeclaracion;
  if (o.aCompensar.trim()) out.aCompensar = importeParaEnviar(o.aCompensar);
  if (o.cuentaBancariaId) out.cuentaBancariaId = o.cuentaBancariaId;
  return out;
}

/** Periodo para la descarga: Q3-2026 (trimestre) o M05-2026 (mes). */
const periodoDescarga = (periodo: string, ejercicio: number) =>
  esTrimestre(periodo) ? `Q${periodo[0]}-${ejercicio}` : `M${periodo}-${ejercicio}`;

const TITULO_RESULTADO: Record<TipoDeclaracion, string> = {
  I: 'A ingresar',
  U: 'A ingresar (domiciliado)',
  C: 'A compensar',
  D: 'A devolver',
  N: 'Sin actividad o resultado cero',
};

export default function Modelo303Page() {
  return (
    <Suspense fallback={<CargandoModelo />}>
      <Modelo303 />
    </Suspense>
  );
}

function Modelo303() {
  const [modelo, setModelo] = useState<Modelo303 | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [avisoDescarga, setAvisoDescarga] = useState('');
  // Se abre en el periodo de la URL o en el trimestre que toca presentar (en octubre, el 3T),
  // nunca antes del primer año de la empresa en la app.
  const { ejercicio, setEjercicio, periodo, setPeriodo, anios, listo } = usePeriodoTrimestral();
  const { aniosGestoria } = useAniosEmpresa();
  const [opciones, setOpciones] = useState<Opciones>(SIN_OPCIONES);
  const [compensarEscrito, setCompensarEscrito] = useState('');
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    if (!listo) return;
    const fetchModelo = async () => {
      try {
        setLoading(true);
        setError('');
        setModelo(
          await apiFetch<Modelo303>(companyPath(`/tax-models/303?ejercicio=${ejercicio}&periodo=${periodo}${queryOpciones(opciones)}`)),
        );
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    };

    fetchModelo();
  }, [listo, ejercicio, periodo, opciones, recarga]);

  // Al cambiar de periodo se vuelve a lo que propone el servidor.
  const cambiarPeriodo = (cambio: () => void) => {
    cambio();
    setOpciones(SIN_OPCIONES);
    setCompensarEscrito('');
  };

  const eur = { format: (n: number) => formatoImporte(n, 'EUR') };

  const descargarAEAT = async () => {
    setAvisoDescarga('');
    try {
      await apiDownload(
        companyPath(`/tax/export/modelo-303?period=${periodoDescarga(periodo, ejercicio)}&format=txt${queryOpciones(opciones)}`),
        `modelo-303-${periodo}-${ejercicio}.txt`,
      );
    } catch (err) {
      setAvisoDescarga(errorMessage(err));
    }
  };

  const aplicarCompensar = () => {
    if (compensarEscrito.trim() === opciones.aCompensar.trim()) return;
    setOpciones((o) => ({ ...o, aCompensar: compensarEscrito, tipoDeclaracion: '' }));
  };

  const cabecera = (
    <div>
      <Link href="/dashboard/fiscal" className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 mb-4">
        <CaretLeft size={20} />
        Volver a Fiscal
      </Link>
      <h1 className="text-3xl font-bold text-slate-900">Modelo 303 – IVA</h1>
      <p className="mt-2 text-slate-600">
        Borrador con el diseño de registro{modelo?.diseno303 ? ` ${modelo.diseno303.ejercicio} (versión ${modelo.diseno303.version})` : ''} de la AEAT. El fichero se importa en el formulario del 303 de la sede.
      </p>
    </div>
  );

  // Ejercicio y periodo: siempre a la vista, aunque el modelo dé error (así se puede elegir otro).
  const verMesesPeriodo = (modelo?.mensual ?? false) || !esTrimestre(periodo);
  const camposPeriodo = (
    <>
      <SelectorAnio id="ejercicio-303" valor={ejercicio} anios={anios} onChange={(a) => a !== null && cambiarPeriodo(() => setEjercicio(a))} />

      <div>
        <label htmlFor="periodo-303" className="block text-sm font-medium text-slate-700">Periodo</label>
        <select
          id="periodo-303"
          value={periodo}
          onChange={(e) => cambiarPeriodo(() => setPeriodo(e.target.value))}
          className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <optgroup label="Trimestres">
            {TRIMESTRES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </optgroup>
          {verMesesPeriodo && (
            <optgroup label="Meses">
              {MESES.map((m) => (
                <option key={m.codigo} value={m.codigo}>
                  {m.codigo} · {m.nombre}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>
    </>
  );

  // Sin modelo de este periodo (cargando o con error): el selector y el aviso.
  if (!modelo || (error && (modelo.ejercicio !== ejercicio || modelo.periodo !== periodo))) {
    return (
      <div className="space-y-6">
        {cabecera}
        <div className="flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-white p-4">{camposPeriodo}</div>
        {error ? <ErrorModelo mensaje={error} /> : <CargandoModelo />}
      </div>
    );
  }

  const tipo = modelo.tipoDeclaracion;
  const aIngresar = tipo === 'I' || tipo === 'U';
  // Rectificativa con importe en [111]: la sede pide la cuenta donde devolver lo
  // ingresado de más con la anterior, aunque el tipo no sea de devolución.
  const importe111 = modelo.rectificativa ? modelo.casillas303.find((c) => c.numero === '111')?.valor ?? 0 : 0;
  const conCuenta = tipo === 'U' || tipo === 'D' || importe111 > 0;
  const presentado = modelo.estado === 'presentado';
  // Año de la gestoría (lo dice el servidor con el aviso, o los años de la empresa).
  const gestoria = !!modelo.avisoGestoria || aniosGestoria.includes(modelo.ejercicio);
  const origenCompensar = textoOrigenCompensar(modelo.aCompensar);
  // FIS-11: lo que sale a compensar en el 303 anterior sin guardar solo se aplica si se acepta.
  const propuestaCompensar = modelo.aCompensar.origen === 'calculado-sin-guardar' ? modelo.aCompensar.propuesta ?? 0 : 0;

  return (
    <div className="space-y-6">
      {cabecera}

      {/* Período y datos de la declaración */}
      <div className="flex flex-wrap gap-4 rounded-lg border border-slate-200 bg-white p-4">
        {camposPeriodo}

        <div>
          <label htmlFor="tipo-303" className="block text-sm font-medium text-slate-700">Tipo de declaración</label>
          <select
            id="tipo-303"
            value={tipo}
            disabled={presentado}
            onChange={(e) => setOpciones((o) => ({ ...o, tipoDeclaracion: e.target.value }))}
            className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {modelo.tiposDeclaracion.map((t) => (
              <option key={t.codigo} value={t.codigo}>
                {t.codigo} · {t.nombre}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-[14rem] flex-1">
          <label htmlFor="compensar-303" className="flex items-center gap-2 text-sm font-medium text-slate-700">
            Cuotas a compensar de periodos anteriores [110]
            <Tooltip text="Lo que quedó a tu favor en otros 303 y todavía no has compensado. Se aplica en [78] hasta dejar el resultado a cero y lo que sobra pasa a [87]. Si pides la devolución, se devuelve entero." />
          </label>
          <div className="mt-1 flex gap-2">
            <input
              id="compensar-303"
              inputMode="decimal"
              placeholder={eur.format(modelo.aCompensar.importe)}
              value={compensarEscrito}
              disabled={presentado}
              onChange={(e) => setCompensarEscrito(e.target.value)}
              onBlur={aplicarCompensar}
              onKeyDown={(e) => e.key === 'Enter' && aplicarCompensar()}
              className="w-40 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {opciones.aCompensar && (
              <button
                type="button"
                onClick={() => {
                  setCompensarEscrito('');
                  setOpciones((o) => ({ ...o, aCompensar: '', tipoDeclaracion: '' }));
                }}
                className="text-sm font-medium text-blue-700 hover:text-blue-800"
              >
                Usar el del 303 anterior
              </button>
            )}
          </div>
          <p className={`mt-1 text-xs ${propuestaCompensar > 0 ? 'text-amber-700' : 'text-slate-500'}`}>{origenCompensar}</p>
          {propuestaCompensar > 0 && !presentado && !opciones.aCompensar && (
            <button
              type="button"
              onClick={() => {
                const texto = propuestaCompensar.toFixed(2).replace('.', ',');
                setCompensarEscrito(texto);
                setOpciones((o) => ({ ...o, aCompensar: texto, tipoDeclaracion: '' }));
              }}
              className="mt-1 text-sm font-medium text-blue-700 hover:text-blue-800"
            >
              Usar {eur.format(propuestaCompensar)}
            </button>
          )}
        </div>

        {conCuenta && (
          <div>
            <label htmlFor="cuenta-303" className="block text-sm font-medium text-slate-700">
              {tipo === 'U' ? 'Cuenta para domiciliar' : tipo === 'D' ? 'Cuenta para la devolución' : 'Cuenta donde la AEAT devuelve lo ingresado de más ([111])'}
            </label>
            {modelo.cuentas.length ? (
              <select
                id="cuenta-303"
                value={modelo.cuentaBancariaId ?? ''}
                onChange={(e) => setOpciones((o) => ({ ...o, cuentaBancariaId: e.target.value }))}
                className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {modelo.cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.iban}
                    {c.banco ? ` · ${c.banco}` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <p className="mt-2 text-sm text-slate-600">La empresa no tiene cuentas bancarias activas.</p>
            )}
          </div>
        )}
      </div>

      {modelo.mensual && esTrimestre(periodo) && (
        <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
          Tu empresa presenta el 303 cada mes (REDEME, SII o periodicidad mensual en los ajustes fiscales). Elige el mes en «Periodo».
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {/* Resumen rápido: [27], [45] y [71] */}
      <div className={`grid grid-cols-1 gap-4 md:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <p className="text-sm text-slate-600">Total cuota devengada [27]</p>
            <Tooltip text="IVA de tus ventas del periodo, más el que autoliquidas por compras a otros países de la UE o con inversión del sujeto pasivo." />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{eur.format(modelo.ivaRepercutido.total)}</p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <div className="flex items-center gap-2">
            <p className="text-sm text-slate-600">Total a deducir [45]</p>
            <Tooltip text="IVA de tus compras y gastos deducibles del periodo." />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{eur.format(modelo.ivaSoportado.total)}</p>
        </div>

        <div className={`rounded-lg border-2 p-6 ${aIngresar ? 'border-amber-200 bg-amber-50' : 'border-green-200 bg-green-50'}`}>
          <div className="flex items-center gap-2">
            <p className={`text-sm ${aIngresar ? 'text-amber-700' : 'text-green-700'}`}>
              {TITULO_RESULTADO[tipo]}
              {modelo.resultado >= 0 ? ' · resultado [71]' : ''}
            </p>
          </div>
          <p className={`mt-2 text-2xl font-bold ${aIngresar ? 'text-amber-900' : 'text-green-900'}`}>
            {eur.format(Math.abs(modelo.resultado))}
          </p>
          {/* La tarjeta enseña el importe en positivo; la casilla [71] lo lleva con su signo, como en la sede. */}
          {modelo.resultado < 0 && <p className="mt-1 text-xs text-slate-600">En la casilla [71] va en negativo: {eur.format(modelo.resultado)}.</p>}
          {modelo.sinActividad && <p className="mt-1 text-xs text-slate-600">Se marca «Declaración sin actividad».</p>}
        </div>
      </div>

      {modelo.errores.length > 0 && (
        <div role="alert" className="space-y-1 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <p className="flex items-center gap-2 font-medium">
            <WarningCircle size={18} aria-hidden /> Para descargar el fichero falta:
          </p>
          <ul className="list-disc space-y-1 pl-6">
            {modelo.errores.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      <AvisosModelo avisos={modelo.advertencias} ejercicio={modelo.ejercicio} />

      {/* Casillas oficiales: las mismas que el fichero */}
      <Casillas303 casillas={modelo.casillas303} ejercicioDiseno={modelo.diseno303?.ejercicio} />

      {/* Desglose de Facturas */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <h3 className="mb-4 font-semibold text-slate-900">Facturas Emitidas (Repercutido)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="text-left py-2">Fecha</th>
                  <th className="text-left py-2">NIF</th>
                  <th className="text-right py-2">Base</th>
                  <th className="text-right py-2">Cuota</th>
                </tr>
              </thead>
              <tbody>
                {modelo.ivaRepercutido.desglose.slice(0, 5).map((f: any, i: number) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-2">{new Date(f.fecha).toLocaleDateString('es-ES')}</td>
                    <td className="py-2 truncate">{f.nif}</td>
                    <td className="text-right py-2">{eur.format(f.base)}</td>
                    <td className="text-right py-2 font-medium">{eur.format(f.cuota)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {modelo.ivaRepercutido.desglose.length > 5 && (
            <p className="mt-2 text-xs text-slate-500">
              ... y {modelo.ivaRepercutido.desglose.length - 5} facturas más
            </p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <h3 className="mb-4 font-semibold text-slate-900">Facturas Recibidas (Soportado)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="text-left py-2">Fecha</th>
                  <th className="text-left py-2">NIF</th>
                  <th className="text-right py-2">Base</th>
                  <th className="text-right py-2">Cuota</th>
                </tr>
              </thead>
              <tbody>
                {modelo.ivaSoportado.desglose.slice(0, 5).map((f: any, i: number) => (
                  <tr key={i} className="border-b border-slate-100">
                    <td className="py-2">{new Date(f.fecha).toLocaleDateString('es-ES')}</td>
                    <td className="py-2 truncate">{f.nif}</td>
                    <td className="text-right py-2">{eur.format(f.base)}</td>
                    <td className="text-right py-2 font-medium">{eur.format(f.cuota)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {modelo.ivaSoportado.desglose.length > 5 && (
            <p className="mt-2 text-xs text-slate-500">
              ... y {modelo.ivaSoportado.desglose.length - 5} facturas más
            </p>
          )}
        </div>
      </div>

      {/* Acciones Finales */}
      <div className="space-y-4">
        {/* Un año que llevó la gestoría: su 303 lo presentó ella. Ni fichero ni «Marcar como presentado». */}
        {gestoria && (
          <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            Este 303 lo presentó tu gestoría: desde aquí no se descarga el fichero ni se marca como presentado. Lo que ves sale solo de lo que hay en la app de{' '}
            {ejercicio}. Para el año que llevas en la app, elige {ejercicio + 1} arriba.
          </p>
        )}

        {/* Botón de Descarga AEAT (presentado: el fichero de las casillas que se presentaron) */}
        {!gestoria && (modelo.estado === 'vigente' || presentado) && (
          <>
            <button
              onClick={descargarAEAT}
              disabled={modelo.errores.length > 0}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 py-3 text-sm font-medium text-white hover:bg-emerald-700 transition disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={18} />
              {presentado ? 'Descargar el fichero que se presentó (TXT)' : 'Descargar fichero para la sede de la AEAT (TXT)'}
            </button>
            {avisoDescarga && (
              <p role="status" className="mt-2 text-sm text-amber-700">{avisoDescarga}</p>
            )}
          </>
        )}

        {modelo.rectificativa && (
          <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
            Autoliquidación rectificativa de la presentada con el justificante <span className="font-mono">{modelo.rectificativa.justificanteAnterior}</span>: la casilla [70] lleva el
            resultado de la anterior y el fichero, la marca de rectificativa con el motivo «Rectificaciones».
          </p>
        )}

        {/* Presentar, rectificativa e historial (se presenta con las opciones elegidas arriba) */}
        {!gestoria && (
          <Declaraciones codigo="303" ejercicio={ejercicio} periodo={periodo} opcionesPresentar={opcionesPresentar(opciones)} onCambio={() => setRecarga((n) => n + 1)} />
        )}

        {/* Con el 303 presentado: el asiento de liquidación del IVA. */}
        {presentado && <LiquidacionIva ejercicio={ejercicio} periodo={periodo} recarga={recarga} />}
      </div>
    </div>
  );
}
