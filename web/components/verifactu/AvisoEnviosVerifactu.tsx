'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowClockwise, Certificate, CheckCircle, ClockCountdown, CloudWarning, ShieldWarning, WarningCircle, XCircle } from '@phosphor-icons/react';
import { ApiError, errorMessage } from '@/lib/api';
import { EVENTO_SESION, getUser, tieneAlgunPermiso } from '@/lib/auth';
import { fechaHoraEspana, puedeLeerVerifactu, RUTA_CONFIG_VERIFACTU, verifactuApi, type EnviosEntorno, type EstadoEnvios } from '@/lib/verifactu';
import { BOTON_PELIGRO } from './estilos';

/** Sin incidencia, un registro que lleva más de esto sin enviarse ya merece un aviso suave. */
const MINUTOS_PENDIENTE = 15;
/** Tras «Reintentar» el servidor envía en segundo plano (hasta 8 s): se vuelve a mirar pasado ese rato. */
const RELEER_TRAS_REINTENTAR_MS = 10_000;

/** Lo que hay que contar de un entorno. */
type Aviso =
  | { tipo: 'bloqueado'; n: number; codigo: string | null; desde: string | null }
  | { tipo: 'certificado'; n: number; caducado: boolean; desde: string | null }
  | { tipo: 'incidencia'; n: number; desde: string | null }
  | { tipo: 'pendientes'; n: number; desde: string }
  | { tipo: 'errores'; n: number; rechazados: boolean };

/**
 * Con la incidencia abierta, desde cuándo hay registros sin enviar: el más
 * antiguo entre el pendiente más viejo (`desde`, sin los bloqueados) y el
 * inicio de la incidencia. Sin incidencia, null.
 */
function desdeIncidencia(e: EnviosEntorno): string | null {
  if (!e.incidenciaDesde) return null;
  if (!e.desde) return e.incidenciaDesde;
  return Date.parse(e.desde) < Date.parse(e.incidenciaDesde) ? e.desde : e.incidenciaDesde;
}

/**
 * Avisos de un entorno, de lo más urgente a lo menos. De los registros sin
 * enviar sale uno solo: el envío parado (por la AEAT o por el certificado),
 * si no la incidencia (art. 16.4 de la Orden: con el número de registros) y,
 * si no, los que llevan más de 15 minutos esperando. Si el envío está parado
 * con la incidencia abierta, el aviso del parón lleva también desde cuándo hay
 * registros sin enviar, para no perder lo que exige el art. 16.4. Aparte, las facturas que
 * la AEAT rechazó o aceptó con errores. Lista vacía: todo va bien.
 *
 * Un entorno de producción que este despliegue no puede enviar
 * (PRODUCCION_BLOQUEADA, solo en vistas previas) no da el aviso suave: allí no
 * hay nada que hacer.
 */
function avisosDeEntorno(e: EnviosEntorno, ahora: number): Aviso[] {
  const avisos: Aviso[] = [];
  const sinEnviar = e.pendientes + e.bloqueados;
  if (sinEnviar > 0) {
    if (e.motivoParado === 'BLOQUEADO' || e.bloqueados > 0) {
      avisos.push({ tipo: 'bloqueado', n: sinEnviar, codigo: e.codigoBloqueo, desde: desdeIncidencia(e) });
    } else if (e.motivoParado === 'SIN_CERTIFICADO' || e.motivoParado === 'CERTIFICADO_CADUCADO') {
      avisos.push({ tipo: 'certificado', n: sinEnviar, caducado: e.motivoParado === 'CERTIFICADO_CADUCADO', desde: desdeIncidencia(e) });
    } else if (e.incidenciaDesde) {
      // «Sin enviar desde» el más antiguo: puede llevar esperando más que la incidencia.
      avisos.push({ tipo: 'incidencia', n: sinEnviar, desde: e.desde ?? e.incidenciaDesde });
    } else if (e.motivoParado !== 'PRODUCCION_BLOQUEADA' && e.desde && ahora - Date.parse(e.desde) > MINUTOS_PENDIENTE * 60_000) {
      avisos.push({ tipo: 'pendientes', n: sinEnviar, desde: e.desde });
    }
  }
  const conErrores = e.rechazados + e.conErrores;
  if (conErrores > 0) avisos.push({ tipo: 'errores', n: conErrores, rechazados: e.rechazados > 0 });
  return avisos;
}

const numero = (n: number) => n.toLocaleString('es-ES');

const TONO = {
  rojo: 'border-rose-200 bg-rose-50 text-rose-800',
  ambar: 'border-amber-200 bg-amber-50 text-amber-900',
  gris: 'border-slate-200 bg-slate-50 text-slate-700',
} as const;

