'use client';

import { useRef, useState } from 'react';
import { CheckCircle, Plus, Trash, WarningCircle } from '@phosphor-icons/react';
import { ApiError, campoDelError, errorMessage } from '@/lib/api';
import { formatoImporte, parseImporte, redondear2 } from '@/lib/moneda';
import { BuscadorCuenta } from '@/components/contabilidad/BuscadorCuenta';

/**
 * Formulario de un asiento manual (alta y edicion). Arma el cuerpo de
 * POST/PUT /accounting/journal-entries: { fecha, descripcion, lineas: [{ cuenta,
 * debe, haber, concepto }] } con debe y haber como numeros (0 en la columna vacia).
 * Las lineas vacias del todo no se mandan. Si el servidor dice que falla un
 * campo (details.campo: 'fecha', 'lineas.2.debe'...), se marca ese campo.
 */

export interface LineaAsientoManual {
  cuenta: string;
  debe: number;
  haber: number;
  concepto?: string;
}

export interface CuerpoAsientoManual {
  fecha: string;
  descripcion: string;
  lineas: LineaAsientoManual[];
}

/** Respuesta de POST y PUT /accounting/journal-entries. */
export interface RespuestaAsientoManual {
  journalEntryId: string;
  numeroAsiento: string;
  estado: string;
  avisos?: string[];
}

export interface ValoresIniciales {
  fecha: string;
  descripcion: string;
  lineas: Array<{ cuenta: string; debe: number; haber: number; concepto?: string }>;
}

export interface AccionFormulario {
  id: string;
  etiqueta: string;
  enviando: string;
  principal?: boolean;
}

/** Lo que el detalle del asiento enseña al llegar despues de guardar (avisos, o por que no se contabilizo). */
export interface TrasGuardar {
  mensaje?: string;
  avisos?: string[];
  errorAprobar?: string;
}

const claveTrasGuardar = (id: string) => `motor-contable:tras-guardar:${id}`;

export function guardarTrasGuardar(id: string, datos: TrasGuardar) {
  try {
    sessionStorage.setItem(claveTrasGuardar(id), JSON.stringify(datos));
  } catch {
    // Sin sessionStorage no pasa nada: el asiento ya esta guardado.
  }
}

export function leerTrasGuardar(id: string): TrasGuardar | null {
  try {
    const k = claveTrasGuardar(id);
    const v = sessionStorage.getItem(k);
    if (!v) return null;
    sessionStorage.removeItem(k);
    return JSON.parse(v) as TrasGuardar;
  } catch {
    return null;
  }
}

interface Fila {
  clave: number;
  cuenta: string;
  debe: string;
  haber: string;
  concepto: string;
}

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Importe para el campo de texto: «1234,5» (sin puntos de miles, para que se pueda editar). */
const aTexto = (n: number) => (n ? String(n).replace('.', ',') : '');
/** Importe escrito: vacio = 0; NaN si no se entiende. */
const leer = (t: string) => (t.trim() ? redondear2(parseImporte(t)) : 0);
const importe = (n: number) => formatoImporte(n, 'EUR', { sinSimbolo: true });

const campo =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-accent-600 focus:border-accent-600';
const conError = 'border-red-400 ring-1 ring-red-400';

