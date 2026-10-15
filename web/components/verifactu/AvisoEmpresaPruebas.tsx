'use client';

import { Flask } from '@phosphor-icons/react';

/** Dónde sale: cada pantalla dice lo que importa allí. */
export type DondeAvisoPruebas = 'configuracion' | 'lista' | 'formulario' | 'factura';

const TEXTO: Record<DondeAvisoPruebas, string> = {
  configuracion: 'Sus facturas solo van al entorno de pruebas de la AEAT y no tienen validez.',
  lista: 'Las facturas de esta empresa solo van al entorno de pruebas de la AEAT y no tienen validez. No se las entregues a ningún cliente.',
  formulario: 'Esta factura solo irá al entorno de pruebas de la AEAT y no tendrá validez. No se la entregues a ningún cliente.',
  factura: 'Esta factura es de pruebas: no tiene validez y su PDF lleva la marca «PRUEBAS – SIN VALIDEZ».',
};

/**
 * Aviso fijo de las empresas de pruebas de VERI*FACTU (las crea el
 * administrador global con el NIF de una empresa real, para probar con la
 * AEAT sin tocar las facturas de verdad). Sale en Configuración > VERI*FACTU,
 * en Ventas, en el formulario de factura y en el detalle de una factura.
 */
export default function AvisoEmpresaPruebas({ donde, de }: { donde: DondeAvisoPruebas; de?: string | null }) {
  return (
    <div role="note" aria-label="Empresa de pruebas" className="flex gap-3 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">
      <Flask size={20} weight="duotone" className="mt-0.5 shrink-0 text-indigo-700" aria-hidden />
      <p className="min-w-0">
        <span className="font-semibold">Empresa de pruebas de VERI*FACTU{de ? ` de «${de}»` : ''}.</span> {TEXTO[donde]}
      </p>
    </div>
  );
}