function Recuadro({ tono, icono, children }: { tono: keyof typeof TONO; icono: ReactNode; children: ReactNode }) {
  return (
    <div role={tono === 'rojo' ? 'alert' : 'status'} className={`flex gap-3 rounded-lg border p-3 text-sm ${TONO[tono]}`}>
      {icono}
      <div className="min-w-0 space-y-2">{children}</div>
    </div>
  );
}

const ICONO = 'mt-0.5 shrink-0';

const enlaceConfiguracion = (
  <Link href={RUTA_CONFIG_VERIFACTU} className="font-medium underline underline-offset-2">
    Configuración &gt; VERI*FACTU
  </Link>
);

type Resultado = { ok: boolean; texto: string };

/**
 * Aviso de los envíos de VERI*FACTU a la AEAT en Ventas (listado, formulario
 * y ficha de factura). Lee GET /verifactu/envios al montar y no pinta nada si
 * todo va bien o si no se puede leer: la pantalla sigue como si nada.
 *
 * Si la AEAT rechazó el envío entero, quien puede cambiar la configuración
 * (puedeReintentar, del servidor) tiene el botón «Reintentar»; al terminar se
 * dice qué ha pasado y se vuelve a leer el estado, ahora y cuando haya dado
 * tiempo al envío en segundo plano. El enlace a Configuración > VERI*FACTU es
 * para el administrador de la empresa, como en el aviso del certificado; los
 * demás, que le avisen.
 */
