'use client';

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { CheckCircle, SignOut, WarningCircle } from '@phosphor-icons/react';
import { campoDelError, errorMessage } from '@/lib/api';
import { fechaLarga, verifactuApi, type EstadoExclusion, type EstadoVerifactu } from '@/lib/verifactu';
import DialogoConfirmar from './DialogoConfirmar';
import { BOTON_PRINCIPAL, CAMPO, TARJETA, TITULO_SECCION } from './estilos';

type Opcion = 'NINGUNA' | 'SII' | 'FORAL';

const MOTIVO_MAX = 500;
/** Desde cuándo bloquea la app la emisión sin VERI*FACTU (sociedades). */
const INICIO_BLOQUEO = '2027-01-01';

const aOpcion = (m: EstadoExclusion['motivoExclusion']): Opcion => m ?? 'NINGUNA';

/**
 * Empresas que quedan fuera de VERI*FACTU (Configuración > VERI*FACTU): las
 * que llevan los libros del IVA por el SII o tienen el domicilio fiscal en el
 * País Vasco o en Navarra. Solo un administrador de la empresa lo marca, con
 * el motivo, y queda en la auditoría. Sacar a la empresa pide confirmación:
 * desde ese momento la app deja emitir sus facturas sin VERI*FACTU.
 */
