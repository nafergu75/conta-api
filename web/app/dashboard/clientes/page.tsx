'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Plus, MagnifyingGlass, X, Trash } from '@phosphor-icons/react';
import { getToken, getUser, tieneAlgunPermiso } from '@/lib/auth';
import { apiFetch, campoDelError, companyPath, errorMessage } from '@/lib/api';
import { todosLosClientes } from '@/lib/clientes';
import { borradoConAlternativa } from '@/lib/empresaDesactivada';
import { mensajeSinAcceso, PantallaSinAcceso } from '@/components/dashboard/SinAcceso';
import { nombreNumeroFiscal, nombrePais, PAISES, PAISES_UE, pareceNifIvaUe } from '@/lib/fiscal';
import { useAvisoPlanAnterior } from '@/components/contabilidad/AvisoPlanAnterior';
import { CampoWeb, EnlaceWeb } from '@/components/terceros/Web';

interface Cliente {
  id: string;
  nombreFiscal: string;
  nifCif: string;
  email?: string;
  telefono?: string;
  /** Con https:// delante (el servidor se lo pone). */
  web?: string;
  direccion?: string;
  provincia?: string;
  pais?: string;
  monedaPreferida?: string | null;
  /** Subcuenta contable propia (430 + numero). */
  subcuenta430?: string | null;
  activo?: boolean;
}

