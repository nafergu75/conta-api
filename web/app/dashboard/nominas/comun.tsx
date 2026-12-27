'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CaretLeft, CaretRight, CheckCircle, LockKey, X, XCircle } from '@phosphor-icons/react';
import { apiFetch, companyPath } from '@/lib/api';
import { getUser, tieneAlgunPermiso } from '@/lib/auth';
import { hoyIso } from '@/lib/anios';
import { useAniosEmpresa } from '@/lib/useAniosEmpresa';
import { paramDeUrl } from '@/lib/urlEstado';

/**
 * Piezas comunes de las pantallas de nominas: tipos de la API, formatos,
 * estado de cada nomina, selector de mes, ventana modal y medio de pago.
 * Solo admin y contable (nominas:read / nominas:write).
 */

// ---------------------------------------------------------------------------
// Tipos (los de la API: /companies/:id/nominas y /empleados)
// ---------------------------------------------------------------------------

export interface Importes {
  brutoDinerario: number;
  dietasExentas: number;
  especieValoracion: number;
  ingresoACuenta: number;
  ingresoACuentaRepercutido: boolean;
  indemnizacionExenta: number;
  indemnizacionSujeta: number;
  ssTrabajador: number;
  irpf: number;
  anticipos: number;
  embargos: number;
  otrasDeducciones: number;
  liquido: number;
  ssEmpresa: number;
}

export interface Cuadre {
  devengado: number;
  deducido: number;
  liquidoCalculado: number;
  diferencia: number;
  cuadra: boolean;
  costeEmpresa: number;
}

export type EstadoNomina = 'BORRADOR' | 'CONTABILIZADA' | 'PAGADA' | 'ANULADA';

export interface Nomina extends Importes {
  id: string;
  empleadoId: string;
  empleado?: { id: string; nif: string; nombreCompleto: string; subcuenta465: string | null; activo: boolean };
  ejercicio: number;
  mes: number;
  tipo: string;
  ejercicioDevengo: number | null;
  fechaDevengo: string;
  fechaPago: string;
  porcentajeIrpf: number | null;
  estado: EstadoNomina;
  asientoId: string | null;
  asientoNumero?: string | null;
  asientoAnulacionId: string | null;
  asientoPagoId: string | null;
  asientoPagoNumero?: string | null;
  cuentaPago: string | null;
  origen: string;
  observaciones: string | null;
  cuadre: Cuadre;
}

export interface Empleado {
  id: string;
  nif: string;
  nombre: string;
  apellidos: string;
  nombreCompleto: string;
  naf: string | null;
  fechaAlta: string | null;
  fechaBaja: string | null;
  tipoContrato: string;
  jornadaParcial: boolean;
  grupoCotizacion: number | null;
  porcentajeIrpfActual: number | null;
  clave190: string;
  subclave190: string | null;
  provincia: string | null;
  anioNacimiento: number | null;
  situacionFamiliar: number | null;
  nifConyuge: string | null;
  discapacidad: number | null;
  movilidadGeografica: boolean | null;
  subcuenta465: string | null;
  activo: boolean;
  observaciones: string | null;
  /** Solo en el listado: el NAF o la discapacidad están cifrados y no se abren (salen a null). Ver o guardar esa ficha da 409. */
  datoIlegible?: true;
}

export interface Totales {
  nominas: number;
  trabajadores: number;
  brutoDinerario: number;
  especieValoracion: number;
  ssTrabajador: number;
  irpf: number;
  embargos: number;
  anticipos: number;
  liquido: number;
  ssEmpresa: number;
  costeEmpresa: number;
}

export const TIPOS_NOMINA: Array<[string, string]> = [
  ['ORDINARIA', 'Ordinaria'],
  ['EXTRA', 'Paga extra'],
  ['ATRASOS', 'Atrasos'],
  ['FINIQUITO', 'Finiquito'],
  ['COMPLEMENTARIA', 'Complementaria'],
];
export const textoTipo = (t: string) => TIPOS_NOMINA.find(([k]) => k === t)?.[1] ?? t;

export const TIPOS_CONTRATO: Array<[string, string]> = [
  ['INDEFINIDO', 'Indefinido'],
  ['TEMPORAL', 'Temporal'],
  ['FIJO_DISCONTINUO', 'Fijo discontinuo'],
  ['FORMACION', 'Formación'],
  ['OTRO', 'Otro'],
];

// ---------------------------------------------------------------------------
// Formatos
// ---------------------------------------------------------------------------

