'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight, Buildings, Desktop, SealCheck, WarningCircle } from '@phosphor-icons/react';
import { errorMessage } from '@/lib/api';
import { nombrePais } from '@/lib/fiscal';
import { puedeEditar, puedeVer } from '@/lib/configuracion';
import { verifactuApi, type ConfiguracionVerifactu } from '@/lib/verifactu';
import AvisoEmpresaPruebas from '@/components/verifactu/AvisoEmpresaPruebas';
import CertificadoVerifactu from '@/components/verifactu/CertificadoVerifactu';
import ChecklistVerifactu from '@/components/verifactu/ChecklistVerifactu';
import ExclusionVerifactu from '@/components/verifactu/ExclusionVerifactu';
import ProbarConexionVerifactu from '@/components/verifactu/ProbarConexionVerifactu';
import { BOTON_SECUNDARIO, TARJETA, TITULO_SECCION } from '@/components/verifactu/estilos';
import { CabeceraBloque, SinAcceso } from '../componentes';
import { useConfiguracion } from '../contexto';

/**
 * Configuración > VERI*FACTU (solo el administrador de la empresa): la empresa
 * que factura, el certificado electrónico, la prueba de conexión con el
 * entorno de pruebas de la AEAT, el estado con la lista de lo que falta para
 * activarlo, la exclusión (SII o régimen foral) y los datos del programa.
 *
 * Esta pantalla no activa nada: la activación llega en una versión posterior.
 * Ver: admin:empresa; subir, borrar y probar el certificado: config:write.
 */

const NOMBRE_FALTA: Record<string, string> = { denominacion: 'la denominación', nif: 'el NIF', domicilio: 'el domicilio fiscal' };

/** «a», «a y b», «a, b y c». */
const enLista = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);

export default function VerifactuPage() {
  const { user, listo, espanola } = useConfiguracion();
  const ver = puedeVer(user, 'verifactu');
  const editar = puedeEditar(user, 'verifactu');

  const [config, setConfig] = useState<ConfiguracionVerifactu | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const cargar = useCallback(() => {
    setErrorCarga(null);
    verifactuApi
      .configuracion()
      .then(setConfig)
      .catch((e) => setErrorCarga(errorMessage(e)));
  }, []);

  useEffect(() => {
    if (listo && ver && espanola !== false) cargar();
  }, [listo, ver, espanola, cargar]);

  if (!listo) return null;

  const cabecera = (
    <CabeceraBloque
      icono={SealCheck}
      titulo="VERI*FACTU"
      descripcion="Con VERI*FACTU, cada factura que emitas se envía a la AEAT en el momento. Aquí se prepara la empresa: su certificado electrónico y la prueba de que la AEAT lo acepta."
    />
  );

  if (espanola === false || config?.aplica === false) {
    return (
      <>
        {cabecera}
        <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
          Esta empresa no está establecida en España, así que VERI*FACTU no se le aplica y no necesita certificado.
        </p>
      </>
    );
  }

  if (!ver) {
    return (
      <>
        {cabecera}
        <SinAcceso texto="Esta pantalla es del administrador de la empresa." />
      </>
    );
  }

  if (!config) {
    return (
      <>
        {cabecera}
        {errorCarga ? (
          <div role="alert" className="space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <p>No se ha podido cargar VERI*FACTU: {errorCarga}</p>
            <button type="button" onClick={cargar} className={BOTON_SECUNDARIO}>
              Volver a intentarlo
            </button>
          </div>
        ) : (
          <p className="text-sm text-slate-500" aria-busy="true">
            Cargando…
          </p>
        )}
      </>
    );
  }

  const pruebas = config.empresaPruebas;
  const faltanDatos = config.empresa.faltan.includes('denominacion') || config.empresa.faltan.includes('nif');

  return (
    <>
      {cabecera}
      {pruebas && <AvisoEmpresaPruebas donde="configuracion" de={pruebas.de.nombre || null} />}
      {errorCarga && (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          No se han podido actualizar los datos: {errorCarga}
        </p>
      )}

      <EmpresaObligada config={config} />
      <CertificadoVerifactu
        certificado={config.certificado}
        puedeEditar={editar}
        estado={config.estado}
        empresaPruebas={!!pruebas}
        faltanDatos={faltanDatos}
        onCambio={cargar}
      />
      <ProbarConexionVerifactu
        certificado={config.certificado}
        puedeEditar={editar}
        bloqueo={faltanDatos ? 'Antes, completa la denominación y el NIF en Datos de la empresa.' : null}
        onCambio={cargar}
      />
      <ChecklistVerifactu
        checklist={config.checklist}
        estado={config.estado}
        entorno={config.entorno}
        activaDesde={config.activaDesde}
        empresaPruebas={!!pruebas}
      />
      {/* Una empresa de pruebas no se excluye: solo existe para probar con la AEAT. */}
      {!pruebas && (
        <ExclusionVerifactu puedeEditar={ver} estado={config.estado} posibleForal={config.exclusion.posibleForal} onCambio={cargar} />
      )}
      <SistemaInformatico sistema={config.sistema} />
    </>
  );
}

