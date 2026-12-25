'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ClockCountdown, WarningCircle, XCircle } from '@phosphor-icons/react';
import { apiFetch, companyPath, errorMessage } from '@/lib/api';
import { EVENTO_SESION, getUser, tieneAlgunPermiso } from '@/lib/auth';
import { avisoRegistroFactura, leerRegistrosFactura, MAX_DESCRIPCION_OPERACION, type RegistrosFactura } from '@/lib/verifactuFactura';
import { puedeLeerVerifactu } from '@/lib/verifactu';
import { BOTON_PRINCIPAL, CAMPO } from './estilos';

/**
 * Estado del registro de VERI*FACTU de una factura emitida, en su ficha
 * (auditoría F5-03). Si la AEAT rechazó el registro o lo aceptó con errores,
 * enseña el código y el texto de la AEAT y, a quien puede reintentar los
 * envíos (config:write), el botón «Subsanar y reenviar». Si no se puede leer o
 * todo va bien, no pinta nada.
 */
export default function RegistroVerifactuFactura({ facturaId }: { facturaId: string }) {
  const [datos, setDatos] = useState<RegistrosFactura | null>(null);
  const [puedeSubsanar, setPuedeSubsanar] = useState(false);
  const [descripcion, setDescripcion] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  const vivo = useRef(true);

  const leer = useCallback(() => {
    if (!puedeLeerVerifactu()) return;
    apiFetch<unknown>(companyPath(`/verifactu/facturas/${encodeURIComponent(facturaId)}/registros`))
      .then((d) => {
        if (vivo.current) setDatos(leerRegistrosFactura(d));
      })
      .catch(() => {
        // Sin datos no se avisa de nada: la ficha sigue igual.
      });
  }, [facturaId]);

  useEffect(() => {
    vivo.current = true;
    leer();
    return () => {
      vivo.current = false;
    };
  }, [leer]);

  useEffect(() => {
    const leerSesion = () => setPuedeSubsanar(tieneAlgunPermiso(getUser(), ['config:write']));
    leerSesion();
    window.addEventListener(EVENTO_SESION, leerSesion);
    return () => window.removeEventListener(EVENTO_SESION, leerSesion);
  }, []);

  const subsanar = async () => {
    setEnviando(true);
    setResultado(null);
    try {
      const cuerpo = descripcion.trim() ? { descripcionOperacion: descripcion.trim() } : {};
      await apiFetch(companyPath(`/verifactu/facturas/${encodeURIComponent(facturaId)}/subsanar`), { method: 'POST', body: JSON.stringify(cuerpo) });
      if (!vivo.current) return;
      setResultado({ ok: true, texto: 'Hecho: se ha generado el registro de subsanación y la app lo envía a la AEAT. La respuesta saldrá aquí.' });
      setDescripcion('');
      leer();
    } catch (e) {
      if (vivo.current) setResultado({ ok: false, texto: `No se ha podido subsanar. ${errorMessage(e)}` });
    } finally {
      if (vivo.current) setEnviando(false);
    }
  };

  const aviso = datos ? avisoRegistroFactura(datos) : null;
  const mensaje = resultado && (
    <p role="status" className={`rounded-lg border p-3 text-sm ${resultado.ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
      {resultado.texto}
    </p>
  );
  if (!aviso) return mensaje || null;

  if (aviso.tipo === 'subsanando') {
    return (
      <div role="status" className="flex gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
        <ClockCountdown size={20} weight="duotone" className="mt-0.5 shrink-0" aria-hidden />
        <p>
          <span className="font-semibold">VERI*FACTU.</span> La subsanación de esta factura está enviada o en cola. Falta la respuesta de la AEAT.
        </p>
      </div>
    );
  }

  const rechazado = aviso.tipo === 'rechazado';
  return (
    <div className="space-y-2">
      <div role="alert" className={`flex gap-3 rounded-lg border p-3 text-sm ${rechazado ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
        {rechazado ? <XCircle size={20} weight="duotone" className="mt-0.5 shrink-0" aria-hidden /> : <WarningCircle size={20} weight="duotone" className="mt-0.5 shrink-0" aria-hidden />}
        <div className="min-w-0 space-y-2">
          <p>
            <span className="font-semibold">VERI*FACTU.</span>{' '}
            {rechazado ? 'La AEAT ha rechazado el registro de esta factura: no lo tiene.' : 'La AEAT ha aceptado el registro de esta factura, pero con errores: hay que subsanarlo.'}
            {aviso.codigo ? ` Código ${aviso.codigo}.` : ''}
          </p>
          {aviso.texto && <p className="break-words">Lo que dice la AEAT: «{aviso.texto}»</p>}
          <p>
            La subsanación vuelve a enviar el registro con los mismos datos de la factura. Puedes corregir la descripción de la operación. Si el error está en los importes o en el cliente, no se subsana: haz una factura rectificativa.
          </p>
          {aviso.subsanable && puedeSubsanar && (
            <div className="space-y-2">
              <label className="block text-sm font-medium">
                Descripción de la operación (opcional, solo si hay que corregirla)
                <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={MAX_DESCRIPCION_OPERACION} rows={2} className={CAMPO} />
              </label>
              <button type="button" disabled={enviando} onClick={subsanar} className={BOTON_PRINCIPAL}>
                {enviando ? 'Subsanando…' : 'Subsanar y reenviar'}
              </button>
            </div>
          )}
          {aviso.subsanable && !puedeSubsanar && <p>Para subsanarlo, avisa a quien gestiona la configuración de VERI*FACTU en la empresa.</p>}
        </div>
      </div>
      {mensaje}
    </div>
  );
}
