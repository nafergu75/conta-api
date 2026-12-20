'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Certificate, ShieldWarning, WarningCircle } from '@phosphor-icons/react';
import { EVENTO_SESION, getUser, tieneAlgunPermiso } from '@/lib/auth';
import { fechaLarga, RUTA_CONFIG_VERIFACTU, type AvisoCertificado, type EstadoRedSeguridad } from '@/lib/verifactu';

/** Pantalla donde sale el aviso: cada una da la salida que tiene sentido allí. */
export type DondeAviso = 'lista' | 'formulario' | 'borrador';

const QUE_HACER: Record<DondeAviso, string> = {
  lista: 'Puedes seguir preparando borradores y proformas.',
  formulario: 'Guarda el borrador y pásalo a factura cuando VERI*FACTU esté activo.',
  borrador: 'Este borrador queda guardado. Lo podrás pasar a factura cuando VERI*FACTU esté activo.',
};

/**
 * Aviso de la red de seguridad de VERI*FACTU en Ventas, en el formulario de
 * factura y en el detalle de un borrador: el aviso previo (el mes previo a la fecha legal)
 * o, desde la fecha legal (hoy 6-10-2028), que ya no se puede emitir. Con el bloqueo, además de lo
 * que se puede hacer en esa pantalla, la salida para quien tiene que entregar
 * una factura ya: hacerla con otro programa y registrarla con el lector (la red
 * no bloquea las facturas que expidió otro programa). Debajo, si el certificado
 * de VERI*FACTU caduca en 30 días o menos (o ya ha caducado), su aviso. No pinta
 * nada si no hay nada que avisar.
 */
export default function AvisoRedSeguridad({ estado, donde }: { estado: EstadoRedSeguridad | null; donde: DondeAviso }) {
  if (!estado) return null;
  const certificado = estado.avisoCertificado ? <AvisoCertificadoVerifactu aviso={estado.avisoCertificado} /> : null;
  if (estado.bloquea) {
    return (
      <>
        <div role="alert" className="flex gap-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          <ShieldWarning size={20} weight="duotone" className="mt-0.5 shrink-0" aria-hidden />
          <div className="space-y-1">
            <p className="font-semibold">Todavía no se pueden emitir facturas de esta empresa</p>
            <p>
              Desde el {fechaLarga(estado.inicio)} hace falta tener VERI*FACTU activo para emitir. {QUE_HACER[donde]}
            </p>
            <p>
              Si tienes que entregar una factura ya, hazla con un programa que tenga VERI*FACTU (por ejemplo, el gratuito de la AEAT) y
              regístrala aquí con el{' '}
              <Link href="/dashboard/ventas/lector-ingresos" className="font-medium underline underline-offset-2">
                lector de facturas
              </Link>
              .
            </p>
          </div>
        </div>
        {certificado}
      </>
    );
  }
  if (estado.aviso) {
    return (
      <>
        <div role="status" className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <WarningCircle size={20} weight="duotone" className="mt-0.5 shrink-0" aria-hidden />
          <p>
            <span className="font-semibold">VERI*FACTU.</span> {estado.aviso}
          </p>
        </div>
        {certificado}
      </>
    );
  }
  return certificado;
}

const TITULO_CADUCIDAD: Record<AvisoCertificado['nivel'], string> = {
  aviso: 'Certificado: caduca pronto.',
  urgente: 'Certificado a punto de caducar.',
  caducado: 'Certificado caducado.',
};

/**
 * Aviso de caducidad del certificado de VERI*FACTU (30 y 7 días antes, y ya
 * caducado). Lo ve quien ve las ventas. El servidor dice solo qué pasa y
 * cuándo; lo que hay que hacer depende de quién lo lee: el administrador de la
 * empresa, que es quien puede sustituirlo, tiene el enlace a Configuración >
 * VERI*FACTU; los demás, que avisen al administrador.
 */
export function AvisoCertificadoVerifactu({ aviso }: { aviso: AvisoCertificado }) {
  const [esAdmin, setEsAdmin] = useState(false);
  useEffect(() => {
    // La sesión vive en el navegador: se lee tras montar y al cambiar los permisos.
    const leer = () => setEsAdmin(tieneAlgunPermiso(getUser(), ['admin:empresa']));
    leer();
    window.addEventListener(EVENTO_SESION, leer);
    return () => window.removeEventListener(EVENTO_SESION, leer);
  }, []);
  const rojo = aviso.nivel !== 'aviso';
  const caducado = aviso.nivel === 'caducado';
  return (
    <div
      role={rojo ? 'alert' : 'status'}
      className={`flex gap-3 rounded-lg border p-3 text-sm ${rojo ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}
    >
      <Certificate size={20} weight="duotone" className="mt-0.5 shrink-0" aria-hidden />
      <p className="min-w-0">
        <span className="font-semibold">{TITULO_CADUCIDAD[aviso.nivel] ?? 'Certificado de VERI*FACTU.'}</span> {aviso.texto}
        {esAdmin ? (
          <>
            {caducado ? ' Sube uno vigente en ' : ' Pide la renovación y sube el certificado nuevo en '}
            <Link href={RUTA_CONFIG_VERIFACTU} className="font-medium underline underline-offset-2">
              Configuración &gt; VERI*FACTU
            </Link>
            .
          </>
        ) : caducado ? (
          ' Avisa al administrador de la empresa para que suba uno vigente.'
        ) : (
          ' Avisa al administrador de la empresa para que lo renueve.'
        )}
      </p>
    </div>
  );
}