/** Empresa que factura (el obligado): sus datos en solo lectura, con el enlace para corregirlos. */
function EmpresaObligada({ config }: { config: ConfiguracionVerifactu }) {
  const { empresa } = config;
  const d = empresa.domicilio;
  const lineas = [d.direccion, [d.cp, d.municipio].filter(Boolean).join(' '), [d.provincia, d.pais ? nombrePais(d.pais) : null].filter(Boolean).join(', ')].filter(
    (x): x is string => !!x && !!x.trim(),
  );
  return (
    <section aria-labelledby="vf-empresa" className={TARJETA}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="vf-empresa" className={TITULO_SECCION}>
          <Buildings size={20} className="shrink-0 text-slate-500" aria-hidden /> Empresa que factura
        </h2>
        <Link
          href="/dashboard/empresa"
          className="inline-flex min-h-[44px] items-center gap-1 text-sm font-medium text-emerald-700 hover:underline"
        >
          Corregir en Datos de la empresa <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <Dato titulo="Denominación">{empresa.denominacion || <SinRellenar />}</Dato>
        <Dato titulo="NIF">{empresa.nif ? <span className="break-all font-mono">{empresa.nif}</span> : <SinRellenar />}</Dato>
        <Dato titulo="Domicilio fiscal" ancho>
          {lineas.length ? (
            lineas.map((l) => (
              <span key={l} className="block break-words">
                {l}
              </span>
            ))
          ) : (
            <SinRellenar />
          )}
        </Dato>
      </dl>
      {empresa.faltan.length > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <WarningCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            {empresa.faltan.length === 1 ? 'Falta' : 'Faltan'} {enLista(empresa.faltan.map((f) => NOMBRE_FALTA[f] ?? f))}. Son los datos con los que la empresa factura en VERI*FACTU: complétalos en{' '}
            <Link href="/dashboard/empresa" className="font-medium underline">
              Datos de la empresa
            </Link>
            .
          </span>
        </p>
      )}
      {empresa.obligadoCongelado && (
        <p className="mt-3 text-sm text-slate-700">
          El NIF ({empresa.obligadoCongelado.nif}) y el nombre («{empresa.obligadoCongelado.nombre}») con los que factura en VERI*FACTU quedaron fijados
          con la primera factura registrada y ya no se pueden cambiar.
        </p>
      )}
    </section>
  );
}

/** Datos del programa que van en cada registro que se envía a la AEAT (solo lectura). */
function SistemaInformatico({ sistema }: { sistema: ConfiguracionVerifactu['sistema'] }) {
  return (
    <section aria-labelledby="vf-sistema" className={TARJETA}>
      <h2 id="vf-sistema" className={TITULO_SECCION}>
        <Desktop size={20} className="shrink-0 text-slate-500" aria-hidden /> Programa de facturación
      </h2>
      <p className="mt-2 text-sm text-slate-700">Estos datos del programa van en cada registro de factura que se envía a la AEAT.</p>
      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <Dato titulo="Programa">
          {sistema.nombre} <span className="text-slate-600">(código {sistema.id})</span>
        </Dato>
        <Dato titulo="Versión">{sistema.version}</Dato>
        <Dato titulo="Empresa que lo desarrolla">
          {sistema.productor.nombre} <span className="text-slate-600">(NIF {sistema.productor.nif})</span>
        </Dato>
        {sistema.numeroInstalacion && (
          <Dato titulo="Número de instalación">
            <span className="break-all font-mono text-xs">{sistema.numeroInstalacion}</span>
          </Dato>
        )}
      </dl>
    </section>
  );
}

function Dato({ titulo, children, ancho = false }: { titulo: string; children: ReactNode; ancho?: boolean }) {
  return (
    <div className={`min-w-0 ${ancho ? 'sm:col-span-2' : ''}`}>
      <dt className="text-xs text-slate-500">{titulo}</dt>
      <dd className="text-slate-900">{children}</dd>
    </div>
  );
}

const SinRellenar = () => <span className="text-amber-700">Sin rellenar</span>;
