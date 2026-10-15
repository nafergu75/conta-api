'use client';

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { Certificate, CheckCircle, Copy, Eye, EyeSlash, Trash, UploadSimple, WarningCircle } from '@phosphor-icons/react';
import { ApiError, campoDelError, errorMessage } from '@/lib/api';
import { codigoDelError } from '@/lib/erroresVerifactu';
import {
  CERT_MAX_BYTES,
  CODIGO_ACTUA_COMO,
  CONTRASENA_CERT_MAX,
  detalleDelError,
  fechaEspana,
  fechaHoraEspana,
  verifactuApi,
  type ActuaComo,
  type EstadoVerifactu,
  type MetadatosCertificado,
  type TipoCertificado,
} from '@/lib/verifactu';
import DialogoConfirmar from './DialogoConfirmar';
import { BOTON_PELIGRO, BOTON_PRINCIPAL, BOTON_SECUNDARIO, CAMPO, CAMPO_BASE, TARJETA, TITULO_SECCION } from './estilos';

/**
 * Certificado electrónico de la empresa para VERI*FACTU (Configuración >
 * VERI*FACTU). Sin certificado, el formulario para subirlo; con él, su ficha
 * (sin secretos: el servidor nunca devuelve el fichero ni la contraseña), el
 * aviso de caducidad y los botones «Sustituir» y «Borrar».
 *
 * La contraseña y el fichero solo viven en la memoria de este componente
 * mientras se sube: no se guardan en el navegador (ni localStorage ni nada
 * parecido), no se escriben en la consola y se borran al terminar bien, al
 * cancelar y al salir de la pantalla (también si se sale recargando la página,
 * por si el navegador la guarda para el botón «Atrás»). El campo de la
 * contraseña no es controlado: su valor solo está en el campo (React no lo
 * copia al atributo value del HTML) y se lee al enviar. Si el titular no es la empresa, el
 * servidor pregunta si actúa como apoderado o como colaborador social y se
 * reenvía el mismo fichero con la misma contraseña.
 */

const NOMBRE_TIPO: Record<TipoCertificado, string> = {
  REPRESENTANTE_PJ: 'Representante de la sociedad',
  PERSONA_FISICA: 'Persona física',
  SELLO: 'Sello de empresa',
  OTRO: 'Otro tipo',
};

const NOMBRE_ACTUA: Record<ActuaComo, string> = {
  OBLIGADO: 'La propia empresa',
  APODERADO: 'Apoderado de la empresa',
  COLABORADOR: 'Colaborador social de la empresa',
};

/** «AB12CD34…9F0E»: la huella abreviada (la completa se copia con el botón). */
const huellaCorta = (h: string) => (h.length > 20 ? `${h.slice(0, 8)}…${h.slice(-8)}` : h);

const enDias = (d: number) => (d <= 0 ? 'hoy' : d === 1 ? 'mañana' : `en ${d} días`);

interface PreguntaActuaComo {
  titular: string;
  nifTitular: string;
  nifEmpresa: string;
}

type Errores = { certificado?: string; contrasena?: string; actuaComo?: string; general?: ReactNode };