export default function ClientesPage() {
  const router = useRouter();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; desactivar?: Cliente } | null>(null);
  // Dar de alta y borrar piden ventas:write en el servidor: a quien solo consulta no se le ofrecen.
  const [puedeCrear, setPuedeCrear] = useState(false);
  useEffect(() => {
    setPuedeCrear(tieneAlgunPermiso(getUser(), ['ventas:write']));
  }, []);
  // Texto del 403 si su acceso no incluye clientes (null = si lo incluye).
  const [sinAcceso, setSinAcceso] = useState<string | null>(null);
  // Desde el plan contable (+ bajo la 430, 400 o 410): ?nuevo=1 abre el alta.
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get('nuevo') === '1') setShowForm(true);
    } catch {
      // Sin acceso a la URL: se abre con el boton.
    }
  }, []);

  const loadClientes = useCallback(async () => {
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }
    setLoading(true);
    try {
      // apiFetch: un 401 lleva al login y la contraseña provisional, a cambiarla.
      setClientes(await todosLosClientes<Cliente>((consulta) => apiFetch(companyPath(`/clientes${consulta}`))));
      setError(null);
      setSinAcceso(null);
    } catch (e) {
      const sinPermiso = mensajeSinAcceso(e);
      if (sinPermiso) setSinAcceso(sinPermiso);
      else setError(e instanceof Error ? e.message : 'Error desconocido');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadClientes();
  }, [loadClientes]);

  const borrar = async (c: Cliente) => {
    if (!confirm(`¿Borrar el cliente ${c.nombreFiscal}? No se puede deshacer.`)) return;
    setAviso(null);
    try {
      await apiFetch(companyPath(`/clientes/${encodeURIComponent(c.id)}`), { method: 'DELETE' });
      setAviso({ texto: `Cliente ${c.nombreFiscal} borrado.` });
      loadClientes();
    } catch (e) {
      // 409: tiene facturas o movimientos. Se ofrece desactivarlo para que no salga al facturar.
      // El 409 de una empresa desactivada no: desactivarlo tambien daria 409 (D31).
      setAviso({ texto: errorMessage(e), desactivar: borradoConAlternativa(e) && c.activo !== false ? c : undefined });
    }
  };

  const desactivar = async (c: Cliente) => {
    try {
      await apiFetch(companyPath(`/clientes/${encodeURIComponent(c.id)}`), { method: 'PUT', body: JSON.stringify({ activo: false }) });
      setAviso({ texto: `${c.nombreFiscal} queda inactivo: ya no sale al facturar. Se vuelve a activar en su ficha.` });
      loadClientes();
    } catch (e) {
      setAviso({ texto: errorMessage(e) });
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clientes.filter((c) =>
      c.nombreFiscal.toLowerCase().includes(q) ||
      c.nifCif.toLowerCase().includes(q) ||
      (c.subcuenta430 ?? '').includes(q)
    );
  }, [clientes, search]);

  if (sinAcceso) return <PantallaSinAcceso titulo="Clientes" mensaje={sinAcceso} />;

  return (
    <div>
      <header className="sticky top-0 z-40 h-16 bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 md:px-8 h-full flex items-center justify-between">
          <h1 className="font-semibold text-slate-900">Clientes</h1>
          {puedeCrear && (
            <button
              onClick={() => setShowForm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-accent-600 text-white text-sm font-semibold rounded-lg hover:bg-accent-700 active:scale-[0.98] transition-all"
            >
              <Plus size={16} weight="bold" /> Nuevo cliente
            </button>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 md:px-8 py-8 flex flex-col gap-6">
        {/* Buscador */}
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <label htmlFor="clientes-buscar" className="block text-sm font-medium text-slate-700 mb-2">
            Buscar cliente
          </label>
          <div className="relative">
            <MagnifyingGlass
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              id="clientes-buscar"
              type="text"
              placeholder="Nombre, NIF o subcuenta"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-9 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                title="Limpiar búsqueda"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </section>

        {aviso && (
          <div role="status" className={`flex flex-wrap items-center gap-3 rounded-xl border p-4 text-sm ${aviso.desactivar ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white text-slate-700'}`}>
            <span className="min-w-0 flex-1">{aviso.texto}</span>
            {aviso.desactivar && (
              <button type="button" onClick={() => desactivar(aviso.desactivar!)} className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700">
                Desactivar
              </button>
            )}
            <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso" className="text-slate-500">
              <X size={16} />
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-700 p-4 text-sm">
            {error}
          </div>
        )}

        {/* Grid de clientes */}
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-48 rounded-xl bg-white border border-slate-200 animate-pulse"
              />
            ))
          ) : filtered.length === 0 ? (
            <div className="col-span-full rounded-xl bg-slate-50 border border-slate-200 p-12 text-center">
              <p className="text-slate-600 font-medium mb-2">
                {search ? 'Sin resultados' : 'Sin clientes'}
              </p>
              <p className="text-sm text-slate-500 mb-4">
                {search
                  ? 'Prueba con otro término de búsqueda'
                  : 'Crea el primer cliente para comenzar'}
              </p>
              {puedeCrear && (
                <button
                  onClick={() => setShowForm(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-accent-600 hover:text-accent-700"
                >
                  <Plus size={16} /> Nuevo cliente
                </button>
              )}
            </div>
          ) : (
            filtered.map((cliente) => (
              <div
                key={cliente.id}
                className="rounded-xl bg-white border border-slate-200 p-5 hover:border-emerald-300 transition-colors"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-900 truncate">
                      <Link href={`/dashboard/clientes/${cliente.id}`} className="hover:underline">
                        {cliente.nombreFiscal}
                      </Link>
                    </h3>
                    <p className="text-sm font-mono text-slate-500">
                      {cliente.nifCif}
                      {cliente.pais && cliente.pais !== 'ES' && (
                        <span className="ml-2 font-sans">{nombrePais(cliente.pais)}</span>
                      )}
                      {cliente.monedaPreferida && <span className="ml-2 font-sans">· {cliente.monedaPreferida}</span>}
                    </p>
                    {cliente.subcuenta430 && (
                      <p className="text-xs text-slate-500">
                        Subcuenta <span className="font-mono">{cliente.subcuenta430}</span>
                      </p>
                    )}
                    {cliente.activo === false && <span className="mt-1 inline-block rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Inactivo</span>}
                  </div>
                  {puedeCrear && (
                    <button
                      type="button"
                      onClick={() => borrar(cliente)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors shrink-0"
                      aria-label={`Borrar el cliente ${cliente.nombreFiscal}`}
                      title="Borrar"
                    >
                      <Trash size={16} />
                    </button>
                  )}
                </div>

                <div className="space-y-2 text-sm">
                  {cliente.email && (
                    <p className="text-slate-600 truncate">
                      📧 {cliente.email}
                    </p>
                  )}
                  {cliente.telefono && (
                    <p className="text-slate-600">📞 {cliente.telefono}</p>
                  )}
                  {cliente.web && (
                    <p className="min-w-0">
                      <EnlaceWeb web={cliente.web} />
                    </p>
                  )}
                  {cliente.provincia && (
                    <p className="text-slate-500">📍 {cliente.provincia}</p>
                  )}
                </div>
              </div>
            ))
          )}
        </section>

        <p className="text-sm text-slate-500 text-center">
          {loading ? 'Cargando...' : search ? `${filtered.length}/${clientes.length} cliente${filtered.length !== 1 ? 's' : ''}` : `${clientes.length} cliente${clientes.length !== 1 ? 's' : ''}`}
        </p>
      </main>

      {showForm && (
        <NuevoClienteModal
          onClose={() => setShowForm(false)}
          onCreated={() => {
            setShowForm(false);
            loadClientes();
          }}
        />
      )}
    </div>
  );
}

function NuevoClienteModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: () => void;
}) {
  const [nombre, setNombre] = useState('');
  const [nif, setNif] = useState('');
  const [email, setEmail] = useState('');
  const [telefono, setTelefono] = useState('');
  const [web, setWeb] = useState('');
  const [provincia, setProvincia] = useState('');
  const [pais, setPais] = useState('ES');
  const [direccion, setDireccion] = useState('');
  const [cp, setCp] = useState('');
  const [municipio, setMunicipio] = useState('');
  const [monedaPreferida, setMonedaPreferida] = useState('');
  const ue = pais !== 'ES' && PAISES_UE.has(pais);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Campo del error (details.campo): el de la web sale junto a su casilla.
  const [campo, setCampo] = useState<string | undefined>();
  const avisoPlan = useAvisoPlanAnterior();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCampo(undefined);
    setSaving(true);
    try {
      const cuerpo = {
        nombreFiscal: nombre,
        nifCif: nif,
        email: email || undefined,
        telefono: telefono || undefined,
        web: web.trim() || undefined,
        provincia: provincia || undefined,
        pais,
        direccion: direccion || undefined,
        cp: cp || undefined,
        municipio: municipio || undefined,
        monedaPreferida: monedaPreferida || undefined,
      };
      // Primer cliente de una empresa española sin el plan de la gestoría: se pregunta antes.
      const hecho = await avisoPlan.intentar((extra) => apiFetch(companyPath('/clientes'), { method: 'POST', body: JSON.stringify({ ...cuerpo, ...extra }) }));
      if (hecho === null) {
        setSaving(false);
        return;
      }
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar');
      const c = campoDelError(err);
      setCampo(c);
      setSaving(false);
      if (c === 'web') requestAnimationFrame(() => document.getElementById('nc-web')?.focus());
    }
  }

  const inputClass =
    'rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-accent-600 focus:border-accent-600 bg-white';

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center px-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-xl shadow-xl p-6 max-h-[90dvh] overflow-y-auto"
        role="presentation"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-semibold text-slate-900">
            Nuevo cliente
          </h2>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 text-slate-500 hover:text-slate-900 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="nombre" className="text-sm font-medium text-slate-700">
              Nombre fiscal *
            </label>
            <input
              id="nombre"
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="pais" className="text-sm font-medium text-slate-700">
              País
            </label>
            <select id="pais" value={pais} onChange={(e) => setPais(e.target.value)} className={inputClass}>
              {PAISES.map(([c, n]) => (
                <option key={c} value={c}>
                  {n}
                </option>
              ))}
            </select>
            {pais !== 'ES' && (
              <p className="text-xs text-slate-500">
                {ue
                  ? 'Cliente de la UE: con su NIF-IVA (VIES) la venta suele ir sin IVA español (intracomunitaria).'
                  : 'Cliente de fuera de la UE: las ventas suelen ir sin IVA (exportación o servicio no sujeto).'}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="nif" className="text-sm font-medium text-slate-700">
              {/* Como se llama en su país (NIF, NIF-IVA (VAT), RNC, EIN...): cambia con el país. */}
              {nombreNumeroFiscal(pais)}
              {ue ? ' (con el prefijo del país)' : ''} *
            </label>
            <input
              id="nif"
              type="text"
              required
              value={nif}
              onChange={(e) => setNif(e.target.value)}
              className={inputClass}
            />
            {ue && nif.trim() && !pareceNifIvaUe(nif) && (
              <p className="text-xs text-amber-700">Falta el prefijo del país (p. ej. FR…, DE…; EL para Grecia).</p>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="dir" className="text-sm font-medium text-slate-700">
              Dirección
            </label>
            <input id="dir" type="text" value={direccion} onChange={(e) => setDireccion(e.target.value)} className={inputClass} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <label htmlFor="cp" className="text-sm font-medium text-slate-700">
                Código postal
              </label>
              <input id="cp" type="text" value={cp} onChange={(e) => setCp(e.target.value)} className={inputClass} />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="mun" className="text-sm font-medium text-slate-700">
                Municipio
              </label>
              <input id="mun" type="text" value={municipio} onChange={(e) => setMunicipio(e.target.value)} className={inputClass} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="email" className="text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="tel" className="text-sm font-medium text-slate-700">
              Teléfono
            </label>
            <input
              id="tel"
              type="tel"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <CampoWeb
              id="nc-web"
              value={web}
              onChange={(e) => setWeb(e.target.value)}
              error={campo === 'web' ? error : null}
              claseEtiqueta="text-sm font-medium text-slate-700"
              claseCampo={`${inputClass} aria-[invalid=true]:border-red-500 aria-[invalid=true]:bg-red-50`}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="prov" className="text-sm font-medium text-slate-700">
              {pais === 'ES' ? 'Provincia' : 'Región o estado'}
            </label>
            <input
              id="prov"
              type="text"
              value={provincia}
              onChange={(e) => setProvincia(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="moneda" className="text-sm font-medium text-slate-700">
              Moneda en la que se le factura
            </label>
            <select id="moneda" value={monedaPreferida} onChange={(e) => setMonedaPreferida(e.target.value)} className={inputClass}>
              <option value="">La de la contabilidad</option>
              <option value="EUR">EUR — Euro</option>
              <option value="USD">USD — Dólar estadounidense</option>
            </select>
            <p className="text-xs text-slate-500">Se propone al hacerle una factura; se puede cambiar en cada una.</p>
          </div>

          {error && campo !== 'web' && (
            <p className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 bg-accent-600 text-white font-semibold rounded-lg hover:bg-accent-700 active:scale-[0.98] transition-all disabled:opacity-60 disabled:pointer-events-none"
            >
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
        {avisoPlan.dialogo}
      </div>
    </div>
  );
}
