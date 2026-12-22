'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { List, X } from '@phosphor-icons/react';
import Sidebar from '@/components/dashboard/Sidebar';
import { actualizarPermisos, getCompanyId, getToken, getUser, RUTA_CAMBIAR_CONTRASENA, tieneAlgunPermiso } from '@/lib/auth';
import { apiFetch, companyPath } from '@/lib/api';
import { CarmenProvider } from '@/components/carmen/CarmenProvider';
import { CarmenBoton } from '@/components/carmen/CarmenBoton';
import { CarmenPanel } from '@/components/carmen/CarmenPanel';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Guard unico para todo /dashboard: sin sesion, al login. La sesion vive en
  // localStorage, asi que solo se puede comprobar tras montar.
  const [autorizado, setAutorizado] = useState(false);

  useEffect(() => {
    if (!getToken()) router.replace('/login');
    // Contrasena provisional: el servidor no deja usar nada mas. Ni menu, ni
    // Carmen, ni datos hasta que ponga una suya.
    else if (getUser()?.debeCambiarContrasena) router.replace(RUTA_CAMBIAR_CONTRASENA);
    else setAutorizado(true);
  }, [router]);

  // Otra pestaña ha cerrado la sesion o ha entrado con otro usuario: el token es
  // comun a todas, asi que esta recarga para no mezclar la empresa de un usuario
  // con la sesion de otro (sin sesion, el guard de arriba lleva al login).
  useEffect(() => {
    const alCambiar = (e: StorageEvent) => {
      if (e.key === 'conta_token' && e.oldValue !== e.newValue) window.location.reload();
    };
    window.addEventListener('storage', alCambiar);
    return () => window.removeEventListener('storage', alCambiar);
  }, []);

  // Permisos actuales del servidor: la sesion guardada puede ser de antes de un
  // cambio de rol o de un arreglo de permisos y dejar el menu a medias.
  useEffect(() => {
    // La demo sin backend no tiene sesion real: un 401 la echaria al login.
    if (!autorizado || getToken() === 'demo-local-sin-backend') return;
    apiFetch<Parameters<typeof actualizarPermisos>[0]>('/auth/me')
      .then((d) => {
        actualizarPermisos(d);
        if (d.user?.debeCambiarContrasena) {
          setAutorizado(false);
          router.replace(RUTA_CAMBIAR_CONTRASENA);
        }
      })
      .catch(() => {
        // Sin backend (demo): se queda la sesion guardada.
      });
  }, [autorizado, router]);

  // Empresa sin sus datos (NIF, domicilio, Registro Mercantil...): salen en
  // todas las facturas. Se lleva a completarlos UNA vez por sesion y empresa;
  // despues queda un aviso fijo arriba y se puede trabajar con normalidad
  // (antes se volvia a la pantalla de datos en cada cambio de pagina).
  const pathname = usePathname();
  const [faltanDatos, setFaltanDatos] = useState<string[]>([]);
  useEffect(() => {
    if (!autorizado) return;
    if (!tieneAlgunPermiso(getUser(), ['contabilidad:write'])) return;
    apiFetch<{ completo?: boolean; pendientes?: string[] }>(companyPath('/legal-config'))
      .then((cfg) => {
        if (cfg.completo !== false) {
          setFaltanDatos([]);
          return;
        }
        setFaltanDatos(cfg.pendientes ?? []);
        const clave = `conta_datos_empresa_avisado_${getCompanyId()}`;
        // Ni en datos de la empresa ni en Administracion: el administrador tiene que
        // poder llegar aunque la empresa en la que esta no tenga aun sus datos.
        if (pathname.startsWith('/dashboard/empresa') || pathname.startsWith('/dashboard/admin')) return;
        // Ni en Configuracion, cuya portada ya dice que faltan. Ademas se da por
        // avisado: si no, el primer enlace de Configuracion a otra pantalla (el
        // cierre, el plan contable...) acababa en los datos de la empresa.
        if (pathname.startsWith('/dashboard/configuracion')) {
          try {
            sessionStorage.setItem(clave, '1');
          } catch {
            // Sin sessionStorage tampoco se redirige nunca: no hay nada que marcar.
          }
          return;
        }
        try {
          if (sessionStorage.getItem(clave)) return;
          sessionStorage.setItem(clave, '1');
        } catch {
          return; // Sin sessionStorage: solo el aviso, sin redirigir.
        }
        router.replace('/dashboard/empresa?primera=1');
      })
      .catch(() => {
        // Sin backend (demo) o sin permiso: no se fuerza nada.
      });
  }, [autorizado, pathname, router]);

  if (!autorizado) {
    return <div className="zona-app min-h-[100dvh] bg-white" aria-busy="true" />;
  }

  return (
    <div className="zona-app min-h-[100dvh] bg-white md:grid md:grid-cols-[260px_1fr]">
      {/* Sidebar desktop */}
      <aside className="hidden md:block border-r border-slate-200 bg-white">
        <div className="sticky top-0 max-h-[100dvh] overflow-y-auto">
          <div className="h-16 flex items-center px-6 border-b border-slate-200">
            <Link
              href="/dashboard"
              className="flex items-center gap-2 font-semibold text-slate-900"
            >
              <span className="w-7 h-7 bg-accent-600 rounded-lg flex items-center justify-center text-white font-bold text-xs">
                CA
              </span>
              Conta API
            </Link>
          </div>
          <Sidebar />
        </div>
      </aside>

      {/* Sidebar móvil (drawer) */}
      {open && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div className="w-72 max-w-[85vw] bg-white h-full overflow-y-auto shadow-xl">
            <div className="h-14 flex items-center justify-between px-4 border-b border-slate-200">
              <span className="font-semibold text-slate-900">Menú</span>
              <button
                onClick={() => setOpen(false)}
                aria-label="Cerrar menú"
                className="p-2 text-slate-500"
              >
                <X size={20} />
              </button>
            </div>
            <Sidebar onNavigate={() => setOpen(false)} />
          </div>
          <button
            aria-label="Cerrar menú"
            className="flex-1 bg-slate-900/40"
            onClick={() => setOpen(false)}
          />
        </div>
      )}

      {/* En el móvil, margen abajo para que lo último de cada pantalla pueda quedar por encima de los botones flotantes (menú y Carmen). */}
      <div className="min-w-0 pb-36 md:pb-0">
        {faltanDatos.length > 0 && !pathname.startsWith('/dashboard/empresa') && (
          <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 md:px-6">
            <span className="font-medium">Faltan datos de la empresa:</span>
            <span className="min-w-0 flex-1 truncate">{faltanDatos.join(', ')}</span>
            <Link href="/dashboard/empresa" className="rounded-md bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700">
              Completar datos
            </Link>
          </div>
        )}
        {/* Botón menú móvil */}
        <button
          onClick={() => setOpen(true)}
          className="md:hidden fixed bottom-5 right-5 z-40 w-12 h-12 bg-accent-600 text-white rounded-full shadow-lg flex items-center justify-center active:scale-[0.95] transition-transform"
          aria-label="Abrir menú"
        >
          <List size={22} weight="bold" />
        </button>
        {/* Carmen: botón flotante (encima del de menú en el móvil) y ventana, en todo el panel. */}
        <CarmenProvider>
          {children}
          <CarmenBoton />
          <CarmenPanel />
        </CarmenProvider>
      </div>
    </div>
  );
}
