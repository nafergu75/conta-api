'use client';

import { useEffect, useId, useRef, useState, type Ref } from 'react';
import { CheckCircle, PlugsConnected, WarningCircle, XCircle } from '@phosphor-icons/react';
import { ApiError, errorMessage } from '@/lib/api';
import { codigoDelError } from '@/lib/erroresVerifactu';
import { CODIGO_PRUEBA_RECIENTE, detalleDelError, fechaHoraEspana, verifactuApi, type MetadatosCertificado, type UltimaPrueba } from '@/lib/verifactu';
import { BOTON_PRINCIPAL, TARJETA, TITULO_SECCION } from './estilos';

/** El servidor deja una prueba por minuto y empresa (la AEAT no admite pruebas seguidas). */
const ESPERA_SEGUNDOS = 60;

const NOMBRE_ENTORNO = { PRUEBAS: 'el entorno de pruebas de la AEAT', PRODUCCION: 'el entorno real de la AEAT' } as const;

/**
 * Segundos que faltan para poder volver a probar (como mucho un minuto), según
 * lo que dice el servidor: hasta cuándo hay que esperar o, si no lo manda, la
 * hora de la última prueba.
 */
function esperaDesde(c: MetadatosCertificado | null | undefined): number {
  if (!c) return 0;
  const hasta = c.proximaPruebaDesde
    ? new Date(c.proximaPruebaDesde).getTime()
    : c.ultimaPrueba
      ? new Date(c.ultimaPrueba.en).getTime() + ESPERA_SEGUNDOS * 1000
      : 0;
  const falta = Math.ceil((hasta - Date.now()) / 1000);
  return falta > 0 ? Math.min(falta, ESPERA_SEGUNDOS) : 0;
}

/** Un error de la prueba; `espera`: es el de «acabas de probar», que se va solo al acabar la cuenta atrás. */
type ErrorPrueba = { texto: string; espera: boolean };

/**
 * «Probar conexión» (Configuración > VERI*FACTU): una consulta al entorno de
 * pruebas de la AEAT con el certificado guardado. No envía facturas ni cambia
 * nada. Una conexión que falla también es un resultado, con su explicación.
 * Tras probar hay que esperar un minuto: el botón lo dice con una cuenta atrás.
 *
 * Teclado y lector de pantalla: al pulsar, el foco pasa al aviso «Probando…»
 * (el botón queda desactivado) y, al acabar, al resultado o al error.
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
  const [error, setError] = useState<ErrorPrueba | null>(null);
  const [esperar, setEsperar] = useState(() => esperaDesde(certificado));
  const probandoRef = useRef<HTMLParagraphElement>(null);
  const resultadoRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [foco, setFoco] = useState<null | 'probando' | 'salida'>(null);

  // Con otro certificado (sustituido, aunque sea el mismo fichero, o borrado) el resultado de esta
  // sesión ya no vale: manda el guardado. El minuto de espera NO vuelve a empezar: el servidor lo
  // sigue contando por empresa.
  const version = certificado ? `${certificado.huellaSha256}|${certificado.subidoEn}` : null;
  const [versionVista, setVersionVista] = useState(version);
  if (version !== versionVista) {
    setVersionVista(version);
    setResultado(null);
    setError(null);
    setEsperar((s) => Math.max(s, esperaDesde(certificado)));
  }

  // Cuenta atrás de un segundo en un segundo.
  const contando = esperar > 0;
  useEffect(() => {
    if (!contando) return;
    const t = setInterval(() => setEsperar((s) => (s > 1 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [contando]);

  // El aviso de «acabas de probar» se va cuando el botón vuelve a estar disponible.
  useEffect(() => {
    if (!contando) setError((e) => (e?.espera ? null : e));
  }, [contando]);

  // El foco, tras pintar: al aviso «Probando…» y, al terminar, al error o al resultado.
  useEffect(() => {
    if (foco === 'probando') probandoRef.current?.focus();
    if (foco === 'salida') (errorRef.current ?? resultadoRef.current)?.focus();
    if (foco) setFoco(null);
  }, [foco]);

  const probar = async () => {
    setProbando(true);
    setError(null);
    setFoco('probando');
    try {
      const r = await verifactuApi.probarConexion();
      setResultado({ en: r.en, entorno: r.entorno, ok: r.ok, tipo: r.tipo, mensaje: r.mensaje });
      setEsperar(ESPERA_SEGUNDOS);
      onCambio();
    } catch (e) {
      if (e instanceof ApiError && e.status === 429 && codigoDelError(e) === CODIGO_PRUEBA_RECIENTE) {
        const s = Number(detalleDelError(e, 'esperarSegundos'));
        setEsperar(Number.isFinite(s) && s > 0 ? Math.min(Math.ceil(s), ESPERA_SEGUNDOS) : ESPERA_SEGUNDOS);
        setError({ texto: 'Acabas de probar la conexión y la AEAT solo admite una prueba por minuto. El botón se activa solo cuando pase.', espera: true });
      } else {
        setError({ texto: errorMessage(e), espera: false });
      }
    } finally {
      setProbando(false);
      setFoco('salida');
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
      </div>

      {/* El foco va a lo que acaba de aparecer (probando, error o resultado); el estado va con icono y texto, no solo con color. */}
      <div className="mt-4 space-y-3">
        {probando && (
          <p ref={probandoRef} tabIndex={-1} className="text-sm text-slate-600 focus:outline-none">
            Probando la conexión con la AEAT. Puede tardar hasta diez segundos.
          </p>
        )}
        {error && (
          <p
            ref={errorRef}
            tabIndex={-1}
            className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
            <span>{error.texto}</span>
          </p>
        )}
        {mostrado && !probando && <Resultado cajaRef={resultadoRef} prueba={mostrado} reciente={!!resultado} />}
        {!mostrado && !probando && certificado && <p className="text-sm text-slate-600">Todavía no se ha probado la conexión con este certificado.</p>}
      </div>
    </section>
  );
}

function Resultado({ prueba, reciente, cajaRef }: { prueba: UltimaPrueba; reciente: boolean; cajaRef: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={cajaRef}
      tabIndex={-1}
      className={`flex items-start gap-3 rounded-lg border p-3 text-sm focus:outline-none focus-visible:ring-2 ${
        prueba.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900 focus-visible:ring-emerald-500' : 'border-rose-200 bg-rose-50 text-rose-900 focus-visible:ring-rose-500'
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
