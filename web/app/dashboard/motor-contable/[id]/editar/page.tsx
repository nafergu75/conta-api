'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft } from '@phosphor-icons/react';
import { apiFetch, companyPath, errorMessage } from '@/lib/api';
import {
  FormularioAsiento,
  guardarTrasGuardar,
  type CuerpoAsientoManual,
  type RespuestaAsientoManual,
  type ValoresIniciales,
} from '@/components/contabilidad/FormularioAsiento';

/** Edicion de un borrador manual: GET del detalle y PUT /accounting/journal-entries/:id. */

interface LineaDetalle {
  accountCode: string;
  descripcion?: string;
  debe: number | string;
  haber: number | string;
}

interface AsientoDetalle {
  numeroAsiento: string;
  fecha: string;
  descripcion: string;
  lineas?: LineaDetalle[];
}

interface Detalle {
  asiento?: AsientoDetalle;
  data?: AsientoDetalle;
  lineas?: LineaDetalle[];
  permitidoEditar?: boolean;
}

const num = (v: unknown) => Number(v) || 0;

export default function EditarAsientoPage() {
  const params = useParams();
  const router = useRouter();
  const asientoId = params.id as string;
  const detalle = `/dashboard/motor-contable/${encodeURIComponent(asientoId)}`;

  const [inicial, setInicial] = useState<ValoresIniciales | null>(null);
  const [numero, setNumero] = useState('');
  const [permitido, setPermitido] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const r = await apiFetch<Detalle>(companyPath(`/accounting/journal-entries/${encodeURIComponent(asientoId)}`));
        const a = r.asiento ?? r.data;
        if (!a) throw new Error('No se pudo leer el asiento.');
        setNumero(a.numeroAsiento);
        setPermitido(r.permitidoEditar === true);
        setInicial({
          fecha: String(a.fecha ?? '').slice(0, 10),
          descripcion: a.descripcion ?? '',
          lineas: (r.lineas ?? a.lineas ?? []).map((l) => ({
            cuenta: l.accountCode,
            debe: num(l.debe),
            haber: num(l.haber),
            concepto: l.descripcion ?? '',
          })),
        });
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    })();
  }, [asientoId]);

  const guardar = async (cuerpo: CuerpoAsientoManual) => {
    const r = await apiFetch<RespuestaAsientoManual>(companyPath(`/accounting/journal-entries/${encodeURIComponent(asientoId)}`), {
      method: 'PUT',
      body: JSON.stringify(cuerpo),
    });
    guardarTrasGuardar(asientoId, { mensaje: `Cambios guardados en el asiento ${r.numeroAsiento}.`, avisos: r.avisos });
    router.push(detalle);
  };

  return (
    <div className="mx-auto max-w-5xl p-4 pb-24 md:p-8">
      <div className="mb-6 flex items-start gap-3">
        <Link href={detalle} className="rounded-lg p-2 transition hover:bg-slate-100" aria-label="Volver al asiento">
          <ArrowLeft size={20} />
        </Link>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 md:text-3xl">Editar asiento</h1>
          {numero && <p className="mt-1 font-mono text-slate-600 break-all">{numero}</p>}
        </div>
      </div>

      {loading ? (
        <div className="text-center text-slate-500">Cargando asiento...</div>
      ) : error ? (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
          {error}
        </div>
      ) : !permitido ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
          Solo se pueden editar los asientos manuales en borrador.{' '}
          <Link href={detalle} className="font-semibold underline">
            Volver al asiento
          </Link>
        </div>
      ) : (
        inicial && (
          <FormularioAsiento
            inicial={inicial}
            acciones={[{ id: 'guardar', etiqueta: 'Guardar cambios', enviando: 'Guardando...', principal: true }]}
            onEnviar={guardar}
          />
        )
      )}
    </div>
  );
}
