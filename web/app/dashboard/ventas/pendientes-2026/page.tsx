'use client';

import { useEffect, useState } from 'react';
import { getUser, tieneAlgunPermiso, type SessionUser } from '@/lib/auth';
import { useEmpresaEspanola } from '@/lib/fiscal';
import { ANIO_GESTORIA } from '@/lib/arranque';
import { Nota } from '@/app/dashboard/contabilidad/arranque/comun';
import { Pendientes } from '@/app/dashboard/contabilidad/arranque/Pendientes';

const A = ANIO_GESTORIA;

/**
 * «Cobros pendientes de 2026» (menu de Ventas): las facturas de 2026 que los
 * clientes tenian sin pagar a 31-12, sin pasar por «Traer la contabilidad de
 * 2026», que pide contabilidad:read. Es la misma lista de esa pantalla, solo
 * con los cobros.
 */
export default function CobrosPendientesPage() {
  // La sesion vive en el navegador: se lee tras montar, para que el primer
  // render coincida con el del servidor.
  const [user, setUser] = useState<SessionUser | null>(null);
  const [montado, setMontado] = useState(false);
  useEffect(() => {
    setUser(getUser());
    setMontado(true);
  }, []);
  const espanola = useEmpresaEspanola();
  // Los mismos permisos con los que el servidor da las partidas de cobro.
  const puedeVer = tieneAlgunPermiso(user, ['ventas:read', 'tesoreria:read', 'contabilidad:read']);

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 pb-24 pt-6 md:px-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">Cobros pendientes de {A}</h1>
        <p className="mt-2 text-slate-600">Lo que tus clientes tenían sin pagar a 31 de diciembre de {A}, según la contabilidad que llevaba la gestoría.</p>
      </div>

      {!montado ? (
        <p className="text-slate-500">Cargando…</p>
      ) : espanola === false ? (
        <Nota tipo="info">Esto es para las empresas españolas cuya contabilidad llevaba una gestoría. Esta empresa no lo necesita.</Nota>
      ) : puedeVer ? (
        <Pendientes solo="COBRO" />
      ) : (
        <Nota tipo="info">Tu acceso no incluye ver los cobros.</Nota>
      )}
    </div>
  );
}
