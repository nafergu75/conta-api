'use client';

import { Warning } from '@phosphor-icons/react';
import { LIMITACIONES_MODELO_200 as L } from '@/lib/modelo200';

/** FIS-17: aviso fijo del modelo 200 con lo que la app calcula y lo que no. */
export function AvisoLimitaciones200() {
  return (
    <section role="note" aria-labelledby="limitaciones-200" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <h2 id="limitaciones-200" className="flex gap-2 font-semibold">
        <Warning size={18} className="mt-0.5 shrink-0" aria-hidden />
        {L.titulo}
      </h2>
      <div className="mt-2 grid gap-4 md:grid-cols-2">
        <div>
          <p className="font-medium">Qué calcula la app</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {L.calcula.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-medium">Qué no calcula</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {L.noCalcula.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      </div>
      <p className="mt-2">{L.cierre}</p>
    </section>
  );
}
