export interface NavSubItem {
  label: string;
  slug: string;
  description: string;
}

export interface NavItem {
  label: string;
  slug: string;
  description: string;
  implemented: boolean;
  endpoints: string[];
  /**
   * Codigos de PERMISO (no nombres de rol); basta con uno. Sin especificar,
   * accesible a todos. Son los mismos que piden las lecturas en el servidor
   * ("area o contabilidad:read"), asi el menu no ofrece pantallas que darian 403.
   */
  requiredRoles?: string[];
  /** Solo para empresas establecidas en Espana (modelos de la AEAT, nominas de la gestoria): el menu lo oculta en las demas. */
  soloEspana?: boolean;
  subItems?: NavSubItem[];
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Panel',
    items: [
      {
        label: 'Resumen',
        slug: '',
        description: 'Ingresos, gastos y resultado sacados de las facturas, y las últimas facturas.',
        implemented: true,
        endpoints: [],
      },
    ],
  },
  {
    title: 'Ventas',
    items: [
      {
        label: 'Clientes',
        slug: 'clientes',
        description: 'Alta, edición y búsqueda de clientes de la empresa.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/clientes',
          'POST /companies/:id/clientes',
          'PUT /companies/:id/clientes/:id',
        ],
        requiredRoles: ['ventas:read', 'contabilidad:read'],
      },
      {
        label: 'Productos',
        slug: 'productos',
        description: 'Catálogo de productos y servicios por códigos y familias.',
        implemented: true,
        endpoints: ['GET /companies/:id/productos', 'GET /companies/:id/productos/familias'],
        requiredRoles: ['ventas:read', 'contabilidad:read'],
      },
      {
        label: 'Facturas de ingreso',
        slug: 'facturas',
        description:
          'Emisión de facturas y rectificativas.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/income-invoices',
          'POST /companies/:id/income-invoices',
          'POST /companies/:id/income-invoices/:id/credit-note',
        ],
        requiredRoles: ['ventas:read', 'contabilidad:read'],
      },
      {
        label: 'Proformas',
        slug: 'proformas',
        description:
          'Facturas proforma (serie PC y, si las tienes, PA y PB, con los modelos de las facturas C, A y B): se guardan sin contabilizarse y, si el cliente las acepta, se pasan a factura en su serie.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/income-invoices?estadoDocumento=PROFORMA',
          'POST /companies/:id/income-invoices { proforma: true }',
          'POST /companies/:id/income-invoices/:id/pasar-a-factura',
          'POST /companies/:id/income-invoices/:id/rechazar',
        ],
        requiredRoles: ['ventas:read', 'contabilidad:read'],
      },
      {
        // Antes abria la pagina generica "Interfaz próximamente" (/dashboard/lector, que ahora redirige aqui).
        label: 'Lector de facturas (OCR)',
        slug: 'ventas/lector-ingresos',
        description: 'Lee facturas emitidas en PDF o imagen y las registra como facturas de venta.',
        implemented: true,
        endpoints: [
          'POST /companies/:id/ingresos-extractor/lecturas',
          'GET /companies/:id/ingresos-extractor/lecturas/:id',
          'POST /companies/:id/ingresos-extractor/confirmar',
        ],
        // Subir y registrar piden ventas:write en el servidor (como el lector de gastos con compras:write).
        requiredRoles: ['ventas:write'],
      },
      {
        // Camino de Ventas a lo que sus clientes deben de 2026 sin pasar por «Traer la contabilidad»
        // (que pide contabilidad:read). El servidor da las de cobro con ventas:read.
        label: 'Cobros pendientes de 2026',
        slug: 'ventas/pendientes-2026',
        soloEspana: true,
        description: 'Facturas de 2026 que los clientes tenían sin pagar a 31 de diciembre, según la contabilidad de la gestoría.',
        implemented: true,
        endpoints: ['GET /companies/:id/arranque/partidas?tipo=COBRO', 'GET /companies/:id/arranque/partidas/:id'],
        requiredRoles: ['ventas:read'],
      },
    ],
  },
  {
    title: 'Compras',
    items: [
      {
        label: 'Proveedores',
        slug: 'proveedores',
        description: 'Gestión de proveedores y sus datos fiscales.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/proveedores',
          'POST /companies/:id/proveedores',
          'PUT /companies/:id/proveedores/:id',
        ],
        requiredRoles: ['compras:read', 'contabilidad:read'],
      },
      {
        label: 'Compras',
        slug: 'compras',
        description: 'Facturas recibidas y gastos de proveedor.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/expense-invoices',
          'POST /companies/:id/expense-invoices',
          'PUT /companies/:id/expense-invoices/:id',
          'POST /companies/:id/expense-invoices/:id/anular',
        ],
        requiredRoles: ['compras:read', 'contabilidad:read'],
      },
      {
        label: 'Lector de gastos',
        slug: 'compras/lector-gastos',
        description: 'Lee con IA una factura en PDF o foto y la registra tras revisarla.',
        implemented: true,
        endpoints: ['POST /companies/:id/gastos-extractor/extraer-ia', 'POST /companies/:id/gastos-extractor/confirmar'],
        requiredRoles: ['compras:write'],
      },
    ],
  },
  {
    title: 'Contabilidad',
    items: [
      {
        label: 'Movimientos',
        slug: 'movimientos',
        description: 'Apuntes de los asientos: cada cargo y abono de la contabilidad, con filtros y descarga.',
        implemented: true,
        endpoints: ['GET /companies/:id/informes-contables/apuntes'],
        // Mismo permiso que el libro diario. Los movimientos antiguos (a mano) se abren desde la propia pantalla.
        requiredRoles: ['contabilidad:read'],
      },
      {
        label: 'Plan contable',
        slug: 'plan-contable',
        description: 'Cuentas y subcuentas del PGC de la empresa.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/accounting/chart-of-accounts',
          'POST /companies/:id/accounting/chart-of-accounts',
        ],
        // Lleva el nombre de cada cliente y proveedor en su subcuenta: solo contabilidad.
        requiredRoles: ['contabilidad:read'],
      },
      {
        label: 'Motor contable',
        slug: 'motor-contable',
        description:
          'Generación automática de asientos a partir de documentos.',
        implemented: true,
        endpoints: [
          'POST /companies/:id/accounting/contabilizar/:invoiceId',
          'GET /companies/:id/accounting/journal-entries',
          'GET /companies/:id/accounting/journal-entries/:id',
          'POST /companies/:id/accounting/journal-entries/:id/approve',
        ],
        requiredRoles: ['contabilidad:read', 'contabilidad:write'],
      },
      {
        label: 'Informes contables',
        slug: 'informes',
        description: 'Balance, pérdidas y ganancias, sumas y saldos, mayor y diario de cualquier ejercicio, en PDF o Excel.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/informes-contables/balance',
          'GET /companies/:id/informes-contables/perdidas-ganancias',
          'GET /companies/:id/informes-contables/sumas-saldos',
          'GET /companies/:id/informes-contables/mayor',
          'GET /companies/:id/informes-contables/diario',
        ],
        requiredRoles: ['contabilidad:read'],
      },
      {
        label: 'Mayor de clientes y proveedores',
        slug: 'mayor-terceros',
        description: 'Saldo de cada cliente y proveedor según la contabilidad, con su detalle de movimientos.',
        implemented: true,
        endpoints: ['GET /companies/:id/informes-contables/terceros/:tipo', 'GET /companies/:id/informes-contables/terceros/:tipo/:id'],
        requiredRoles: ['contabilidad:read'],
      },
      {
        // Solo empresas españolas: el servidor no deja traer la contabilidad de otra gestoría a las demás.
        label: 'Traer la contabilidad de 2026',
        slug: 'contabilidad/arranque',
        soloEspana: true,
        description: 'Sube los ficheros de la gestoría (plan, sumas y saldos, diario, cartera, inmovilizado) y empieza 2027 con sus saldos.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/arranque/2027',
          'POST /companies/:id/arranque/2027/cargas',
          'POST /companies/:id/arranque/2027/cargas/:id/confirmar',
          'POST /companies/:id/arranque/2027/cargas/:id/aplicar',
          'DELETE /companies/:id/arranque/2027/cargas/:id',
        ],
        requiredRoles: ['contabilidad:read'],
      },
      {
        label: 'Inmovilizado',
        slug: 'contabilidad/inmovilizado',
        description: 'Bienes de la empresa, su amortización mes a mes y el valor que les queda.',
        implemented: true,
        endpoints: ['GET /companies/:id/inmovilizado', 'POST /companies/:id/inmovilizado', 'POST /companies/:id/inmovilizado/dotaciones'],
        requiredRoles: ['contabilidad:read'],
      },
      {
        label: 'Puesta en marcha',
        slug: 'contabilidad/puesta-en-marcha',
        description: 'Importar el balance de apertura, el diario del año y los saldos de ejercicios anteriores desde otro programa.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/puesta-en-marcha',
          'POST /companies/:id/puesta-en-marcha/apertura',
          'POST /companies/:id/puesta-en-marcha/diario',
          'POST /companies/:id/puesta-en-marcha/comparativo',
        ],
        requiredRoles: ['contabilidad:write'],
      },
      {
        label: 'Cierre y traspaso de saldos',
        slug: 'contabilidad/cierre-ejercicio',
        description: 'Regularización, cierre del ejercicio y apertura del siguiente.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/periodos/cierre',
          'POST /companies/:id/periodos/cierre',
          'DELETE /companies/:id/periodos/cierre',
        ],
        requiredRoles: ['contabilidad:read', 'contabilidad:write'],
      },
      {
        label: 'Archivo de cierres',
        slug: 'cierre-contable',
        description: 'Documentos de cada ejercicio: balance, cuenta de resultados y memoria.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/accounting/closures',
          'POST /companies/:id/accounting/closures/:ejercicio/upload',
          'GET /companies/:id/accounting/closures/:ejercicio/files/:archivoId/descargar',
        ],
        requiredRoles: ['contabilidad:write'],
      },
    ],
  },
  {
    title: 'Tesorería',
    items: [
      {
        label: 'Resumen',
        slug: 'tesoreria',
        description: 'Visión general de la posición de tesorería.',
        implemented: true,
        endpoints: ['GET /companies/:id/treasury/bank-accounts'],
        requiredRoles: ['tesoreria:read', 'tesoreria:write'],
      },
      {
        label: 'Cuentas bancarias',
        slug: 'tesoreria/cuentas',
        description: 'Gestión de cuentas bancarias de la empresa.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/treasury/bank-accounts',
          'POST /companies/:id/treasury/bank-accounts',
          'GET /companies/:id/treasury/bank-accounts/:accountId',
        ],
        requiredRoles: ['tesoreria:read', 'tesoreria:write'],
      },
      {
        label: 'Cobros y pagos',
        slug: 'tesoreria/movimientos',
        description: 'Movimientos del banco con su categoría de tesorería.',
        implemented: true,
        endpoints: ['GET /companies/:id/treasury/movimientos', 'PUT /companies/:id/treasury/movimientos/:id/categoria'],
        requiredRoles: ['tesoreria:read', 'tesoreria:write'],
      },
      {
        label: 'Categorías',
        slug: 'tesoreria/categorias',
        description: 'Categorías analíticas de cobros y pagos.',
        implemented: true,
        endpoints: ['GET /companies/:id/treasury/categorias'],
        requiredRoles: ['tesoreria:read', 'tesoreria:write'],
      },
      {
        label: 'Extractos',
        slug: 'tesoreria/extractos',
        description: 'Importación de extractos bancarios (Excel o CSV).',
        implemented: true,
        endpoints: [
          'POST /companies/:id/treasury/bank-accounts/:accountId/statements',
          'GET /companies/:id/treasury/bank-accounts/:accountId/movements',
        ],
        // Solo sirve para subir: a quien solo consulta no se le ofrece (bloque 7, A2).
        requiredRoles: ['tesoreria:write'],
      },
      {
        label: 'Conciliación',
        slug: 'tesoreria/conciliacion',
        description: 'Cruce de movimientos bancarios con facturas y asientos.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/treasury/bank-accounts/:accountId/movements',
          'POST /companies/:id/treasury/movements/:movementId/reconcile',
          'DELETE /companies/:id/treasury/movements/:movementId/reconcile',
        ],
        requiredRoles: ['tesoreria:read', 'tesoreria:write'],
      },
    ],
  },
  {
    title: 'Fiscalidad',
    items: [
      {
        label: 'Modelos Fiscales',
        slug: 'fiscal',
        // Modelos de la AEAT: el servidor los rechaza (400) si la empresa no esta en Espana.
        soloEspana: true,
        description: 'Gestión centralizada de declaraciones fiscales (IVA, Retenciones, IS).',
        implemented: true,
        endpoints: [
          'GET /companies/:id/tax-models',
          'GET /companies/:id/tax-models/303',
          'GET /companies/:id/tax-models/111',
          'GET /companies/:id/impuestos/borradores/:modelo',
          'GET /companies/:id/tax-models/115',
          'GET /companies/:id/tax-models/180',
          'GET /companies/:id/tax-models/349',
          'GET /companies/:id/tax-models/202',
          'GET /companies/:id/tax-models/:codigo/declaraciones',
          'POST /companies/:id/tax-models/:codigo/presentado',
        ],
        requiredRoles: ['impuestos:read', 'impuestos:write'],
        subItems: [
          {
            label: 'Estado Fiscal',
            slug: 'fiscal/estado',
            description: 'Visión global de modelos y próximos vencimientos',
          },
          {
            label: 'Modelo 303 - IVA',
            slug: 'fiscal/modelo-303',
            description: 'IVA repercutido y soportado trimestral',
          },
          {
            label: 'Modelo 111 - Retenciones',
            slug: 'fiscal/modelo-111',
            description: 'Retenciones e ingresos a cuenta',
          },
          {
            label: 'Modelo 200 - Impuesto de Sociedades',
            slug: 'fiscal/modelo-200',
            description: 'Impuesto sobre Sociedades anual',
          },
          {
            label: 'Modelo 347 - Operaciones con Terceros',
            slug: 'fiscal/modelo-347',
            description: 'Clientes y proveedores de más de 3.005,06 € en el año',
          },
          {
            label: 'Modelo 115 - Arrendamientos',
            slug: 'fiscal/modelo-115',
            description: 'Retenciones IRPF sobre arrendamientos',
          },
          {
            label: 'Modelo 390 - Resumen Anual IVA',
            slug: 'fiscal/modelo-390',
            description: 'Consolidación anual de trimestres (303)',
          },
          {
            label: 'Modelo 190 - Resumen Anual Retenciones',
            slug: 'fiscal/modelo-190',
            description: 'Consolidación anual de trimestres (111)',
          },
          {
            label: 'Modelo 180 - Resumen Anual Alquileres',
            slug: 'fiscal/modelo-180',
            description: 'Resumen anual del 115 por arrendador y local',
          },
          {
            label: 'Modelo 349 - Operaciones Intracomunitarias',
            slug: 'fiscal/modelo-349',
            description: 'Ventas y compras con empresas de la UE',
          },
          {
            label: 'Modelo 202 - Pagos Fraccionados de Sociedades',
            slug: 'fiscal/modelo-202',
            description: 'Abril, octubre y diciembre',
          },
        ],
      },
      {
        label: 'Registro Mercantil',
        slug: 'registro-mercantil',
        // Libros y cuentas anuales del Registro Mercantil español.
        soloEspana: true,
        description: 'Libros oficiales y cuentas anuales para depósito.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/fiscal-years',
          'POST /fiscal-years/:fyId/books/generate',
          'POST /fiscal-years/:fyId/legalization-package',
          'POST /fiscal-years/:fyId/annual-accounts/generate',
        ],
        requiredRoles: ['contabilidad:read', 'contabilidad:write'],
      },
    ],
  },
  {
    // Datos salariales y personales de los trabajadores: solo admin y contable.
    title: 'Nóminas',
    items: [
      {
        label: 'Nóminas del mes',
        slug: 'nominas',
        soloEspana: true,
        description: 'Nóminas por trabajador: contabilizar (un asiento por trabajador), pagar líquidos y seguros sociales, PDF de la gestoría.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/nominas/periodos/:ejercicio/:mes',
          'POST /companies/:id/nominas/periodos/:ejercicio/:mes/contabilizar',
          'POST /companies/:id/nominas/periodos/:ejercicio/:mes/pago',
          'GET /companies/:id/nominas/seguros-sociales/:ejercicio/:mes',
        ],
        requiredRoles: ['nominas:read'],
      },
      {
        label: 'Importar Excel',
        slug: 'nominas/importar',
        soloEspana: true,
        description: 'El Excel de nóminas de la gestoría, con mapeo de columnas y cuadre por trabajador.',
        implemented: true,
        endpoints: ['POST /companies/:id/nominas/importar/vista-previa', 'POST /companies/:id/nominas/importar'],
        requiredRoles: ['nominas:write'],
      },
      {
        label: 'Empleados',
        slug: 'nominas/empleados',
        soloEspana: true,
        description: 'Alta, edición y baja de los trabajadores.',
        implemented: true,
        endpoints: ['GET /companies/:id/empleados', 'POST /companies/:id/empleados', 'PUT /companies/:id/empleados/:id'],
        requiredRoles: ['nominas:read'],
      },
      {
        label: 'Coste de personal',
        slug: 'nominas/coste',
        soloEspana: true,
        description: 'Coste de la plantilla por mes o por trabajador, descargable en Excel.',
        implemented: true,
        endpoints: ['GET /companies/:id/nominas/informes/coste'],
        requiredRoles: ['nominas:read'],
      },
    ],
  },
  {
    title: 'Más',
    items: [
      {
        label: 'Datos de la empresa',
        slug: 'empresa',
        description: 'Datos fiscales, contacto, Registro Mercantil y logo que salen en las facturas.',
        implemented: true,
        endpoints: ['GET /companies/:id/legal-config', 'PUT /companies/:id/legal-config'],
      },
      {
        label: 'Asistente Carmen',
        slug: 'carmen',
        description: 'Pregunta por tus datos y tus dudas contables y fiscales.',
        implemented: true,
        endpoints: [
          'POST /companies/:id/chat-assistant',
          'GET /companies/:id/chat-assistant/sesiones',
          'GET /companies/:id/chat-assistant/:sessionId/messages',
          'DELETE /companies/:id/chat-assistant/:sessionId',
        ],
      },
      {
        label: 'Archivo',
        slug: 'archivo',
        description: 'Gestión centralizada de documentos y archivos de la empresa.',
        implemented: true,
        endpoints: ['GET /companies/:id/archivo', 'POST /companies/:id/archivo'],
        // Sus lecturas piden contabilidad:read: sin el, la pantalla daria 403.
        requiredRoles: ['contabilidad:read'],
      },
      {
        // Sin requiredRoles: la portada la ve cualquiera con acceso a la empresa;
        // cada bloque se ve o se edita segun los permisos de su area.
        label: 'Configuración',
        slug: 'configuracion',
        description: 'Ejercicios, series, facturación, impuestos y accesos.',
        implemented: true,
        endpoints: [
          'GET /companies/:id/fiscal-years',
          'GET /companies/:id/series',
          'GET /companies/:id/ajustes-facturacion',
          'GET /companies/:id/ajustes-fiscales',
        ],
      },
    ],
  },
  {
    // Solo el administrador global (modo administrador de la plataforma).
    title: 'Administración',
    items: [
      {
        label: 'Empresas y usuarios',
        slug: 'admin',
        description: 'Todas las empresas y usuarios de la plataforma: altas, accesos, perfiles y permisos.',
        implemented: true,
        endpoints: [
          'GET /admin/empresas',
          'POST /admin/empresas',
          'PATCH /admin/empresas/:id',
          'GET /admin/usuarios',
          'POST /admin/usuarios',
          'PATCH /admin/usuarios/:userId',
          'GET /admin/permisos/catalogo',
          'PUT /admin/usuarios/:userId/empresas/:companyId',
          'DELETE /admin/usuarios/:userId/empresas/:companyId',
        ],
        requiredRoles: ['admin:global'],
      },
    ],
  },
];