export const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', useGrouping: true });
export const num = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });
export const fechaEs = (f: string | null | undefined) => (f ? f.split('-').reverse().join('/') : '');

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const nombreMes = (m: number) => MESES[m - 1] ?? String(m);
export const mesCapital = (m: number) => nombreMes(m).charAt(0).toUpperCase() + nombreMes(m).slice(1);
export const periodoTexto = (ejercicio: number, mes: number) => `${nombreMes(mes)} de ${ejercicio}`;

/** Texto con decimales (coma o punto) a numero; vacio = 0. NaN si no es un numero. */
export function aNumero(s: string): number {
  const t = s.trim();
  if (!t) return 0;
  // "1.234,56" -> 1234.56; "1234.56" -> 1234.56; "1234,5" -> 1234.5; "1.234" -> 1234
  if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ''));
  const normal = /,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  return Number(normal);
}

/** Cuadre de una nomina, igual que el servidor (en centimos, 1 centimo de tolerancia). */
export function cuadreLocal(n: Importes): Cuadre {
  const c = (v: number) => Math.round((Number.isFinite(v) ? v : 0) * 100);
  const devengado = c(n.brutoDinerario) + c(n.dietasExentas) + c(n.indemnizacionExenta) + c(n.indemnizacionSujeta) + c(n.especieValoracion);
  const deducido =
    c(n.ssTrabajador) +
    c(n.irpf) +
    (n.ingresoACuentaRepercutido ? c(n.ingresoACuenta) : 0) +
    c(n.especieValoracion) +
    c(n.anticipos) +
    c(n.embargos) +
    c(n.otrasDeducciones);
  const liquidoCalculado = devengado - deducido;
  const diferencia = c(n.liquido) - liquidoCalculado;
  const coste =
    c(n.brutoDinerario) + c(n.dietasExentas) + c(n.indemnizacionExenta) + c(n.indemnizacionSujeta) + c(n.ssEmpresa) + (n.ingresoACuentaRepercutido ? 0 : c(n.ingresoACuenta));
  return {
    devengado: devengado / 100,
    deducido: deducido / 100,
    liquidoCalculado: liquidoCalculado / 100,
    diferencia: diferencia / 100,
    cuadra: Math.abs(diferencia) <= 1,
    costeEmpresa: coste / 100,
  };
}

// ---------------------------------------------------------------------------
// Permisos
// ---------------------------------------------------------------------------

/** Lo que puede hacer el usuario en la empresa activa. El panel solo pinta tras montar, asi que se lee directo. */
export function permisosNominas() {
  const u = getUser();
  return { leer: tieneAlgunPermiso(u, ['nominas:read', 'nominas:write']), escribir: tieneAlgunPermiso(u, ['nominas:write']) };
}

export function SinPermiso() {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
      <LockKey size={32} className="mx-auto mb-3 text-slate-400" />
      <p className="font-medium text-slate-900">No tienes acceso a las nóminas de esta empresa.</p>
      <p className="mt-1 text-sm text-slate-600">Son datos personales y salariales: solo los ven el administrador y el contable.</p>
    </div>
  );
}

/** Contenedor de cada pantalla (el layout del panel no pone margenes). */
export const pagina = 'mx-auto w-full max-w-7xl space-y-6 px-4 py-6 md:px-8 md:py-8';

// ---------------------------------------------------------------------------
// Cabecera y navegacion entre las pantallas de nominas
// ---------------------------------------------------------------------------

const SECCIONES: Array<{ href: string; texto: string; escribir?: boolean }> = [
  { href: '/dashboard/nominas', texto: 'Nóminas del mes' },
  { href: '/dashboard/nominas/importar', texto: 'Importar Excel', escribir: true },
  { href: '/dashboard/nominas/empleados', texto: 'Empleados' },
  { href: '/dashboard/nominas/coste', texto: 'Coste de personal' },
];

/**
 * Enlace a otra pantalla de nóminas con el año y el mes que se están viendo
 * (?ejercicio=&mes= de la URL actual), para no volver al mes de hoy al cambiar
 * de pestaña.
 */
function conPeriodoDeLaUrl(href: string): string {
  const q = new URLSearchParams();
  const ejercicio = paramDeUrl('ejercicio');
  const mes = paramDeUrl('mes');
  if (ejercicio) q.set('ejercicio', ejercicio);
  if (ejercicio && mes) q.set('mes', mes);
  const texto = q.toString();
  return texto ? `${href}?${texto}` : href;
}

