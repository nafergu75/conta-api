'use client';

import { useEffect, useId, useState } from 'react';
import { CheckCircle, PlugsConnected, WarningCircle, XCircle } from '@phosphor-icons/react';
import { ApiError, errorMessage } from '@/lib/api';
import { codigoDelError } from '@/lib/erroresVerifactu';
import { CODIGO_PRUEBA_RECIENTE, detalleDelError, fechaHoraEspana, verifactuApi, type MetadatosCertificado, type UltimaPrueba } from '@/lib/verifactu';
import { BOTON_PRINCIPAL, TARJETA, TITULO_SECCION } from './estilos';

/** El servidor deja una prueba por minuto y empresa (la AEAT no admite pruebas seguidas). */
const ESPERA_SEGUNDOS = 60;

const NOMBRE_ENTORNO = { PRUEBAS: 'el entorno de pruebas de la AEAT', PRODUCCION: 'el entorno real de la AEAT' } as const;

/** Segundos que faltan para poder volver a probar, según la última prueba (como mucho un minuto). */
function esperaDesde(ultima: UltimaPrueba | null | undefined): number {
  if (!ultima) return 0;
  const pasados = (Date.now() - new Date(ultima.en).getTime()) / 1000;
  const falta = Math.ceil(ESPERA_SEGUNDOS - pasados);
  return falta > 0 && falta <= ESPERA_SEGUNDOS ? falta : 0;
}

/**
 * «Probar conexión» (Configuración > VERI*FACTU): una consulta al entorno de
 * pruebas de la AEAT con el certificado guardado. No envía facturas ni cambia
 * nada. Una conexión que falla también es un resultado, con su explicación.
 * Tras probar hay que esperar un minuto: el botón lo dice con una cuenta atrás.
 */
export default function ProbarConexionVerifactu({
  certificado,
  puedeEditar,
  bloqueo = null,
  onCambio,
}: {
  certificado: MetadatosCertificado | null;
  /** config:write (el administrador de la empresa). */
  puedeEditar: boolean;
  /** Por qué no se puede probar ahora (p. ej. faltan datos de la empresa), o null. */
  bloqueo?: string | null;
  onCambio: () => void;
}) {
  const id = useId();
  const [probando, setProbando] = useState(false);
  const [resultado, setResultado] = useState<UltimaPrueba | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [esperar, setEsperar] = useState(() => esperaDesde(certificado?.ultimaPrueba));

  // Con otro certificado (sustituido o borrado), el resultado de esta sesión ya no vale: manda el
  // guardado, y el minuto de espera vuelve a empezar desde su última prueba (uno nuevo no tiene).
  const huella = certificado?.huellaSha256 ?? null;
  const [huellaVista, setHuellaVista] = useState(huella);
  if (huella !== huellaVista) {
    setHuellaVista(huella);
    setResultado(null);
    setError(null);
    setEsperar(esperaDesde(certificado?.ultimaPrueba));
  }

  // Cuenta atrás de un segundo en un segundo.
  const contando = esperar > 0;
  useEffect(() => {
    if (!contando) return;
    const t = setInterval(() => setEsperar((s) => (s > 1 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [contando]);

  const probar = async () => {
    setProbando(true);
    setError(null);
    try {
      const r = await verifactuApi.probarConexion();
      setResultado({ en: r.en, entorno: r.entorno, ok: r.ok, tipo: r.tipo, mensaje: r.mensaje });
      setEsperar(ESPERA_SEGUNDOS);
      onCambio();
    } catch (e) {
      if (e instanceof ApiError && e.status === 429 && codigoDelError(e) === CODIGO_PRUEBA_RECIENTE) {
        const s = Number(detalleDelError(e, 'esperarSegundos'));
        const segundos = Number.isFinite(s) && s > 0 ? Math.min(Math.ceil(s), ESPERA_SEGUNDOS) : ESPERA_SEGUNDOS;
        setEsperar(segundos);
        setError(`Acabas de probar la conexión. Podrás volver a probar dentro de ${segundos} ${segundos === 1 ? 'segundo' : 'segundos'}.`);
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setProbando(false);
    }
  };

  const mostrado = resultado ?? certificado?.ultimaPrueba ?? null;
  const motivo = !puedeEditar
    ? 'Solo el administrador de la empresa puede probar la conexión.'
    : bloqueo || (!certificado ? 'Sube antes el certificado de la empresa.' : null);
  const desactivado = !!motivo || probando || esperar > 0;

  return (
    <section aria-labelledby={`${id}-titulo`} className={TARJETA}>
      <h2 id={`${id}-titulo`} className={TITULO_SECCION}>
        <PlugsConnected size={20} className="shrink-0 text-slate-500" aria-hidden /> Probar la conexión con la AEAT
      </h2>
      <p className="mt-2 text-sm text-slate-700">
        Hace una consulta al entorno de pruebas de la AEAT con el certificado guardado. No envía ninguna factura ni cambia nada.
      </p>

      <div className="mt-4">
        <button
          type="button"
          onClick={probar}
          disabled={desactivado}
          aria-busy={probando || undefined}
          aria-describedby={motivo ? `${id}-motivo` : undefined}
          className={BOTON_PRINCIPAL}
        >
          <PlugsConnected size={18} aria-hidden />
          {probando ? 'Probando…' : esperar > 0 ? `Podrás volver a probar en ${esperar} s` : 'Probar conexión'}
        </button>
        {motivo && (
          <p id={`${id}-motivo`} className="mt-2 text-sm text-slate-600">
            {motivo}
          </p>
        )}
        {probando && <p className="mt-2 text-sm text-slate-600">Puede tardar hasta diez segundos.</p>}
      </div>

      {/* El resultado se anuncia al cambiar (lectores de pantalla); el estado va con icono y texto, no solo con color. */}
      <div role="status" aria-live="polite" className="mt-4">
        {error && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        )}
        {mostrado && !error && <Resultado prueba={mostrado} reciente={!!resultado} />}
        {!mostrado && !error && certificado && <p className="text-sm text-slate-600">Todavía no se ha probado la conexión con este certificado.</p>}
      </div>
    </section>
  );
}

function Resultado({ prueba, reciente }: { prueba: UltimaPrueba; reciente: boolean }) {
  return (
    <div
      className={`flex items-start gap-3 rounded-lg border p-3 text-sm ${
        prueba.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'
      }`}
    >
      {prueba.ok ? (
        <CheckCircle size={22} weight="fill" className="mt-0.5 shrink-0 text-emerald-600" aria-hidden />
      ) : (
        <XCircle size={22} weight="fill" className="mt-0.5 shrink-0 text-rose-600" aria-hidden />
      )}
      <div className="min-w-0 space-y-1">
        <p className="font-semibold">{prueba.ok ? 'Conexión correcta' : 'La conexión no ha funcionado'}</p>
        {prueba.mensaje && <p className="break-words">{prueba.mensaje}</p>}
        <p className="text-xs opacity-80">
          {reciente ? 'Probada ahora' : 'Última prueba'}: {fechaHoraEspana(prueba.en)}, en {NOMBRE_ENTORNO[prueba.entorno] ?? prueba.entorno}.
        </p>
      </div>
    </div>
  );
}
