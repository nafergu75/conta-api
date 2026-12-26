'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { DownloadSimple, FileText, UploadSimple } from '@phosphor-icons/react';
import MargenPagina from '@/components/MargenPagina';
import { apiDownload, apiFetch, companyPath, errorMessage } from '@/lib/api';
import { tieneAlgunPermiso } from '@/lib/auth';
import { useUsuarioSesion } from '@/lib/configuracion';
import { useAniosEmpresa } from '@/lib/useAniosEmpresa';

/**
 * Archivo de cierres: los documentos de cada ejercicio (balance, cuenta de
 * resultados, memoria...). El primero que se sube de un año crea su archivo. No
 * enseña estado: el del ejercicio lo lleva Cierre y traspaso de saldos.
 */

interface Documento {
  id: string;
  nombre: string;
  tipoContenido: string;
  fileSize: number;
  uploadedAt: string;
}

interface Cierre {
  id: string;
  ejercicio: number;
  archivos: Documento[];
}

const TIPOS: Record<string, string> = {
  BALANCE_GENERAL: 'Balance',
  CUENTA_RESULTADOS: 'Cuenta de resultados',
  MEMORIA: 'Memoria',
  LIBROS_DIARIOS: 'Libro diario',
  LIBRO_MAYOR: 'Libro mayor',
  OTRO: 'Otro documento',
};

/** Extensiones que admite el servidor, con el tipo con el que se manda el fichero. */
const FORMATOS: Record<string, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/plain',
  txt: 'text/plain',
};
const MAX_BYTES = 4 * 1024 * 1024;