export default function CertificadoVerifactu({
  certificado,
  puedeEditar,
  estado,
  empresaPruebas,
  faltanDatos,
  onCambio,
}: {
  certificado: MetadatosCertificado | null;
  /** config:write (el administrador de la empresa). */
  puedeEditar: boolean;
  estado: EstadoVerifactu;
  empresaPruebas: boolean;
  /** Faltan la denominación o el NIF: el servidor no deja subir el certificado sin ellos. */
  faltanDatos: boolean;
  onCambio: () => void;
}) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  const [fichero, setFichero] = useState<File | null>(null);
  const [verContrasena, setVerContrasena] = useState(false);
  const [pregunta, setPregunta] = useState<PreguntaActuaComo | null>(null);
  const [actuaComo, setActuaComo] = useState<'APODERADO' | 'COLABORADOR' | ''>('');
  const [errores, setErrores] = useState<Errores>({});
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState<string | null>(null);
  const [borrando, setBorrando] = useState(false);
  const [confirmarBorrado, setConfirmarBorrado] = useState(false);
  const [errorBorrado, setErrorBorrado] = useState<string | null>(null);
  const [copiada, setCopiada] = useState(false);

  const ficheroRef = useRef<HTMLInputElement>(null);
  const contrasenaRef = useRef<HTMLInputElement>(null);
  const preguntaRef = useRef<HTMLFieldSetElement>(null);
  const generalRef = useRef<HTMLDivElement>(null);
  const abrirRef = useRef<HTMLButtonElement>(null);
  const hechoRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (hecho) hechoRef.current?.focus();
  }, [hecho]);

  const mostrarFormulario = puedeEditar && !faltanDatos && (!certificado || abierto);

  /** Olvida el fichero y la contraseña (al terminar, al cancelar y al salir). */
  const olvidarSecretos = () => {
    setFichero(null);
    setVerContrasena(false);
    setPregunta(null);
    setActuaComo('');
    if (ficheroRef.current) ficheroRef.current.value = '';
    if (contrasenaRef.current) contrasenaRef.current.value = '';
  };

  // Al salir de la pantalla también se olvidan: el estado de React desaparece con el componente y los campos se vacían.
  useEffect(
    () => () => {
      if (ficheroRef.current) ficheroRef.current.value = '';
      if (contrasenaRef.current) contrasenaRef.current.value = '';
    },
    [],
  );
  // Y si se sale con una recarga completa (el selector de empresa, otra web...), React no
  // desmonta nada y la página podría volver desde la caché de «Atrás» con los campos puestos.
  useEffect(() => {
    const alSalir = () => olvidarSecretos();
    window.addEventListener('pagehide', alSalir);
    return () => window.removeEventListener('pagehide', alSalir);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Tras enviar, el foco va al primer error (o a la pregunta del apoderado). Solo
  // tras enviar: mientras se escribe en un campo, el foco no salta a otro.
  const [pedirFoco, setPedirFoco] = useState(0);
  useEffect(() => {
    if (!pedirFoco) return;
    if (pregunta && !errores.general) preguntaRef.current?.querySelector<HTMLInputElement>('input:not([disabled])')?.focus();
    else if (errores.certificado) ficheroRef.current?.focus();
    else if (errores.contrasena) contrasenaRef.current?.focus();
    else if (errores.general) generalRef.current?.focus();
  }, [pedirFoco]); // eslint-disable-line react-hooks/exhaustive-deps

  const cancelar = () => {
    olvidarSecretos();
    setErrores({});
    setAbierto(false);
    // Vuelve al botón «Sustituir certificado», que es donde estaba.
    setTimeout(() => abrirRef.current?.focus(), 0);
  };

  const enviar = async (e?: FormEvent) => {
    e?.preventDefault();
    setHecho(null);
    const contrasena = contrasenaRef.current?.value ?? '';
    const fallos: Errores = {};
    if (!fichero) fallos.certificado = 'Elige el fichero del certificado (.pfx o .p12).';
    else if (fichero.size === 0) fallos.certificado = 'El fichero está vacío: no es un certificado.';
    else if (fichero.size > CERT_MAX_BYTES) fallos.certificado = 'El fichero pasa de 64 KB: no parece un certificado .pfx o .p12.';
    if (!contrasena) fallos.contrasena = 'Escribe la contraseña del certificado.';
    else if (contrasena.length > CONTRASENA_CERT_MAX) fallos.contrasena = `La contraseña puede tener como mucho ${CONTRASENA_CERT_MAX} caracteres.`;
    if (pregunta && !actuaComo) fallos.actuaComo = 'Elige si actúa como apoderado o como colaborador social.';
    if (fallos.certificado || fallos.contrasena || fallos.actuaComo) {
      setErrores(fallos);
      setPedirFoco((n) => n + 1);
      return;
    }
    setErrores({});
    setEnviando(true);
    try {
      const r = await verifactuApi.subirCertificado({ fichero: fichero!, contrasena, actuaComo: pregunta && actuaComo ? actuaComo : undefined });
      olvidarSecretos();
      setAbierto(false);
      setHecho(
        `${r.sustituido ? 'Certificado sustituido' : 'Certificado guardado'}. Ahora pulsa «Probar conexión» para comprobar que la AEAT lo acepta.`,
      );
      onCambio();
    } catch (err) {
      const codigo = codigoDelError(err);
      const campo = campoDelError(err);
      if (err instanceof ApiError && err.status === 400 && codigo === CODIGO_ACTUA_COMO) {
        setPregunta({
          titular: String(detalleDelError(err, 'titular') ?? ''),
          nifTitular: String(detalleDelError(err, 'nifTitular') ?? ''),
          nifEmpresa: String(detalleDelError(err, 'nifEmpresa') ?? ''),
        });
        setActuaComo('');
      } else if (campo === 'certificado' || campo === 'contrasena') {
        // El fichero o la contraseña no valen: se vuelven a poder cambiar.
        setPregunta(null);
        setActuaComo('');
        setErrores({ [campo]: errorMessage(err) });
      } else if (codigo === 'VERIFACTU_DATOS_OBLIGADO') {
        setErrores({
          general: (
            <>
              {errorMessage(err)}{' '}
              <Link href="/dashboard/empresa" className="font-medium underline">
                Ir a Datos de la empresa
              </Link>
            </>
          ),
        });
      } else {
        setErrores({ general: errorMessage(err) });
      }
      setPedirFoco((n) => n + 1);
    } finally {
      setEnviando(false);
    }
  };

  const borrar = async () => {
    setBorrando(true);
    setErrorBorrado(null);
    try {
      await verifactuApi.borrarCertificado();
      setConfirmarBorrado(false);
      setHecho('Certificado borrado de la app. El fichero de tu ordenador sigue donde estaba.');
      onCambio();
    } catch (err) {
      setErrorBorrado(errorMessage(err));
    } finally {
      setBorrando(false);
    }
  };

  const copiarHuella = async () => {
    if (!certificado) return;
    try {
      await navigator.clipboard.writeText(certificado.huellaSha256);
      setCopiada(true);
      setTimeout(() => setCopiada(false), 2500);
    } catch {
      // Sin portapapeles (navegador antiguo o sin permiso): la huella completa está en el título del texto.
    }
  };

  const enUso = estado === 'ACTIVO';
  const idAyudaFichero = `${id}-ayuda-fichero`;
  const idErrorFichero = `${id}-error-fichero`;
  const idAyudaContrasena = `${id}-ayuda-contrasena`;
  const idErrorContrasena = `${id}-error-contrasena`;

  return (
    <section aria-labelledby={`${id}-titulo`} className={TARJETA}>
      <h2 id={`${id}-titulo`} className={TITULO_SECCION}>
        <Certificate size={20} className="shrink-0 text-slate-500" aria-hidden /> Certificado electrónico
      </h2>

      {/* Tras subir, sustituir o borrar, el foco va a este mensaje: el formulario o el botón pulsado ya no están. */}
      {hecho && (
        <p
          ref={hechoRef}
          tabIndex={-1}
          className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <CheckCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span>{hecho}</span>
        </p>
      )}

      {certificado ? (
        <FichaCertificado certificado={certificado} copiada={copiada} onCopiar={copiarHuella} />
      ) : (
        <div className="mt-2 space-y-2 text-sm text-slate-700">
          <p>
            Hace falta el certificado electrónico de la sociedad (el de representante, por ejemplo de la FNMT) en un fichero .pfx o .p12, con su
            contraseña. La app lo guarda cifrado y solo lo usa para comunicarse con la AEAT.
          </p>
          {empresaPruebas && <p>Sube el mismo certificado que en la empresa real: cada empresa guarda el suyo.</p>}
        </div>
      )}

      {faltanDatos && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            Antes de subir el certificado, completa la denominación y el NIF en{' '}
            <Link href="/dashboard/empresa" className="font-medium underline">
              Datos de la empresa
            </Link>
            .
          </span>
        </p>
      )}

      {!puedeEditar && (
        <p className="mt-3 text-sm text-slate-600">Solo el administrador de la empresa puede subir, sustituir o borrar el certificado.</p>
      )}

      {mostrarFormulario && (
        <form onSubmit={enviar} noValidate className="mt-4 space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4" aria-label={certificado ? 'Sustituir el certificado' : 'Subir el certificado'}>
          {certificado && <p className="text-sm font-medium text-slate-900">Sustituir el certificado</p>}

          <div>
            <label htmlFor={`${id}-fichero`} className="block text-sm font-medium text-slate-900">
              Fichero del certificado (.pfx o .p12)
            </label>
            <input
              ref={ficheroRef}
              id={`${id}-fichero`}
              type="file"
              accept=".pfx,.p12,application/x-pkcs12"
              disabled={enviando || !!pregunta}
              onChange={(e) => {
                setFichero(e.target.files?.[0] ?? null);
                setErrores((x) => ({ ...x, certificado: undefined, general: undefined }));
              }}
              aria-invalid={errores.certificado ? true : undefined}
              aria-describedby={`${idAyudaFichero}${errores.certificado ? ` ${idErrorFichero}` : ''}`}
              className={`${CAMPO} cursor-pointer file:mr-3 file:min-h-[36px] file:cursor-pointer file:rounded-md file:border-0 file:bg-slate-200 file:px-3 file:text-sm file:font-medium file:text-slate-800`}
            />
            <p id={idAyudaFichero} className="mt-1 text-xs text-slate-500">
              Es el fichero que se obtiene al exportar el certificado con su clave privada.
            </p>
            {errores.certificado && (
              <p id={idErrorFichero} className="mt-1 text-sm text-red-700">
                {errores.certificado}
              </p>
            )}
          </div>

          <div>
            <label htmlFor={`${id}-contrasena`} className="block text-sm font-medium text-slate-900">
              Contraseña del certificado
            </label>
            <div className="mt-1 flex gap-2">
              <input
                ref={contrasenaRef}
                id={`${id}-contrasena`}
                name="contrasena-certificado"
                type={verContrasena ? 'text' : 'password'}
                // Ni «new-password» (Chrome ofrece inventar una y guardarla) ni «off» (Chrome lo ignora en las
                // contraseñas y ofrece la de entrar en la app): con «one-time-code» Chrome y Edge no la tratan
                // como contraseña de la web, ni para rellenarla ni para guardarla.
                autoComplete="one-time-code"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                maxLength={CONTRASENA_CERT_MAX}
                // Para que los gestores de contraseñas no la guarden ni la rellenen con la de entrar en la app.
                data-1p-ignore="true"
                data-lpignore="true"
                data-bwignore="true"
                data-form-type="other"
                disabled={enviando || !!pregunta}
                onChange={() => setErrores((x) => ({ ...x, contrasena: undefined, general: undefined }))}
                aria-invalid={errores.contrasena ? true : undefined}
                aria-describedby={`${idAyudaContrasena}${errores.contrasena ? ` ${idErrorContrasena}` : ''}`}
                className={`${CAMPO_BASE} min-w-0 flex-1`}
              />
              <button
                type="button"
                onClick={() => setVerContrasena((v) => !v)}
                aria-pressed={verContrasena}
                aria-controls={`${id}-contrasena`}
                disabled={enviando || !!pregunta}
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {verContrasena ? <EyeSlash size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                <span className="sr-only sm:not-sr-only">Mostrar</span>
                <span className="sr-only"> la contraseña</span>
              </button>
            </div>
            <p id={idAyudaContrasena} className="mt-1 text-xs text-slate-500">
              La que pusiste al exportarlo. Se guarda cifrada en el servidor junto al certificado; la app no la guarda en el navegador.
            </p>
            {errores.contrasena && (
              <p id={idErrorContrasena} className="mt-1 text-sm text-red-700">
                {errores.contrasena}
              </p>
            )}
          </div>

          {pregunta && (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p id={`${id}-pregunta-texto`} className="text-sm text-amber-900">
                El certificado es de <span className="font-semibold">{pregunta.titular || 'otra persona'}</span>
                {pregunta.nifTitular && <span className="break-all"> (NIF {pregunta.nifTitular})</span>}, no de la empresa
                {pregunta.nifEmpresa && <span className="break-all"> (NIF {pregunta.nifEmpresa})</span>}.
              </p>
              <fieldset
                ref={preguntaRef}
                className="space-y-2"
                aria-describedby={`${id}-pregunta-texto ${id}-pregunta-aviso${errores.actuaComo ? ` ${id}-pregunta-error` : ''}`}
              >
                <legend className="mb-2 text-sm font-medium text-amber-900">¿Actúa como apoderado o como colaborador social de la empresa?</legend>
                {(
                  [
                    ['APODERADO', 'Apoderado', 'La empresa le ha dado poder en la AEAT para presentar sus facturas.'],
                    ['COLABORADOR', 'Colaborador social', 'Por ejemplo, una gestoría con convenio de colaboración social con la AEAT.'],
                  ] as const
                ).map(([valor, titulo, ayuda]) => (
                  <label key={valor} className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-amber-200 bg-white p-3 text-sm">
                    <input
                      type="radio"
                      name={`${id}-actua`}
                      value={valor}
                      checked={actuaComo === valor}
                      onChange={() => {
                        setActuaComo(valor);
                        setErrores((x) => ({ ...x, actuaComo: undefined }));
                      }}
                      disabled={enviando}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                    />
                    <span>
                      <span className="block font-medium text-slate-900">{titulo}</span>
                      <span className="block text-slate-600">{ayuda}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              {errores.actuaComo && (
                <p id={`${id}-pregunta-error`} className="text-sm text-red-700">
                  {errores.actuaComo}
                </p>
              )}
              <p id={`${id}-pregunta-aviso`} className="text-sm text-amber-900">
                El apoderamiento tiene que existir en la AEAT. Si no existe, la AEAT lo rechazará al probar la conexión.
              </p>
            </div>
          )}

          {errores.general && (
            <div ref={generalRef} tabIndex={-1} role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 focus:outline-none">
              <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
              <span>{errores.general}</span>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="submit" disabled={enviando} aria-busy={enviando || undefined} className={BOTON_PRINCIPAL}>
              <UploadSimple size={18} aria-hidden />
              {enviando ? 'Comprobando el certificado…' : pregunta ? 'Continuar' : certificado ? 'Sustituir certificado' : 'Subir certificado'}
            </button>
            {(certificado || pregunta) && (
              <button type="button" onClick={cancelar} disabled={enviando} className={BOTON_SECUNDARIO}>
                Cancelar
              </button>
            )}
          </div>

          <details className="text-sm text-slate-700">
            <summary className="cursor-pointer py-2 font-medium text-slate-800">¿Cómo saco el fichero del ordenador?</summary>
            <ol className="mt-1 list-decimal space-y-1 pl-5">
              <li>En Windows, busca «Administrar certificados de usuario» y abre Personal &gt; Certificados.</li>
              <li>Haz clic derecho sobre el certificado de la sociedad y elige Todas las tareas &gt; Exportar.</li>
              <li>Marca «Exportar la clave privada», ponle una contraseña y, si te deja elegir el cifrado, elige AES256-SHA256.</li>
            </ol>
            <p className="mt-1">Si lo tienes en el navegador, usa su opción de exportar o de hacer una copia del certificado.</p>
          </details>
        </form>
      )}

      {certificado && puedeEditar && !abierto && (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <button
            ref={abrirRef}
            type="button"
            onClick={() => {
              setHecho(null);
              setAbierto(true);
            }}
            disabled={faltanDatos}
            className={BOTON_SECUNDARIO}
          >
            <UploadSimple size={18} aria-hidden /> Sustituir certificado
          </button>
          <button
            type="button"
            onClick={() => {
              setErrorBorrado(null);
              setConfirmarBorrado(true);
            }}
            disabled={enUso}
            aria-describedby={enUso ? `${id}-motivo-borrar` : undefined}
            className={BOTON_PELIGRO}
          >
            <Trash size={18} aria-hidden /> Borrar
          </button>
        </div>
      )}
      {certificado && puedeEditar && !abierto && enUso && (
        <p id={`${id}-motivo-borrar`} className="mt-2 text-sm text-slate-600">
          No se puede borrar mientras VERI*FACTU esté activo: lo necesita para enviar las facturas. Si caduca, sustitúyelo por el nuevo.
        </p>
      )}

      {confirmarBorrado && certificado && (
        <DialogoConfirmar
          titulo="¿Borrar el certificado?"
          textoConfirmar={borrando ? 'Borrando…' : 'Borrar certificado'}
          peligro
          ocupado={borrando}
          error={errorBorrado}
          onConfirmar={borrar}
          onCancelar={() => setConfirmarBorrado(false)}
        >
          <p>
            Se borra de la app el certificado de <span className="font-medium">{certificado.titular}</span> y su contraseña. El fichero de tu ordenador
            no se toca.
          </p>
          <p>Para volver a probar la conexión con la AEAT tendrás que subirlo otra vez.</p>
        </DialogoConfirmar>
      )}
    </section>
  );
}

/** Ficha del certificado guardado: lista de datos (sin tablas) que cabe en el móvil. */
function FichaCertificado({ certificado: c, copiada, onCopiar }: { certificado: MetadatosCertificado; copiada: boolean; onCopiar: () => void }) {
  return (
    <div className="mt-3 space-y-3">
      <AvisoCaducidad certificado={c} />
      {!c.nifCoincide && c.actuaComo !== 'OBLIGADO' && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            El certificado no es de la empresa: es de {c.titular}, que actúa como {c.actuaComo === 'APODERADO' ? 'apoderado' : 'colaborador social'}. El
            apoderamiento tiene que estar dado de alta en la AEAT; si no, la AEAT lo rechazará al probar la conexión.
          </span>
        </p>
      )}
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <Dato titulo="Titular">{c.titular}</Dato>
        <Dato titulo="NIF del titular">
          <span className="break-all font-mono">{c.nifTitular}</span>
        </Dato>
        {c.nifRepresentante && (
          <Dato titulo="NIF de la persona representante">
            <span className="break-all font-mono">{c.nifRepresentante}</span>
          </Dato>
        )}
        <Dato titulo="Tipo de certificado">{NOMBRE_TIPO[c.tipo] ?? c.tipo}</Dato>
        <Dato titulo="Actúa como">{NOMBRE_ACTUA[c.actuaComo] ?? c.actuaComo}</Dato>
        <Dato titulo="Emisor (según el fichero)">{c.emisor}</Dato>
        <Dato titulo="Válido desde">{fechaEspana(c.validoDesde)}</Dato>
        <Dato titulo="Válido hasta">
          {fechaEspana(c.caducaEn)}
          {c.aviso !== 'CADUCADO' && (
            <span className="text-slate-600"> ({c.diasParaCaducar <= 0 ? 'caduca hoy' : c.diasParaCaducar === 1 ? 'falta 1 día' : `faltan ${c.diasParaCaducar} días`})</span>
          )}
        </Dato>
        <Dato titulo="Número de serie">
          <span className="break-all font-mono text-xs">{c.numeroSerie}</span>
        </Dato>
        <Dato titulo="Huella (SHA-256)">
          <span className="flex flex-wrap items-center gap-2">
            <span className="break-all font-mono text-xs" title={c.huellaSha256}>
              {huellaCorta(c.huellaSha256)}
            </span>
            <button
              type="button"
              onClick={onCopiar}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Copy size={14} aria-hidden /> {copiada ? 'Copiada' : 'Copiar'}
              <span className="sr-only"> la huella completa</span>
            </button>
            <span aria-live="polite" className="sr-only">
              {copiada ? 'Huella copiada' : ''}
            </span>
          </span>
        </Dato>
        <Dato titulo="Subido">
          {fechaHoraEspana(c.subidoEn)}
          {c.subidoPor && <span className="break-words"> por {c.subidoPor}</span>}
        </Dato>
      </dl>
    </div>
  );
}

function Dato({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{titulo}</dt>
      <dd className="text-slate-900">{children}</dd>
    </div>
  );
}

/** Ámbar a 30 días, rojo a 7 y rojo si ya ha caducado (con texto e icono, no solo color). */
function AvisoCaducidad({ certificado: c }: { certificado: MetadatosCertificado }) {
  if (!c.aviso) return null;
  const fecha = fechaEspana(c.caducaEn);
  const rojo = c.aviso !== 'CADUCA_30';
  const texto =
    c.aviso === 'CADUCADO'
      ? `El certificado caducó el ${fecha} y ya no sirve. Sube uno vigente.`
      : `El certificado caduca ${enDias(c.diasParaCaducar)} (el ${fecha}). Pide la renovación y, cuando la tengas, súbelo aquí con «Sustituir certificado».`;
  return (
    <p
      role={rojo ? 'alert' : undefined}
      className={`flex items-start gap-2 rounded-lg border p-3 text-sm ${
        rojo ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-900'
      }`}
    >
      <WarningCircle size={18} weight={rojo ? 'fill' : 'regular'} className="mt-0.5 shrink-0" aria-hidden />
      <span>
        <span className="font-semibold">{c.aviso === 'CADUCADO' ? 'Caducado. ' : rojo ? 'Caduca muy pronto. ' : 'Caduca pronto. '}</span>
        {texto}
      </span>
    </p>
  );
}