export default function AvisoEnviosVerifactu() {
  const [estado, setEstado] = useState<{ datos: EstadoEnvios; leidoEn: number } | null>(null);
  const [esAdmin, setEsAdmin] = useState(false);
  const [reintentando, setReintentando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [enfocar, setEnfocar] = useState(false);
  const resultadoRef = useRef<HTMLDivElement>(null);
  const vivo = useRef(true);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  const leer = useCallback(() => {
    if (!puedeLeerVerifactu()) return;
    verifactuApi
      .envios()
      .then((datos) => {
        if (vivo.current) setEstado({ datos, leidoEn: Date.now() });
      })
      .catch(() => {
        // Sin estado no se avisa de nada; si ya había uno, se queda el último que se leyó.
      });
  }, []);

  useEffect(() => {
    vivo.current = true;
    leer();
    return () => {
      vivo.current = false;
      if (temporizador.current) clearTimeout(temporizador.current);
    };
  }, [leer]);

  useEffect(() => {
    // La sesión vive en el navegador: se lee tras montar y al cambiar los permisos.
    const leerSesion = () => setEsAdmin(tieneAlgunPermiso(getUser(), ['admin:empresa']));
    leerSesion();
    window.addEventListener(EVENTO_SESION, leerSesion);
    return () => window.removeEventListener(EVENTO_SESION, leerSesion);
  }, []);

  // Al terminar «Reintentar», el foco va al resultado (el botón puede desaparecer con el aviso).
  useEffect(() => {
    if (!enfocar) return;
    resultadoRef.current?.focus();
    setEnfocar(false);
  }, [enfocar]);

  const reintentar = async () => {
    setReintentando(true);
    setResultado(null);
    try {
      const { reactivados } = await verifactuApi.reintentarEnvios();
      if (!vivo.current) return;
      setResultado({
        ok: true,
        texto:
          reactivados > 0
            ? 'Hecho: la app vuelve a enviar a la AEAT los registros parados. Si la AEAT los vuelve a rechazar, saldrá aquí otra vez el aviso.'
            : 'No quedaba ningún registro parado: puede que alguien lo haya reintentado ya.',
      });
      leer();
      if (temporizador.current) clearTimeout(temporizador.current);
      temporizador.current = setTimeout(leer, RELEER_TRAS_REINTENTAR_MS);
    } catch (e) {
      if (!vivo.current) return;
      setResultado({
        ok: false,
        texto:
          e instanceof ApiError && e.status === 429
            ? 'Ya se ha pulsado Reintentar hace menos de un minuto. Espera un momento y vuelve a probar.'
            : `No se ha podido reintentar. ${errorMessage(e)}`,
      });
    } finally {
      if (vivo.current) {
        setReintentando(false);
        setEnfocar(true);
      }
    }
  };

  const puedeReintentar = !!estado?.datos.puedeReintentar;
  const entornos = estado ? estado.datos.entornos.map((e) => ({ e, avisos: avisosDeEntorno(e, estado.leidoEn) })) : [];
  const hayAvisos = entornos.some((x) => x.avisos.length > 0);
  if (!hayAvisos && !resultado) return null;

  const pintar = (e: EnviosEntorno, a: Aviso) => {
    const clave = `${e.entorno}-${a.tipo}`;
    const titulo = <span className="font-semibold">{e.entorno === 'PRUEBAS' ? 'VERI*FACTU (entorno de pruebas).' : 'VERI*FACTU.'}</span>;
    switch (a.tipo) {
      case 'bloqueado':
        return (
          <Recuadro key={clave} tono="rojo" icono={<ShieldWarning size={20} weight="duotone" className={ICONO} aria-hidden />}>
            <p>
              {titulo} La AEAT ha rechazado el envío de los registros{a.codigo ? ` (código ${a.codigo})` : ''}.{' '}
              {a.n === 1 ? 'Hay 1 registro parado' : `Hay ${numero(a.n)} registros parados`}
              {a.desde ? `, sin enviar a la AEAT desde el ${fechaHoraEspana(a.desde)}.` : '.'}{' '}
              {esAdmin ? (
                <>
                  Revisa el certificado y los datos de la empresa en {enlaceConfiguracion}
                  {puedeReintentar ? ' y pulsa Reintentar.' : '.'}
                </>
              ) : (
                <>
                  Avisa al administrador para que revise el certificado y los datos de la empresa.
                  {puedeReintentar && ' Después, pulsa Reintentar.'}
                </>
              )}
            </p>
            {puedeReintentar && (
              <button type="button" onClick={reintentar} disabled={reintentando} aria-busy={reintentando || undefined} className={BOTON_PELIGRO}>
                <ArrowClockwise size={18} className={reintentando ? 'motion-safe:animate-spin' : undefined} aria-hidden />
                {reintentando ? 'Reintentando…' : 'Reintentar'}
              </button>
            )}
          </Recuadro>
        );
      case 'certificado':
        return (
          <Recuadro key={clave} tono="rojo" icono={<Certificate size={20} weight="duotone" className={ICONO} aria-hidden />}>
            <p>
              {titulo} Hay {a.n === 1 ? '1 registro' : `${numero(a.n)} registros`} sin enviar a la AEAT
              {a.desde ? ` desde el ${fechaHoraEspana(a.desde)}` : ''} porque{' '}
              {a.caducado ? 'el certificado ha caducado.' : 'falta el certificado.'}{' '}
              {esAdmin ? (
                <>
                  {a.caducado ? 'Sube uno vigente en ' : 'Súbelo en '}
                  {enlaceConfiguracion}.
                </>
              ) : a.caducado ? (
                'Avisa al administrador de la empresa para que suba uno vigente.'
              ) : (
                'Avisa al administrador de la empresa para que lo suba.'
              )}
            </p>
          </Recuadro>
        );
      case 'incidencia':
        return (
          <Recuadro key={clave} tono="ambar" icono={<CloudWarning size={20} weight="duotone" className={ICONO} aria-hidden />}>
            <p>
              {titulo} Hay {a.n === 1 ? '1 registro' : `${numero(a.n)} registros`} sin enviar a la AEAT
              {a.desde ? ` desde el ${fechaHoraEspana(a.desde)}` : ''}. La app sigue reintentando sola; no hace falta que hagas nada.
            </p>
          </Recuadro>
        );
      case 'pendientes':
        return (
          <Recuadro key={clave} tono="gris" icono={<ClockCountdown size={20} weight="duotone" className={ICONO} aria-hidden />}>
            <p>
              {titulo}{' '}
              {a.n === 1
                ? `Hay 1 registro pendiente de enviar a la AEAT desde el ${fechaHoraEspana(a.desde)}. La app lo enviará sola; no hace falta que hagas nada.`
                : `Hay ${numero(a.n)} registros pendientes de enviar a la AEAT desde el ${fechaHoraEspana(a.desde)}. La app los enviará sola; no hace falta que hagas nada.`}
            </p>
          </Recuadro>
        );
      case 'errores':
        return (
          <Recuadro key={clave} tono={a.rechazados ? 'rojo' : 'ambar'} icono={<WarningCircle size={20} weight="duotone" className={ICONO} aria-hidden />}>
            <p>
              {titulo}{' '}
              {a.n === 1 ? '1 factura tiene errores en la AEAT. Hay que corregirla.' : `${numero(a.n)} facturas tienen errores en la AEAT. Hay que corregirlas.`}
            </p>
          </Recuadro>
        );
    }
  };

  return (
    <div className="space-y-3">
      {entornos.flatMap(({ e, avisos }) => avisos.map((a) => pintar(e, a)))}
      {resultado && (
        <div
          ref={resultadoRef}
          tabIndex={-1}
          role={resultado.ok ? 'status' : 'alert'}
          className={`flex gap-3 rounded-lg border p-3 text-sm focus:outline-none ${
            resultado.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : TONO.rojo
          }`}
        >
          {resultado.ok ? (
            <CheckCircle size={20} weight="duotone" className={ICONO} aria-hidden />
          ) : (
            <XCircle size={20} weight="duotone" className={ICONO} aria-hidden />
          )}
          <p className="min-w-0">{resultado.texto}</p>
        </div>
      )}
    </div>
  );
}
