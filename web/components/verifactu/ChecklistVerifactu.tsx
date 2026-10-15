'use client';

import { useId } from 'react';
import { CheckCircle, Circle, ListChecks } from '@phosphor-icons/react';
import { fechaHoraEspana, type EntornoVerifactu, type EstadoVerifactu, type PuntoChecklist } from '@/lib/verifactu';
import { TARJETA, TITULO_SECCION } from './estilos';

const ESTADO: Record<EstadoVerifactu, { texto: string; clase: string }> = {
  DESACTIVADO: { texto: 'Desactivado', clase: 'border-slate-200 bg-slate-100 text-slate-700' },
  PRUEBAS: { texto: 'En pruebas', clase: 'border-indigo-200 bg-indigo-50 text-indigo-700' },
  ACTIVO: { texto: 'Activo', clase: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
};

const ENTORNO: Record<EntornoVerifactu, string> = {
  PRUEBAS: 'con el entorno de pruebas de la AEAT',
  PRODUCCION: 'con el entorno real de la AEAT',
};

/** Estado de VERI*FACTU en la empresa, como etiqueta con texto (no solo color). */
export function EstadoVerifactuChip({ estado, entorno }: { estado: EstadoVerifactu; entorno: EntornoVerifactu }) {
  const e = ESTADO[estado] ?? ESTADO.DESACTIVADO;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-700">
      <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${e.clase}`}>{e.texto}</span>
      {estado !== 'DESACTIVADO' && <span>{ENTORNO[entorno] ?? entorno}</span>}
    </span>
  );
}

/**
 * Estado y activación (Configuración > VERI*FACTU): el estado de la empresa y
 * la lista de lo que hace falta para activar VERI*FACTU en el entorno real.
 * Solo se lee: de momento no hay botón de activar (llega en una versión
 * posterior) y esta pantalla no activa nada.
 */
export default function ChecklistVerifactu({
  checklist,
  estado,
  entorno,
  activaDesde,
  empresaPruebas = false,
}: {
  checklist: PuntoChecklist[];
  estado: EstadoVerifactu;
  entorno: EntornoVerifactu;
  activaDesde: string | null;
  /** Empresa de pruebas: nunca se activa en el entorno real, así que no lleva la lista. */
  empresaPruebas?: boolean;
}) {
  const id = useId();
  const hechos = checklist.filter((p) => p.cumplido).length;
  const cabecera = (
    <>
      <h2 id={`${id}-titulo`} className={TITULO_SECCION}>
        <ListChecks size={20} className="shrink-0 text-slate-500" aria-hidden /> Estado y activación
      </h2>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600">Estado en esta empresa:</span>
        <EstadoVerifactuChip estado={estado} entorno={entorno} />
      </div>
    </>
  );
  if (empresaPruebas) {
    return (
      <section aria-labelledby={`${id}-titulo`} className={TARJETA}>
        {cabecera}
        <p className="mt-3 text-sm text-slate-700">
          Es una empresa de pruebas: solo trabaja con el entorno de pruebas de la AEAT y nunca se activa en el entorno real.
        </p>
      </section>
    );
  }
  return (
    <section aria-labelledby={`${id}-titulo`} className={TARJETA}>
      {cabecera}
      {estado === 'ACTIVO' && activaDesde && <p className="mt-1 text-sm text-slate-600">Activo desde el {fechaHoraEspana(activaDesde)}.</p>}

      <p className="mt-4 text-sm font-medium text-slate-900">
        Lo que hace falta para activarlo en el entorno real ({hechos} de {checklist.length} hecho{checklist.length === 1 ? '' : 's'}):
      </p>
      <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
        {checklist.map((p) => (
          <li key={p.clave} className="flex items-start gap-3 px-3 py-2.5 text-sm">
            {p.cumplido ? (
              <CheckCircle size={20} weight="fill" className="mt-0.5 shrink-0 text-emerald-600" aria-hidden />
            ) : (
              <Circle size={20} className="mt-0.5 shrink-0 text-slate-400" aria-hidden />
            )}
            <div className="min-w-0">
              <p className="text-slate-900">
                <span className="sr-only">{p.cumplido ? 'Hecho: ' : 'Pendiente: '}</span>
                {p.texto}
                <span
                  aria-hidden
                  className={`ml-2 inline-flex whitespace-nowrap rounded-full px-2 py-0.5 align-middle text-[11px] font-medium ${
                    p.cumplido ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {p.cumplido ? 'Hecho' : 'Pendiente'}
                </span>
              </p>
              {/* «Pendiente.» a secas ya lo dice la etiqueta. */}
              {p.detalle && p.detalle !== 'Pendiente.' && <p className="text-slate-600">{p.detalle}</p>}
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-slate-700">La activación llegará en una versión posterior de la app. Desde esta pantalla no se activa nada.</p>
    </section>
  );
}