export function FormularioAsiento({
  inicial,
  acciones,
  onEnviar,
  avisos,
}: {
  inicial?: ValoresIniciales;
  acciones: AccionFormulario[];
  /** Guarda el asiento. Si lanza un error, el formulario lo enseña y marca el campo. */
  onEnviar: (cuerpo: CuerpoAsientoManual, accion: string) => Promise<void>;
  /** Avisos del servidor que no impiden guardar. */
  avisos?: string[];
}) {
  const siguiente = useRef(0);
  const nuevaFila = (l?: ValoresIniciales['lineas'][number]): Fila => ({
    clave: siguiente.current++,
    cuenta: l?.cuenta ?? '',
    debe: l ? aTexto(l.debe) : '',
    haber: l ? aTexto(l.haber) : '',
    concepto: l?.concepto ?? '',
  });

  const [fecha, setFecha] = useState(inicial?.fecha ?? hoy());
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? '');
  const [filas, setFilas] = useState<Fila[]>(() => {
    const ls = (inicial?.lineas ?? []).map(nuevaFila);
    while (ls.length < 2) ls.push(nuevaFila());
    return ls;
  });
  const [enviando, setEnviando] = useState<string | null>(null);
  const [error, setError] = useState('');
  // Campo que marca el servidor: 'fecha', 'descripcion', 'lineas', 'cuadre' o 'fila:<clave>:<cuenta|debe|haber>'.
  const [campoError, setCampoError] = useState('');

  const vacia = (f: Fila) => !f.cuenta.trim() && !f.debe.trim() && !f.haber.trim() && !f.concepto.trim();
  const usadas = filas.filter((f) => !vacia(f));

  const totalDebe = redondear2(usadas.reduce((s, f) => s + (Number.isFinite(leer(f.debe)) ? leer(f.debe) : 0), 0));
  const totalHaber = redondear2(usadas.reduce((s, f) => s + (Number.isFinite(leer(f.haber)) ? leer(f.haber) : 0), 0));
  const diferencia = redondear2(totalDebe - totalHaber);
  const cuadra = Math.abs(diferencia) < 0.005 && totalDebe > 0;

  // Lo que falla en cada fila antes de mandar nada.
  const problemaFila = (f: Fila): string => {
    if (vacia(f)) return '';
    const d = leer(f.debe);
    const h = leer(f.haber);
    if (!f.cuenta.trim()) return 'Falta la cuenta.';
    if (Number.isNaN(d) || Number.isNaN(h)) return 'El importe no es un número.';
    if (d < 0 || h < 0) return 'El importe no puede ser negativo.';
    if (d && h) return 'Pon el importe en el debe o en el haber, no en los dos.';
    if (!d && !h) return 'Falta el importe.';
    return '';
  };
  const conProblema = usadas.find((f) => problemaFila(f));

  let bloqueo = '';
  if (!fecha) bloqueo = 'Falta la fecha.';
  else if (!descripcion.trim()) bloqueo = 'Falta el concepto del asiento.';
  else if (usadas.length < 2) bloqueo = 'Un asiento necesita al menos dos líneas.';
  else if (conProblema) bloqueo = `Línea ${filas.indexOf(conProblema) + 1}: ${problemaFila(conProblema)}`;
  else if (!cuadra) bloqueo = 'El debe y el haber tienen que sumar lo mismo.';

  const cambiarFila = (clave: number, cambios: Partial<Fila>) => {
    setFilas((prev) => prev.map((f) => (f.clave === clave ? { ...f, ...cambios } : f)));
    setCampoError((c) => (c.startsWith(`fila:${clave}:`) || c === 'lineas' || c === 'cuadre' ? '' : c));
  };

  const quitarFila = (clave: number) => setFilas((prev) => (prev.length > 2 ? prev.filter((f) => f.clave !== clave) : prev));

  const enviar = async (accion: string) => {
    if (bloqueo || enviando) return;
    const enviadas = usadas;
    const cuerpo: CuerpoAsientoManual = {
      fecha,
      descripcion: descripcion.trim(),
      lineas: enviadas.map((f) => ({
        cuenta: f.cuenta.trim(),
        debe: leer(f.debe),
        haber: leer(f.haber),
        ...(f.concepto.trim() ? { concepto: f.concepto.trim() } : {}),
      })),
    };
    setEnviando(accion);
    setError('');
    setCampoError('');
    try {
      await onEnviar(cuerpo, accion);
    } catch (err) {
      setError(errorMessage(err));
      const c = campoDelError(err) ?? '';
      const motivo = err instanceof ApiError && err.detalles && typeof err.detalles === 'object' ? (err.detalles as { motivo?: unknown }).motivo : undefined;
      const m = /^lineas\.(\d+)\.(cuenta|debe|haber)$/.exec(c);
      if (m && enviadas[Number(m[1])]) setCampoError(`fila:${enviadas[Number(m[1])].clave}:${m[2]}`);
      else if (motivo === 'descuadre') setCampoError('cuadre');
      else if (motivo === 'periodo_bloqueado' || motivo === 'periodo_cerrado' || motivo === 'ejercicio_cerrado') setCampoError('fecha');
      else setCampoError(c);
    } finally {
      setEnviando(null);
    }
  };

  const marcado = (clave: number, nombre: 'cuenta' | 'debe' | 'haber') => campoError === `fila:${clave}:${nombre}`;

  return (
    <form
      // Intro no guarda: en el buscador de cuentas sirve para elegir, y guardar (o contabilizar) va con los botones.
      onSubmit={(e) => e.preventDefault()}
      className="space-y-6"
      noValidate
    >
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}
      {avisos && avisos.length > 0 && (
        <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <ul className="list-disc space-y-1 pl-5">
            {avisos.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-3 md:p-6">
        <div>
          <label htmlFor="as-fecha" className="mb-1 block text-sm font-medium text-slate-700">
            Fecha
          </label>
          <input
            id="as-fecha"
            type="date"
            value={fecha}
            onChange={(e) => {
              setFecha(e.target.value);
              if (campoError === 'fecha') setCampoError('');
            }}
            aria-invalid={campoError === 'fecha'}
            className={`${campo} ${campoError === 'fecha' ? conError : ''}`}
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="as-descripcion" className="mb-1 block text-sm font-medium text-slate-700">
            Concepto
          </label>
          <input
            id="as-descripcion"
            value={descripcion}
            onChange={(e) => {
              setDescripcion(e.target.value);
              if (campoError === 'descripcion') setCampoError('');
            }}
            placeholder="Por ejemplo: regularización de la caja"
            aria-invalid={campoError === 'descripcion'}
            className={`${campo} ${campoError === 'descripcion' ? conError : ''}`}
          />
        </div>
      </div>

      <div className={`rounded-lg border bg-white ${campoError === 'lineas' ? 'border-red-400' : 'border-slate-200'}`}>
        <div className="border-b border-slate-200 px-4 py-4 md:px-6">
          <h2 className="text-lg font-semibold text-slate-900">Líneas</h2>
          <p className="text-sm text-slate-600">Busca la cuenta por el código o por el nombre. Cada línea lleva el importe en el debe o en el haber.</p>
        </div>
        <ul className="divide-y divide-slate-200">
          {filas.map((f, i) => {
            const problema = campoError ? '' : problemaFila(f);
            return (
              <li key={f.clave} className="grid grid-cols-2 gap-3 px-4 py-4 md:grid-cols-12 md:items-end md:px-6">
                <div className="col-span-2 md:col-span-3">
                  <label htmlFor={`as-cuenta-${f.clave}`} className="block text-xs font-medium text-slate-600">
                    Cuenta (línea {i + 1})
                  </label>
                  <div className={marcado(f.clave, 'cuenta') ? 'rounded-lg ring-2 ring-red-400' : ''}>
                    <BuscadorCuenta
                      id={`as-cuenta-${f.clave}`}
                      valor={f.cuenta}
                      onCambiar={(codigo) => cambiarFila(f.clave, { cuenta: codigo })}
                      placeholder="572 o «banco»"
                    />
                  </div>
                </div>
                <div className="col-span-2 md:col-span-4">
                  <label htmlFor={`as-concepto-${f.clave}`} className="block text-xs font-medium text-slate-600">
                    Concepto de la línea (opcional)
                  </label>
                  <input
                    id={`as-concepto-${f.clave}`}
                    value={f.concepto}
                    onChange={(e) => cambiarFila(f.clave, { concepto: e.target.value })}
                    className={`mt-1 ${campo}`}
                  />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor={`as-debe-${f.clave}`} className="block text-xs font-medium text-slate-600">
                    Debe
                  </label>
                  <input
                    id={`as-debe-${f.clave}`}
                    inputMode="decimal"
                    value={f.debe}
                    onChange={(e) => cambiarFila(f.clave, { debe: e.target.value })}
                    aria-invalid={marcado(f.clave, 'debe')}
                    className={`mt-1 text-right font-mono ${campo} ${marcado(f.clave, 'debe') ? conError : ''}`}
                  />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor={`as-haber-${f.clave}`} className="block text-xs font-medium text-slate-600">
                    Haber
                  </label>
                  <input
                    id={`as-haber-${f.clave}`}
                    inputMode="decimal"
                    value={f.haber}
                    onChange={(e) => cambiarFila(f.clave, { haber: e.target.value })}
                    aria-invalid={marcado(f.clave, 'haber')}
                    className={`mt-1 text-right font-mono ${campo} ${marcado(f.clave, 'haber') ? conError : ''}`}
                  />
                </div>
                <div className="col-span-2 flex justify-end md:col-span-1">
                  <button
                    type="button"
                    onClick={() => quitarFila(f.clave)}
                    disabled={filas.length <= 2}
                    aria-label={`Quitar la línea ${i + 1}`}
                    title={filas.length <= 2 ? 'Un asiento necesita al menos dos líneas' : 'Quitar la línea'}
                    className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-500"
                  >
                    <Trash size={18} />
                  </button>
                </div>
                {problema && f.cuenta && (f.debe || f.haber) && <p className="col-span-2 text-xs text-amber-800 md:col-span-12">{problema}</p>}
              </li>
            );
          })}
        </ul>
        <div className="border-t border-slate-200 px-4 py-3 md:px-6">
          <button
            type="button"
            onClick={() => setFilas((prev) => [...prev, nuevaFila()])}
            className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 hover:text-blue-800"
          >
            <Plus size={16} /> Añadir línea
          </button>
        </div>
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm md:px-6 ${
            cuadra ? 'border-green-200 bg-green-50' : campoError === 'cuadre' ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-slate-50'
          }`}
          aria-live="polite"
        >
          <p className="font-mono text-slate-900">
            Debe {importe(totalDebe)} · Haber {importe(totalHaber)}
          </p>
          {cuadra ? (
            <p className="inline-flex items-center gap-1 font-semibold text-green-800">
              <CheckCircle size={16} /> Cuadra
            </p>
          ) : (
            <p className={`inline-flex items-center gap-1 font-semibold ${campoError === 'cuadre' ? 'text-red-700' : 'text-slate-700'}`}>
              <WarningCircle size={16} /> Diferencia {importe(Math.abs(diferencia))}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {acciones.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => enviar(a.id)}
            disabled={!!bloqueo || !!enviando}
            className={
              a.principal
                ? 'rounded-lg bg-accent-600 px-4 py-2 font-semibold text-white transition hover:bg-accent-700 disabled:opacity-60'
                : 'rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60'
            }
          >
            {enviando === a.id ? a.enviando : a.etiqueta}
          </button>
        ))}
        {bloqueo && <p className="text-sm text-slate-600">{bloqueo}</p>}
      </div>
    </form>
  );
}
