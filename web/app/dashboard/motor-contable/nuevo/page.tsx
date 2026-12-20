'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from '@phosphor-icons/react';
import { apiFetch, companyPath, errorMessage } from '@/lib/api';
import { getUser, tieneAlgunPermiso } from '@/lib/auth';
import {
  FormularioAsiento,
  guardarTrasGuardar,
  type CuerpoAsientoManual,
  type RespuestaAsientoManual,
} from '@/components/contabilidad/FormularioAsiento';

/**
 * Alta de un asiento manual. «Guardar borrador» lo deja en borrador;
 * «Guardar y contabilizar» lo guarda y despues lo aprueba. Si aprobar falla,
 * el borrador ya esta guardado: se lleva al detalle con el motivo.
 */
export default function NuevoAsientoPage() {
  const router = useRouter();
  const puedeEscribir = tieneAlgunPermiso(getUser(), ['contabilidad:write']);

  const guardar = async (cuerpo: CuerpoAsientoManual, accion: string) => {
    const r = await apiFetch<RespuestaAsientoManual>(companyPath('/accounting/journal-entries'), {
      method: 'POST',
      body: JSON.stringify(cuerpo),
    });
    let errorAprobar: string | undefined;
    if (accion === 'contabilizar') {
      try {
        await apiFetch(companyPath(`/accounting/journal-entries/${encodeURIComponent(r.journalEntryId)}/approve`), {
          method: 'POST',
          body: JSON.stringify({}),
        });
      } catch (err) {
        errorAprobar = errorMessage(err);
      }
    }
    guardarTrasGuardar(r.journalEntryId, {
      mensaje:
        accion === 'contabilizar' && !errorAprobar
          ? `Asiento ${r.numeroAsiento} guardado y contabilizado.`
          : `Asiento ${r.numeroAsiento} guardado como borrador.`,
      avisos: r.avisos,
      errorAprobar,
    });
    router.push(`/dashboard/motor-contable/${encodeURIComponent(r.journalEntryId)}`);
  };

  return (
    <div className="mx-auto max-w-5xl p-4 pb-24 md:p-8">
      <div className="mb-6 flex items-start gap-3">
        <Link href="/dashboard/motor-contable" className="rounded-lg p-2 transition hover:bg-slate-100" aria-label="Volver al Motor contable">
          <ArrowLeft size={20} />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 md:text-3xl">Nuevo asiento</h1>
          <p className="mt-1 text-slate-600">Un borrador no cuenta en la contabilidad hasta que lo contabilices.</p>
        </div>
      </div>

      {puedeEscribir ? (
        <FormularioAsiento
          acciones={[
            { id: 'contabilizar', etiqueta: 'Guardar y contabilizar', enviando: 'Guardando...', principal: true },
            { id: 'borrador', etiqueta: 'Guardar borrador', enviando: 'Guardando...' },
          ]}
          onEnviar={guardar}
        />
      ) : (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
          Para crear asientos hace falta el permiso de escritura en Contabilidad.
        </p>
      )}
    </div>
  );
}
