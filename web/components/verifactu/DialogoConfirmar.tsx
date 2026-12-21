'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { WarningCircle } from '@phosphor-icons/react';

/**
 * Pregunta antes de hacer algo que no se deshace solo (borrar el certificado,
 * crear la empresa de pruebas, sacar la empresa de VERI*FACTU).
 *
 * Accesible con el teclado: al abrirse el foco va a «Cancelar» (lo seguro),
 * el tabulador no sale de la ventana, Escape cancela y, al cerrarse, el foco
 * vuelve al botón que la abrió. Mientras se hace la acción no se puede cerrar,
 * los botones se desactivan y el foco se queda en la propia ventana (sin
 * escaparse con el tabulador); al acabar con error, vuelve a «Cancelar».
 */
export default function DialogoConfirmar({
  titulo,
  children,
  textoConfirmar,
  textoCancelar = 'Cancelar',
  peligro = false,
  ocupado = false,
  error,
  onConfirmar,
  onCancelar,
}: {
  titulo: string;
  children: ReactNode;
  textoConfirmar: string;
  textoCancelar?: string;
  peligro?: boolean;
  ocupado?: boolean;
  /** Error de la acción: se enseña dentro de la ventana, que sigue abierta. */
  error?: string | null;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  const id = useId();
  const cajaRef = useRef<HTMLDivElement>(null);
  const cancelarRef = useRef<HTMLButtonElement>(null);
  const ocupadoRef = useRef(ocupado);
  ocupadoRef.current = ocupado;
  const cancelarFn = useRef(onCancelar);
  cancelarFn.current = onCancelar;

  useEffect(() => {
    const volverA = document.activeElement as HTMLElement | null;
    cancelarRef.current?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!ocupadoRef.current) cancelarFn.current();
        return;
      }
      if (e.key !== 'Tab' || !cajaRef.current) return;
      const enfocables = Array.from(
        cajaRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled])'),
      );
      if (!enfocables.length) {
        // Mientras se hace la acción no hay nada que se pueda enfocar: el foco se queda en la ventana.
        e.preventDefault();
        cajaRef.current.focus({ preventScroll: true });
        return;
      }
      const primero = enfocables[0];
      const ultimo = enfocables[enfocables.length - 1];
      const dentro = cajaRef.current.contains(document.activeElement);
      if (!dentro || (e.shiftKey && document.activeElement === primero) || (!e.shiftKey && document.activeElement === ultimo)) {
        e.preventDefault();
        (e.shiftKey ? ultimo : primero).focus();
      }
    };
    window.addEventListener('keydown', alTeclear, true);
    return () => {
      window.removeEventListener('keydown', alTeclear, true);
      if (volverA && document.contains(volverA)) volverA.focus({ preventScroll: true });
    };
  }, []);

  // Al empezar la acción, los botones se desactivan y perderían el foco: pasa a la ventana. Al
  // acabar (con error, porque si sale bien la ventana se cierra), vuelve a «Cancelar».
  useEffect(() => {
    const caja = cajaRef.current;
    if (!caja) return;
    const activo = document.activeElement;
    if (ocupado && (activo === document.body || (activo instanceof HTMLButtonElement && caja.contains(activo)))) caja.focus({ preventScroll: true });
    if (!ocupado && activo === caja) cancelarRef.current?.focus({ preventScroll: true });
  }, [ocupado]);

  const claseConfirmar = peligro
    ? 'bg-rose-600 text-white hover:bg-rose-700'
    : 'bg-emerald-600 text-white hover:bg-emerald-700';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-center sm:p-4"
      role="presentation"
      onClick={() => !ocupado && onCancelar()}
    >
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- solo evita que el clic dentro cierre el diálogo; no es un control */}
      <div
        ref={cajaRef}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-titulo`}
        aria-describedby={`${id}-texto`}
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-xl bg-white p-5 shadow-xl focus:outline-none sm:rounded-xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          {peligro && <WarningCircle size={24} weight="duotone" className="mt-0.5 shrink-0 text-rose-600" aria-hidden />}
          <h2 id={`${id}-titulo`} className="min-w-0 break-words text-lg font-semibold text-slate-900">
            {titulo}
          </h2>
        </div>
        <div id={`${id}-texto`} className="mt-3 space-y-2 text-sm text-slate-700">
          {children}
        </div>
        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancelarRef}
            type="button"
            onClick={onCancelar}
            disabled={ocupado}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {textoCancelar}
          </button>
          <button
            type="button"
            onClick={onConfirmar}
            disabled={ocupado}
            aria-busy={ocupado || undefined}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-lg px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${claseConfirmar}`}
          >
            {textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