export default function ExclusionVerifactu({
  puedeEditar,
  estado,
  posibleForal,
  onCambio,
}: {
  /** admin:empresa. */
  puedeEditar: boolean;
  estado: EstadoVerifactu;
  /** El domicilio parece del País Vasco o de Navarra (solo un aviso). */
  posibleForal: boolean;
  onCambio: () => void;
}) {
  const id = useId();
  const [guardada, setGuardada] = useState<EstadoExclusion | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [opcion, setOpcion] = useState<Opcion>('NINGUNA');
  const [motivo, setMotivo] = useState('');
  const [errores, setErrores] = useState<{ opcion?: string; motivo?: string; general?: string }>({});
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [hecho, setHecho] = useState<string | null>(null);
  const motivoRef = useRef<HTMLTextAreaElement>(null);
  const opcionesRef = useRef<HTMLFieldSetElement>(null);
  const hechoRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (hecho) hechoRef.current?.focus();
  }, [hecho]);

  const cargar = useCallback(() => {
    setErrorCarga(null);
    verifactuApi
      .leerExclusion()
      .then((e) => {
        setGuardada(e);
        setOpcion(aOpcion(e.motivoExclusion));
      })
      .catch((e) => setErrorCarga(errorMessage(e)));
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const activo = estado === 'ACTIVO';
  const cambiado = !!guardada && opcion !== aOpcion(guardada.motivoExclusion);
  const sacaDeVerifactu = opcion !== 'NINGUNA';

  const guardar = async () => {
    setGuardando(true);
    setErrores({});
    try {
      const r = await verifactuApi.fijarExclusion({ motivoExclusion: opcion === 'NINGUNA' ? null : opcion, motivo: motivo.trim() });
      setGuardada(r);
      setOpcion(aOpcion(r.motivoExclusion));
      setMotivo('');
      setConfirmar(false);
      setHecho(r.motivoExclusion ? 'Guardado: la empresa queda fuera de VERI*FACTU.' : 'Guardado: VERI*FACTU vuelve a aplicarse a la empresa.');
      onCambio();
    } catch (e) {
      const campo = campoDelError(e);
      setConfirmar(false);
      if (campo === 'motivo') {
        setErrores({ motivo: errorMessage(e) });
        setTimeout(() => motivoRef.current?.focus(), 0);
      } else if (campo === 'motivoExclusion') {
        setErrores({ opcion: errorMessage(e) });
        setTimeout(() => opcionesRef.current?.querySelector<HTMLInputElement>('input:checked, input:not([disabled])')?.focus(), 0);
      } else {
        setErrores({ general: errorMessage(e) });
      }
    } finally {
      setGuardando(false);
    }
  };

  const alEnviar = (e: FormEvent) => {
    e.preventDefault();
    setHecho(null);
    if (!cambiado) return;
    if (sacaDeVerifactu && !motivo.trim()) {
      setErrores({ motivo: 'Explica en una frase por qué queda fuera (por ejemplo, quién lo ha confirmado).' });
      motivoRef.current?.focus();
      return;
    }
    // Sacar a la empresa de VERI*FACTU abre la emisión sin él: se pregunta antes.
    if (sacaDeVerifactu) setConfirmar(true);
    else guardar();
  };

  const siiGuardadaSinAjuste = guardada?.motivoExclusion === 'SII' && !guardada.sii;
  const siiSinConfirmar = !!guardada?.sii && guardada.motivoExclusion !== 'SII';
  const avisarForal = posibleForal && guardada?.motivoExclusion !== 'FORAL';

  const opciones: Array<{ valor: Opcion; titulo: string; ayuda: string; deshabilitada: boolean; porQue?: string }> = [
    { valor: 'NINGUNA', titulo: 'No, VERI*FACTU le afecta', ayuda: 'Lo normal en una sociedad con domicilio en territorio común que no lleva el SII.', deshabilitada: false },
    {
      valor: 'SII',
      titulo: 'Sí: lleva los libros del IVA por el SII',
      ayuda: 'Quien lleva los libros por el SII no tiene que usar VERI*FACTU.',
      deshabilitada: activo || !guardada?.sii,
      porQue: activo ? undefined : !guardada?.sii ? 'Primero márcalo en Impuestos > Ajustes fiscales.' : undefined,
    },
    {
      valor: 'FORAL',
      titulo: 'Sí: tiene el domicilio fiscal en el País Vasco o en Navarra',
      ayuda: 'Esas haciendas tienen su propio sistema.',
      deshabilitada: activo,
    },
  ];

  return (
    <section aria-labelledby={`${id}-titulo`} className={TARJETA}>
      <h2 id={`${id}-titulo`} className={TITULO_SECCION}>
        <SignOut size={20} className="shrink-0 text-slate-500" aria-hidden /> Empresas fuera de VERI*FACTU (SII o régimen foral)
      </h2>
      <p className="mt-2 text-sm text-slate-700">
        Casi nunca hace falta tocarlo. Solo si la gestoría confirma que la empresa lleva el SII o que tributa en el País Vasco o en Navarra.
      </p>

      {errorCarga ? (
        <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          No se ha podido leer: {errorCarga}{' '}
          <button type="button" onClick={cargar} className="font-medium underline">
            Volver a intentarlo
          </button>
        </p>
      ) : !guardada ? (
        <p className="mt-3 text-sm text-slate-500" aria-busy="true">
          Cargando…
        </p>
      ) : (
        <form onSubmit={alEnviar} noValidate className="mt-4 space-y-4">
          {siiGuardadaSinAjuste && (
            <Aviso>
              La exclusión por el SII no vale ahora: en Impuestos &gt; Ajustes fiscales ya no está marcado el SII. Mientras sea así, VERI*FACTU le afecta.
            </Aviso>
          )}
          {siiSinConfirmar && (
            <Aviso>
              En{' '}
              <Link href="/dashboard/configuracion/impuestos" className="font-medium underline">
                Ajustes fiscales
              </Link>{' '}
              está marcado que la empresa lleva el SII, pero nadie ha confirmado aquí que quede fuera de VERI*FACTU. Hasta que se confirme, le afecta.
            </Aviso>
          )}
          {avisarForal && (
            <Aviso>Por el domicilio, la empresa podría tributar en el País Vasco o en Navarra. Confírmalo con la gestoría antes de marcarlo.</Aviso>
          )}
          {activo && (
            <p className="text-sm text-slate-600">
              VERI*FACTU está activo: hay que seguir con él hasta el 31 de diciembre, así que ahora no se puede sacar a la empresa.
            </p>
          )}

          <fieldset ref={opcionesRef} disabled={!puedeEditar || guardando} aria-describedby={errores.opcion ? `${id}-error-opcion` : undefined}>
            <legend className="text-sm font-medium text-slate-900">¿La empresa queda fuera de VERI*FACTU?</legend>
            <div className="mt-2 space-y-2">
              {opciones.map((o) => (
                <label
                  key={o.valor}
                  className={`flex min-h-[44px] items-start gap-3 rounded-lg border p-3 text-sm ${
                    opcion === o.valor ? 'border-emerald-200 bg-emerald-50' : o.deshabilitada ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'
                  } ${o.deshabilitada ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <input
                    type="radio"
                    name={`${id}-opcion`}
                    value={o.valor}
                    checked={opcion === o.valor}
                    disabled={o.deshabilitada}
                    onChange={() => {
                      setOpcion(o.valor);
                      setErrores({});
                      setHecho(null);
                    }}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                  />
                  <span className="min-w-0">
                    <span className={`block font-medium ${o.deshabilitada ? 'text-slate-600' : 'text-slate-900'}`}>{o.titulo}</span>
                    <span className="block text-slate-600">{o.ayuda}</span>
                    {o.porQue && <span className="block font-medium text-slate-700">{o.porQue}</span>}
                  </span>
                </label>
              ))}
            </div>
            {errores.opcion && (
              <p id={`${id}-error-opcion`} className="mt-2 text-sm text-red-700">
                {errores.opcion}
              </p>
            )}
          </fieldset>

          {puedeEditar && cambiado && (
            <div>
              <label htmlFor={`${id}-motivo`} className="block text-sm font-medium text-slate-900">
                Motivo{sacaDeVerifactu ? '' : ' (opcional)'}
              </label>
              <textarea
                ref={motivoRef}
                id={`${id}-motivo`}
                rows={2}
                maxLength={MOTIVO_MAX}
                value={motivo}
                onChange={(e) => {
                  setMotivo(e.target.value);
                  setErrores((x) => ({ ...x, motivo: undefined }));
                }}
                disabled={guardando}
                aria-invalid={errores.motivo ? true : undefined}
                aria-describedby={`${id}-ayuda-motivo${errores.motivo ? ` ${id}-error-motivo` : ''}`}
                className={CAMPO}
              />
              <p id={`${id}-ayuda-motivo`} className="mt-1 text-xs text-slate-500">
                Por ejemplo, quién lo ha confirmado y cuándo. Queda en el registro de cambios.
              </p>
              {errores.motivo && (
                <p id={`${id}-error-motivo`} className="mt-1 text-sm text-red-700">
                  {errores.motivo}
                </p>
              )}
            </div>
          )}

          {errores.general && (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {errores.general}
            </p>
          )}
          {/* Tras guardar, el foco va a este mensaje: el botón «Guardar» queda desactivado. */}
          {hecho && (
            <p
              ref={hechoRef}
              tabIndex={-1}
              className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <CheckCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
              <span>{hecho}</span>
            </p>
          )}

          {puedeEditar && (
            <button type="submit" disabled={!cambiado || guardando} aria-busy={guardando || undefined} className={BOTON_PRINCIPAL}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
          )}
        </form>
      )}

      {confirmar && (
        <DialogoConfirmar
          titulo="¿Sacar a la empresa de VERI*FACTU?"
          textoConfirmar={guardando ? 'Guardando…' : 'Sí, sacarla'}
          peligro
          ocupado={guardando}
          onConfirmar={guardar}
          onCancelar={() => setConfirmar(false)}
        >
          <p>
            La app dejará de pedir VERI*FACTU para esta empresa y dejará emitir sus facturas sin él, también desde el {fechaLarga(INICIO_BLOQUEO)}.
          </p>
          <p>Hazlo solo si la gestoría ha confirmado que {opcion === 'SII' ? 'lleva los libros del IVA por el SII' : 'tributa en el País Vasco o en Navarra'}.</p>
        </DialogoConfirmar>
      )}
    </section>
  );
}

function Aviso({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
