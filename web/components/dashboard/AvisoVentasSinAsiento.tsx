'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch, companyPath } from '@/lib/api';
import { getUser, tieneAlgunPermiso } from '@/lib/auth';
import { formatoImporte } from '@/lib/moneda';

interface ResumenSinAsiento {
  total: number;
  importe: number;
  facturas: Array<{ id: string; numeroCompleto: string | null }>;
}

const MAX_ENLACES = 5;

/**
 * Aviso del panel: ventas emitidas en el año que no tienen asiento (CAL-02).
 * Cuentan en el IVA pero no en la contabilidad, y el cierre del ejercicio no
 * deja cerrar mientras queden. Antes solo se veía abriendo la factura una a una.
 *
 * Va en su propio componente para pedir GET /income-invoices/control/sin-asiento
 * solo cuando hay un año (el panel lo pinta con ventas:read o contabilidad:read,
 * los permisos de la ruta). Sin acceso (403) o si falla, no pinta nada: es un
 * aviso, el resto del panel sigue igual.
 */
export function AvisoVentasSinAsiento({ anio, moneda }: { anio: number; moneda: string }) {
  const [datos, setDatos] = useState<ResumenSinAsiento | null>(null);

  useEffect(() => {
    let vigente = true;
    setDatos(null);
    apiFetch<ResumenSinAsiento>(companyPath(`/income-invoices/control/sin-asiento?anio=${anio}`)).then(
      (r) => {
        if (vigente) setDatos(r);
      },
      () => {
        if (vigente) setDatos(null);
      },
    );
    return () => {
      vigente = false;
    };
  }, [anio]);

  if (!datos || !datos.total) return null;
  const n = datos.total;
  const enlaces = datos.facturas.slice(0, MAX_ENLACES);
  return (
    <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p>
        <span className="font-semibold">
          {n} {n === 1 ? 'factura de venta emitida' : 'facturas de venta emitidas'} en {anio} sin asiento ({formatoImporte(datos.importe, moneda)})
        </span>
        : {n === 1 ? 'cuenta' : 'cuentan'} en el IVA pero no en la contabilidad.{' '}
        {tieneAlgunPermiso(getUser(), ['contabilidad:write'])
          ? 'Contabilízalas desde su ficha (apartado «Contabilidad»); sin hacerlo no se podrá cerrar el ejercicio.'
          : 'Avisa a quien lleva la contabilidad de la empresa.'}
      </p>
      <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {enlaces.map((f) => (
          <li key={f.id}>
            <Link href={`/dashboard/facturas/${f.id}`} className="font-medium text-amber-900 underline hover:text-amber-700">
              {f.numeroCompleto ?? 'Sin número'}
            </Link>
          </li>
        ))}
        {n > enlaces.length && <li className="text-amber-800">y {n - enlaces.length} más</li>}
      </ul>
    </div>
  );
}