export function findNavItem(slug: string): NavItem | undefined {
  for (const group of NAV_GROUPS) {
    const item = group.items.find((i) => i.slug === slug);
    if (item) return item;
  }
  return undefined;
}

/** Rutas de las entradas soloEspana (/dashboard/fiscal, /dashboard/nominas): sus subpantallas cuelgan de ellas. */
const RUTAS_SOLO_ESPANA = NAV_GROUPS.flatMap((g) => g.items)
  .filter((i) => i.soloEspana)
  .map((i) => `/dashboard/${i.slug}`);

/**
 * ¿El enlace lleva a una pantalla que solo tienen las empresas establecidas en
 * España (modelos de la AEAT, nóminas)? Para no ofrecerlo a las demás, como hace
 * el menú.
 */
export function esRutaSoloEspana(href: string): boolean {
  const ruta = href.split(/[?#]/)[0].replace(/\/+$/, '');
  return RUTAS_SOLO_ESPANA.some((r) => ruta === r || ruta.startsWith(`${r}/`));
}

/**
 * Pantallas retiradas: la Bandeja OCR de iLovePDF (todo /dashboard/ocr, con su
 * Analytics) se quitó de la web y del servidor (SOB-04). Carmen no enlaza a
 * ella aunque una respuesta antigua la nombre. El lector de gastos
 * (/dashboard/compras/lector-gastos) es el que registra la factura.
 */
export function esRutaDesactivada(href: string): boolean {
  const ruta = href.split(/[?#]/)[0].replace(/\/+$/, '');
  const retirada = '/dashboard/ocr';
  return ruta === retirada || ruta.startsWith(`${retirada}/`);
}