export function CabeceraNominas({ titulo, subtitulo, acciones }: { titulo: string; subtitulo: string; acciones?: ReactNode }) {
  const pathname = usePathname();
  const { escribir } = permisosNominas();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900 md:text-3xl">{titulo}</h1>
          <p className="mt-1 text-slate-600">{subtitulo}</p>
        </div>
        {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
      </div>
      <nav aria-label="Secciones de nóminas" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-slate-200">
        {SECCIONES.filter((s) => escribir || !s.escribir).map((s) => {
          const activa = pathname === s.href;
          return (
            <Link
              key={s.href}
              href={conPeriodoDeLaUrl(s.href)}
              aria-current={activa ? 'page' : undefined}
              className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${activa ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
            >
              {s.texto}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Piezas visuales
// ---------------------------------------------------------------------------

const ESTILO_ESTADO: Record<string, [string, string]> = {
  BORRADOR: ['Borrador', 'bg-slate-100 text-slate-700'],
  CONTABILIZADA: ['Contabilizada', 'bg-blue-50 text-blue-700'],
  PAGADA: ['Pagada', 'bg-emerald-50 text-emerald-700'],
  ANULADA: ['Anulada', 'bg-red-50 text-red-700'],
};

export function EstadoBadge({ estado }: { estado: string }) {
  const [texto, clase] = ESTILO_ESTADO[estado] ?? [estado, 'bg-slate-100 text-slate-700'];
  return <span className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${clase}`}>{texto}</span>;
}

export function MarcaCuadre({ cuadre }: { cuadre: Cuadre }) {
  if (cuadre.cuadra) {
    return (
      <span title={cuadre.diferencia ? `Diferencia de ${eur.format(cuadre.diferencia)} por redondeo` : 'Cuadra'}>
        <CheckCircle size={18} weight="fill" className="inline text-emerald-600" aria-label="Cuadra" />
      </span>
    );
  }
  return (
    <span title={`No cuadra: diferencia de ${eur.format(cuadre.diferencia)}`} className="inline-flex items-center gap-1 text-xs font-medium text-red-700">
      <XCircle size={18} weight="fill" className="text-red-600" aria-hidden />
      {eur.format(cuadre.diferencia)}
    </span>
  );
}

export function Dato({ titulo, valor, nota, tono = 'normal' }: { titulo: string; valor: ReactNode; nota?: ReactNode; tono?: 'normal' | 'bien' | 'mal' | 'aviso' }) {
  const color = tono === 'bien' ? 'text-emerald-700' : tono === 'mal' ? 'text-red-700' : tono === 'aviso' ? 'text-amber-700' : 'text-slate-900';
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-xs text-slate-500">{titulo}</p>
      <p className={`mt-1 truncate text-lg font-semibold tabular-nums ${color}`}>{valor}</p>
      {nota && <p className="mt-0.5 text-xs text-slate-500">{nota}</p>}
    </div>
  );
}

export function Alerta({ tipo, children }: { tipo: 'error' | 'ok' | 'aviso' | 'info'; children: ReactNode }) {
  const clase =
    tipo === 'error'
      ? 'border-red-200 bg-red-50 text-red-700'
      : tipo === 'ok'
        ? 'border-green-200 bg-green-50 text-green-800'
        : tipo === 'aviso'
          ? 'border-amber-200 bg-amber-50 text-amber-800'
          : 'border-blue-200 bg-blue-50 text-blue-800';
  return (
    <div role={tipo === 'error' ? 'alert' : 'status'} className={`rounded-lg border p-3 text-sm ${clase}`}>
      {children}
    </div>
  );
}

/** Lista de avisos del servidor (en ambar). */
export function Avisos({ avisos }: { avisos: string[] }) {
  if (!avisos.length) return null;
  return (
    <ul className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
      {avisos.map((a) => (
        <li key={a}>{a}</li>
      ))}
    </ul>
  );
}

export const boton =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50';
export const botonSecundario =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50';
export const botonPeligro =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50';
export const campo = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500';
export const etiqueta = 'block text-xs font-medium text-slate-600';

/** Ventana modal: cierra con Escape, con el boton o al pulsar fuera. */
export function Modal({ titulo, onCerrar, children, ancho = 'max-w-lg' }: { titulo: string; onCerrar: () => void; children: ReactNode; ancho?: string }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [onCerrar]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="presentation"
      // Va dentro de contenedores con space-y-*: sin esto hereda su margen superior y deja una franja sin tapar.
      style={{ margin: 0 }}
      onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}
    >
      <div role="dialog" aria-modal="true" aria-label={titulo} className={`max-h-[92dvh] w-full ${ancho} overflow-y-auto rounded-t-xl bg-white p-5 shadow-lg sm:rounded-lg sm:p-6`}>
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">{titulo}</h2>
          <button type="button" onClick={onCerrar} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Selector de mes
// ---------------------------------------------------------------------------

export function SelectorMes({ ejercicio, mes, onCambiar }: { ejercicio: number; mes: number; onCambiar: (ejercicio: number, mes: number) => void }) {
  // Del primer año de la empresa al siguiente al actual (hora de España), con el elegido siempre.
  const anios = useAniosEmpresa().anios([ejercicio]);
  const mover = (d: number) => {
    const t = ejercicio * 12 + (mes - 1) + d;
    onCambiar(Math.floor(t / 12), (t % 12) + 1);
  };
  return (
    <div className="flex items-center gap-1">
      <button type="button" onClick={() => mover(-1)} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-100" aria-label="Mes anterior">
        <CaretLeft size={16} />
      </button>
      <label className="sr-only" htmlFor="sel-mes">
        Mes
      </label>
      <select id="sel-mes" value={mes} onChange={(e) => onCambiar(ejercicio, Number(e.target.value))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
        {MESES.map((m, i) => (
          <option key={m} value={i + 1}>
            {mesCapital(i + 1)}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="sel-anio">
        Ejercicio
      </label>
      <select id="sel-anio" value={ejercicio} onChange={(e) => onCambiar(Number(e.target.value), mes)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
        {anios.map((a) => (
          <option key={a} value={a}>
            {a}
          </option>
        ))}
      </select>
      <button type="button" onClick={() => mover(1)} className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-100" aria-label="Mes siguiente">
        <CaretRight size={16} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Medio de pago (liquidos y seguros sociales)
// ---------------------------------------------------------------------------

interface CuentaBancaria {
  id: string;
  iban: string;
  bancoNombre?: string;
  /** Solo llega a quien tiene Tesoreria o Contabilidad. */
  subcuentaCodigo?: string;
  activa: boolean;
}

export interface MedioPago {
  fecha: string;
  /** '' = la primera cuenta bancaria activa; 'caja' = efectivo; 'cargo' = un cargo del extracto; si no, el id de la cuenta. */
  cuenta: string;
  /** Con cuenta 'cargo': el movimiento del extracto que se concilia con el pago. */
  movimientoId?: string;
}

interface CargoExtracto {
  id: string;
  fecha: string;
  importe: number;
  concepto: string;
  cuenta: string;
}

/** Hoy en España (AAAA-MM-DD). */
export { hoyIso };

/** Cuerpo de la peticion de pago a partir de lo elegido (con un cargo, la fecha y la cuenta son las suyas). */
export function cuerpoMedioPago(m: MedioPago): { fecha?: string; caja?: boolean; cuentaBancariaId?: string; movimientoId?: string } {
  if (m.cuenta === 'cargo') return m.movimientoId ? { movimientoId: m.movimientoId } : {};
  return { ...(m.fecha ? { fecha: m.fecha } : {}), ...(m.cuenta === 'caja' ? { caja: true } : m.cuenta ? { cuentaBancariaId: m.cuenta } : {}) };
}

/** Si lo elegido se puede mandar (con "un cargo del extracto", hay que elegir el cargo). */
export const medioPagoCompleto = (m: MedioPago) => m.cuenta !== 'cargo' || !!m.movimientoId;

/**
 * Fecha y cuenta del pago. Con `importe`, deja elegir un cargo del extracto por
 * ese importe exacto: el pago queda conciliado con el y el cargo no se queda
 * pendiente en Conciliacion bancaria.
 */
export function CamposMedioPago({ valor, onCambiar, importe }: { valor: MedioPago; onCambiar: (m: MedioPago) => void; importe?: number }) {
  const [cuentas, setCuentas] = useState<CuentaBancaria[] | null>(null);
  const [cargos, setCargos] = useState<CargoExtracto[] | null>(null);
  useEffect(() => {
    // /bancos/cuentas (sin saldos) y no /treasury/bank-accounts: esta ultima pide
    // Tesoreria, y quien solo tiene Nominas tambien tiene que poder elegir la cuenta.
    apiFetch<CuentaBancaria[]>(companyPath('/bancos/cuentas'))
      .then((c) => setCuentas((Array.isArray(c) ? c : []).filter((x) => x.activa)))
      .catch(() => setCuentas([]));
  }, []);
  const conCargo = valor.cuenta === 'cargo';
  useEffect(() => {
    if (!conCargo || !importe) return;
    setCargos(null);
    apiFetch<CargoExtracto[]>(companyPath(`/nominas/conciliacion/cargos?importe=${importe}&fecha=${valor.fecha || hoyIso()}`))
      .then((c) => setCargos(c ?? []))
      .catch(() => setCargos([]));
    // La fecha solo ordena la lista: no hace falta volver a pedirla al cambiarla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conCargo, importe]);
  const sinCuentas = cuentas !== null && cuentas.length === 0;
  // Dar de alta la cuenta bancaria es del administrador de la empresa (el servidor pide admin:empresa).
  const [puedeAltaCuenta] = useState(() => tieneAlgunPermiso(getUser(), ['admin:empresa']));
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="pago-fecha" className={etiqueta}>
            Fecha del pago
          </label>
          <input
            id="pago-fecha"
            type="date"
            value={conCargo ? (cargos?.find((c) => c.id === valor.movimientoId)?.fecha ?? '') : valor.fecha}
            onChange={(e) => onCambiar({ ...valor, fecha: e.target.value })}
            className={campo}
            disabled={conCargo}
            required={!conCargo}
            title={conCargo ? 'La del cargo del extracto' : undefined}
          />
        </div>
        <div>
          <label htmlFor="pago-cuenta" className={etiqueta}>
            Desde
          </label>
          <select id="pago-cuenta" value={valor.cuenta} onChange={(e) => onCambiar({ ...valor, cuenta: e.target.value, movimientoId: undefined })} className={campo}>
            <option value="">{sinCuentas ? 'No hay cuentas bancarias dadas de alta' : 'Cuenta bancaria principal'}</option>
            {(cuentas ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.bancoNombre ? `${c.bancoNombre} · ` : ''}
                {/* El IBAN llega tapado: solo las cuatro ultimas cifras, y la subcuenta si viene. */}
                ••••{c.iban.replace(/\s/g, '').slice(-4)}
                {c.subcuentaCodigo ? ` (${c.subcuentaCodigo})` : ''}
              </option>
            ))}
            {!!importe && !sinCuentas && <option value="cargo">Un cargo del extracto importado</option>}
            <option value="caja">Caja, en efectivo (570)</option>
          </select>
        </div>
      </div>
      {sinCuentas && valor.cuenta === '' && (
        <p className="text-xs text-amber-700">
          {puedeAltaCuenta ? (
            <>
              Para pagar desde el banco, crea antes la cuenta (con su subcuenta 572) en{' '}
              <Link href="/dashboard/tesoreria/cuentas" className="font-medium underline">
                Tesorería &gt; Cuentas bancarias
              </Link>
              , o paga en efectivo.
            </>
          ) : (
            'Para pagar desde el banco, pide al administrador que dé de alta la cuenta bancaria de la empresa, o paga en efectivo.'
          )}
        </p>
      )}
      {conCargo && (
        <div>
          <label htmlFor="pago-cargo" className={etiqueta}>
            Cargo del extracto por {importe ? eur.format(importe) : ''}
          </label>
          {cargos === null ? (
            <p className="mt-1 text-sm text-slate-500">Buscando cargos sin conciliar...</p>
          ) : cargos.length === 0 ? (
            <p className="mt-1 text-sm text-amber-700">
              No hay ningún cargo sin conciliar por {importe ? eur.format(importe) : 'ese importe'} en los extractos importados. Importa el extracto o paga desde la cuenta.
            </p>
          ) : (
            <select id="pago-cargo" value={valor.movimientoId ?? ''} onChange={(e) => onCambiar({ ...valor, movimientoId: e.target.value || undefined })} className={campo} required>
              <option value="">Elige el cargo</option>
              {cargos.map((c) => (
                <option key={c.id} value={c.id}>
                  {fechaEs(c.fecha)} · {c.concepto.slice(0, 40)} · {c.cuenta}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {!!importe && !conCargo && valor.cuenta !== 'caja' && (
        <p className="text-xs text-slate-500">
          Si el cargo ya está en un extracto importado, elige «Un cargo del extracto»: el pago queda conciliado con él. Si lo importas después, en Conciliación bancaria saldrá pendiente: no lo
          contabilices otra vez desde allí, este pago ya lo apunta.
        </p>
      )}
    </div>
  );
}
