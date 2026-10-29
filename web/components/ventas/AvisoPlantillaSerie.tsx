'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowSquareOut, Info } from '@phosphor-icons/react';
import { plantillaPorCasilla, RUTA_AJUSTES_FACTURACION, type MotivoPlantilla } from '@/lib/plantillasFactura';

const RUTA_SERIES = '/dashboard/configuracion/series';

/**
 * Aviso discreto (no es un error) encima de las líneas de Nueva factura y de
 * Nueva proforma: la serie elegida es la A o la B (en proformas, la PA o la
 * PB), no tiene plantilla elegida y usa la estándar porque su casilla de
 * Configuración > Facturación está sin marcar (`motivoPlantilla` 'sinIeepnr' o
 * 'sinCeramica', lo dice el servidor). Dice qué casilla marcar y, si la serie
 * es para otra cosa, que se le puede elegir la «Estándar» en Configuración >
 * Series (así deja de salir para todos). En cualquier otro caso no sale.
 *
 * Los enlaces se abren en una pestaña nueva: el documento a medio hacer no se pierde.
 */
export default function AvisoPlantillaSerie({ codigo, motivo, proforma = false }: { codigo: string; motivo?: MotivoPlantilla | string; proforma?: boolean }) {
  const casilla = plantillaPorCasilla(motivo);
  if (!casilla) return null;

  return (
    <div role="note" className="border-b border-sky-200 bg-sky-50 px-5 py-2 text-sm text-sky-900">
      <p className="flex min-w-0 gap-2">
        <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          Esta serie usa la plantilla estándar. Para {proforma ? 'hacer proformas' : 'facturar'} con las columnas de la plantilla {casilla.plantilla} ({casilla.que}), marca «{casilla.casilla}» en{' '}
          <EnlaceOtraPestana href={RUTA_AJUSTES_FACTURACION}>Configuración &gt; Facturación</EnlaceOtraPestana>. Si la serie {codigo} es para otra cosa, elige
          en ella la plantilla «Estándar» en <EnlaceOtraPestana href={RUTA_SERIES}>Configuración &gt; Series</EnlaceOtraPestana> y este aviso dejará de salir.
        </span>
      </p>
    </div>
  );
}

/** Enlace que se abre en una pestaña nueva (lo dice el icono y, para el lector de pantalla, el texto oculto). */
function EnlaceOtraPestana({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap font-medium underline">
      {children}
      <ArrowSquareOut size={12} className="ml-0.5 inline align-baseline" aria-hidden="true" />
      <span className="sr-only"> (se abre en una pestaña nueva)</span>
    </Link>
  );
}