const tamano = (b: number) =>
  b >= 1024 * 1024 ? `${(b / 1024 / 1024).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;
const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' });

const campo = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';
const etiqueta = 'block text-sm font-medium text-slate-700';

export default function ArchivoCierresPage() {
  const { user } = useUsuarioSesion();
  const puedeSubir = tieneAlgunPermiso(user, ['contabilidad:write']);
  const { actual, anios } = useAniosEmpresa();

  const [cierres, setCierres] = useState<Cierre[] | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [elegido, setElegido] = useState<number | null>(null);
  const [tipo, setTipo] = useState('BALANCE_GENERAL');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Por defecto, el año pasado: es el que se cierra. Se ofrecen también años de antes de la app.
  const ejercicio = elegido ?? actual - 1;
  const opciones = anios([1, 2, 3, 4, 5].map((n) => actual - n), 0);

  const cargar = useCallback(async () => {
    try {
      const r = await apiFetch<{ cierres?: Cierre[] }>(companyPath('/accounting/closures'));
      setCierres(r?.cierres ?? []);
    } catch (e) {
      setMensaje({ tipo: 'error', texto: errorMessage(e) });
      setCierres((antes) => antes ?? []);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const subir = async (e: FormEvent) => {
    e.preventDefault();
    const formato = FORMATOS[archivo?.name.split('.').pop()?.toLowerCase() ?? ''];
    if (!archivo) return setMensaje({ tipo: 'error', texto: 'Elige el documento que quieres subir.' });
    if (!formato) return setMensaje({ tipo: 'error', texto: 'El documento tiene que ser un PDF, un Excel (.xlsx), un CSV o un TXT.' });
    if (archivo.size > MAX_BYTES) return setMensaje({ tipo: 'error', texto: 'El documento ocupa más de 4 MB. Comprímelo o súbelo en partes.' });

    setSubiendo(true);
    setMensaje(null);
    try {
      const params = new URLSearchParams({ tipoContenido: tipo, nombre: archivo.name });
      await apiFetch(companyPath(`/accounting/closures/${ejercicio}/upload?${params}`), {
        method: 'POST',
        headers: { 'Content-Type': formato },
        body: archivo,
      });
      setMensaje({ tipo: 'ok', texto: `${archivo.name} guardado en el archivo de ${ejercicio}.` });
      setArchivo(null);
      if (input.current) input.current.value = '';
      await cargar();
    } catch (err) {
      setMensaje({ tipo: 'error', texto: errorMessage(err) });
    } finally {
      setSubiendo(false);
    }
  };

  const descargar = async (anio: number, d: Documento) => {
    try {
      await apiDownload(companyPath(`/accounting/closures/${anio}/files/${d.id}/descargar`), d.nombre);
    } catch (err) {
      setMensaje({ tipo: 'error', texto: errorMessage(err) });
    }
  };

  const conDocumentos = (cierres ?? []).filter((c) => c.archivos.length > 0);

  return (
    <MargenPagina>
      <h1 className="text-3xl font-bold text-slate-900">Archivo de cierres</h1>
      <p className="mt-2 text-slate-600">
        Guarda aquí el balance, la cuenta de resultados y la memoria de cada año. El ejercicio se cierra en{' '}
        <Link href="/dashboard/contabilidad/cierre-ejercicio" className="font-medium text-blue-700 underline">
          Cierre y traspaso de saldos
        </Link>
        .
      </p>

      {mensaje && (
        <div
          role={mensaje.tipo === 'error' ? 'alert' : 'status'}
          className={`mt-4 rounded-lg border p-3 text-sm ${mensaje.tipo === 'error' ? 'border-red-200 bg-red-50 text-red-700' : 'border-green-200 bg-green-50 text-green-800'}`}
        >
          {mensaje.texto}
        </div>
      )}

      {puedeSubir && (
        <form onSubmit={subir} className="mt-6 rounded-lg border border-slate-200 bg-white p-4" aria-labelledby="subir-titulo">
          <h2 id="subir-titulo" className="font-semibold text-slate-900">
            Subir un documento
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-[8rem_14rem_1fr_auto] md:items-start">
            <div>
              <label htmlFor="cierre-doc-ejercicio" className={etiqueta}>
                Ejercicio
              </label>
              <select id="cierre-doc-ejercicio" value={ejercicio} onChange={(e) => setElegido(Number(e.target.value))} className={campo}>
                {opciones.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="cierre-doc-tipo" className={etiqueta}>
                Documento
              </label>
              <select id="cierre-doc-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} className={campo}>
                {Object.entries(TIPOS).map(([valor, texto]) => (
                  <option key={valor} value={valor}>
                    {texto}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="cierre-doc-archivo" className={etiqueta}>
                Archivo
              </label>
              <input
                id="cierre-doc-archivo"
                ref={input}
                type="file"
                accept=".pdf,.xlsx,.csv,.txt"
                aria-describedby="cierre-doc-ayuda"
                onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
                className={campo}
              />
              <p id="cierre-doc-ayuda" className="mt-1 text-xs text-slate-500">
                PDF, Excel (.xlsx), CSV o TXT, hasta 4 MB.
              </p>
            </div>
            <button
              type="submit"
              disabled={subiendo}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 md:mt-6"
            >
              <UploadSimple size={18} /> {subiendo ? 'Subiendo…' : 'Subir'}
            </button>
          </div>
        </form>
      )}

      {cierres === null ? (
        <p className="mt-6 text-sm text-slate-500">Cargando documentos…</p>
      ) : conDocumentos.length === 0 ? (
        <p className="mt-6 rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Todavía no hay documentos guardados.</p>
      ) : (
        conDocumentos.map((c) => (
          <section key={c.id} className="mt-6 rounded-lg border border-slate-200 bg-white p-4" aria-labelledby={`cierre-${c.ejercicio}`}>
            <h2 id={`cierre-${c.ejercicio}`} className="font-semibold text-slate-900">
              Ejercicio {c.ejercicio}
            </h2>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">
              {c.archivos.map((d) => (
                <li key={d.id} className="flex items-center gap-3 py-2">
                  <FileText size={20} className="shrink-0 text-slate-500" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-900">{TIPOS[d.tipoContenido] ?? 'Otro documento'}</p>
                    <p className="truncate text-slate-500" title={d.nombre}>
                      {d.nombre} · {tamano(d.fileSize)} · subido el {fecha(d.uploadedAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => descargar(c.ejercicio, d)}
                    aria-label={`Descargar ${d.nombre}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 font-medium text-blue-700 hover:bg-slate-100"
                  >
                    <DownloadSimple size={18} /> Descargar
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </MargenPagina>
  );
}
