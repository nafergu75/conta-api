/**
 * Clases comunes de Configuración > VERI*FACTU. Botones de 44 px de alto como
 * mínimo (se tocan bien en el móvil) y a todo el ancho en pantallas estrechas.
 * Solo colores que traduce el modo noche (globals.css, .dark .zona-app).
 */
export const BOTON_PRINCIPAL =
  'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto';
export const BOTON_SECUNDARIO =
  'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto';
export const BOTON_PELIGRO =
  'inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-rose-200 bg-white px-4 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto';
export const CAMPO_BASE =
  'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-50 disabled:text-slate-500 aria-[invalid=true]:border-red-400';
/** Campo con su separación de la etiqueta. */
export const CAMPO = `mt-1 ${CAMPO_BASE}`;
export const TARJETA = 'rounded-xl border border-slate-200 bg-white p-4 md:p-5';
export const TITULO_SECCION = 'flex items-center gap-2 text-base font-semibold text-slate-900';
