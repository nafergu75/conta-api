const TOKEN_KEY = 'conta_token';
const USER_KEY = 'conta_user';

export interface EmpresaSesion {
  companyId: string;
  codigo?: string | null;
  nombre: string;
}

export interface SessionUser {
  email: string;
  roles: string[];
  /** Empresas del usuario, tal como las devuelve el login del backend. */
  companies?: string[];
  /** Las mismas, con su nombre (para el selector de empresa). */
  empresas?: EmpresaSesion[];
  /** Empresa con la que se trabaja ahora. Sin ella, la primera. */
  empresaActiva?: string;
  /**
   * Permisos efectivos que devuelve el login ('contabilidad:read', '*'...).
   * `roles` son nombres de rol ('contable'), no sirven para filtrar el menu.
   */
  permisos?: string[];
  /** Permisos en cada empresa: un contable puede ser solo lectura en otra. */
  permisosPorEmpresa?: Record<string, string[]>;
  /** Roles en cada empresa ('contable', 'solo_lectura'...), para mostrarlos. */
  rolesPorEmpresa?: Record<string, string[]>;
  /** Administrador de la plataforma: ve y gestiona todas las empresas. */
  esAdminGlobal?: boolean;
  /** Empresas en las que el acceso tiene permisos a medida (no los de su perfil). */
  personalizadoPorEmpresa?: Record<string, boolean>;
  /**
   * La contrasena la puso un administrador (alta o restablecimiento): hasta
   * que ponga una suya, el servidor solo le deja ver /auth/me y cambiarla.
   */
  debeCambiarContrasena?: boolean;
}

/** Pantalla en la que se pone una contrasena propia (obligatoria con la provisional). */
export const RUTA_CAMBIAR_CONTRASENA = '/cambiar-contrasena';

/** Areas de permisos de un acceso (GET /admin/permisos/catalogo). */
export type Area = 'ventas' | 'compras' | 'contabilidad' | 'tesoreria' | 'impuestos' | 'nominas';
/** Nivel en un area: "Modificar" incluye "Ver". */
export type Nivel = 'ninguno' | 'ver' | 'modificar';
export type Areas = Record<Area, Nivel>;

/** Respuesta de GET /admin/permisos/catalogo. */
export interface CatalogoPermisos {
  areas: Array<{ clave: Area; nombre: string; descripcion: string }>;
  niveles: Nivel[];
  perfiles: Array<{ rol: string; nombre: string; todo: boolean; areas: Areas | null; descripcion?: string }>;
}

const ULTIMA_EMPRESA = (email: string) => `conta_empresa_${email}`;

/**
 * Empresa de ESTA pestaña. La empresa activa vive en localStorage, que comparten
 * todas las pestañas: sin esto, cambiar de empresa en una hacia que la otra
 * siguiera ensenando la empresa A pero guardara en la B. Cada pestaña se queda
 * con la empresa con la que cargo hasta que cambia ella misma (cambiarEmpresa) o
 * recarga, entra o sale. Vive en memoria: cada carga completa de la pagina vuelve a leerla.
 */
let empresaDeLaPestana: string | null = null;

export function saveSession(token: string, user: SessionUser) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  // Nueva sesion (otro usuario, quiza): la pestaña toma su empresa.
  empresaDeLaPestana = user.empresaActiva ?? null;
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getUser(): SessionUser | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Empresa activa: la elegida en el selector o, si no, la primera de la sesion.
 * Sesiones antiguas (guardadas antes de que el login devolviera las empresas)
 * caen en '1', la empresa demo.
 */
export function getCompanyId(): string {
  if (empresaDeLaPestana) return empresaDeLaPestana;
  const u = getUser();
  const id = u?.empresaActiva ?? u?.companies?.[0];
  // Se fija la primera vez que se pide, y solo con sesion: sin ella se cae en
  // la demo, pero no se fija (el login todavia la va a elegir).
  if (id && typeof window !== 'undefined') empresaDeLaPestana = id;
  return id ?? '1';
}

/**
 * Empresa con la que empezar al entrar: la ultima que uso esa persona en este
 * navegador, si todavia tiene acceso; si no, la primera.
 */
export function empresaInicial(email: string, empresas: string[], esAdminGlobal = false): string | undefined {
  try {
    const ultima = localStorage.getItem(ULTIMA_EMPRESA(email));
    if (ultima && (esAdminGlobal || empresas.includes(ultima))) return ultima;
  } catch {
    // Sin localStorage (modo privado estricto): la primera.
  }
  return empresas[0];
}

/**
 * Cambia la empresa activa. Quien llama recarga la pagina despues (y solo
 * entonces la toma esta pestaña): cada pantalla lee la empresa al cargar.
 */
export function cambiarEmpresa(companyId: string, nombre?: string) {
  const u = getUser();
  if (!u) return;
  const empresas = u.empresas ?? [];
  if (nombre && !empresas.some((e) => e.companyId === companyId)) empresas.push({ companyId, nombre });
  // La pestaña NO se fija aqui: quien llama recarga, y hasta que la pagina se
  // descarga, lo que siga en marcha debe ir a la empresa que hay en pantalla.
  localStorage.setItem(USER_KEY, JSON.stringify({ ...u, empresas, empresaActiva: companyId }));
  try {
    localStorage.setItem(ULTIMA_EMPRESA(u.email), companyId);
  } catch {
    // Solo se pierde recordar la ultima empresa.
  }
}

/** Permisos en la empresa activa (el admin global, todos). */
export function permisosActivos(user: SessionUser | null): string[] {
  if (!user) return [];
  if (user.esAdminGlobal) return ['*'];
  const activa = getCompanyId();
  return (activa && user.permisosPorEmpresa?.[activa]) || user.permisos || user.roles || [];
}

/**
 * true si el usuario tiene al menos uno de los permisos pedidos. Misma regla que
 * el backend (rbac.service): '*' lo cubre todo y 'recurso:*' cubre 'recurso:read'.
 * Sin requisitos, accesible a todos.
 *
 * Excepcion, igual que authorize en el backend: 'admin:global' es SOLO del
 * administrador de la plataforma. El comodin '*' del rol 'admin' de una
 * empresa no lo cubre (si no, veria el menu de Administracion y le daria 403).
 */
export function tieneAlgunPermiso(user: SessionUser | null, requeridos?: string[]): boolean {
  if (!requeridos || requeridos.length === 0) return true;
  // Los de la empresa activa: se puede ser contable en una y solo lectura en otra.
  const permisos = permisosActivos(user);
  return requeridos.some((p) => {
    if (p === 'admin:global') return user?.esAdminGlobal === true;
    if (permisos.includes('*') || permisos.includes(p)) return true;
    return permisos.includes(`${p.split(':')[0]}:*`);
  });
}

/** Roles que se pueden dar en una empresa (enum Role del backend), en castellano. */
export const ROLES_EMPRESA: Array<{ valor: string; etiqueta: string }> = [
  { valor: 'admin', etiqueta: 'Administrador' },
  { valor: 'contable', etiqueta: 'Contable' },
  { valor: 'ventas', etiqueta: 'Ventas' },
  { valor: 'solo_lectura', etiqueta: 'Solo lectura' },
];

/** Nombre en castellano de un rol ('solo_lectura' y 'solo-lectura' -> 'Solo lectura'). */
export function nombreRol(rol: string): string {
  const valor = rol.replace(/-/g, '_');
  return ROLES_EMPRESA.find((r) => r.valor === valor)?.etiqueta ?? rol;
}

/**
 * Que es el usuario en la empresa activa, para el pie del menu: "Administrador
 * global" o su rol ("Contable"...). null si no se sabe (sesion antigua sin
 * roles por empresa; el panel los refresca al entrar).
 */
export function rolEnEmpresaActiva(user: SessionUser | null): string | null {
  if (!user) return null;
  if (user.esAdminGlobal) return 'Administrador global';
  const activa = getCompanyId();
  const roles = activa ? user.rolesPorEmpresa?.[activa] : undefined;
  if (roles?.length) {
    const nombre = roles.map(nombreRol).join(' · ');
    return activa && user.personalizadoPorEmpresa?.[activa] ? `${nombre} · a medida` : nombre;
  }
  return null;
}

/**
 * «Cerrar sesión»: avisa al servidor para que el token deje de valer YA (si no,
 * seguiría sirviendo hasta caducar, por ejemplo a quien lo hubiera copiado) y
 * limpia este navegador. El aviso no se espera ni bloquea: sin red, la sesión
 * se cierra igual aquí. `keepalive` deja que la petición termine aunque la
 * página cambie a /login.
 */
export function cerrarSesion() {
  const token = getToken();
  if (token) {
    try {
      void fetch('/api/conta/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: '{}',
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      // Sin fetch o sin red: el cierre local sigue.
    }
  }
  clearSession();
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  empresaDeLaPestana = null;
}

/** Evento que avisa al menu de que la sesion guardada ha cambiado. */
export const EVENTO_SESION = 'conta:sesion-actualizada';

/**
 * Sustituye roles y permisos de la sesion guardada por los ACTUALES del
 * servidor (GET /auth/me), conservando la empresa activa. Asi una sesion
 * iniciada antes de un cambio de permisos no deja el menu a medias.
 */
export function actualizarPermisos(datos: {
  user: Pick<
    SessionUser,
    'roles' | 'companies' | 'permisos' | 'permisosPorEmpresa' | 'rolesPorEmpresa' | 'esAdminGlobal' | 'personalizadoPorEmpresa' | 'debeCambiarContrasena'
  > & { email?: string };
  empresas?: EmpresaSesion[];
}): void {
  const u = getUser();
  if (!u) return;
  const companies = datos.user.companies ?? u.companies ?? [];
  const esAdmin = datos.user.esAdminGlobal ?? u.esAdminGlobal;
  const valida = (id: string | null | undefined): id is string => !!id && (!!esAdmin || companies.includes(id));
  // De la pestaña: con la que cargo esta. Guardada: la ultima elegida en el
  // navegador; si ya no vale, mejor la de esta pestaña que la primera.
  const deLaPestana = empresaDeLaPestana ?? u.empresaActiva;
  const activa = valida(u.empresaActiva) ? u.empresaActiva : valida(deLaPestana) ? deLaPestana : companies[0];
  // Lista del servidor (solo empresas activas de las que es miembro). Al admin
  // global se le conserva la de esta pestaña aunque no sea miembro: si no, el
  // selector la ensenaria como «Elige una empresa».
  const delServidor = datos.empresas ?? u.empresas ?? [];
  const actual = u.empresas?.find((e) => e.companyId === deLaPestana);
  const empresas = esAdmin && actual && !delServidor.some((e) => e.companyId === actual.companyId) ? [...delServidor, actual] : delServidor;
  const nuevo: SessionUser = {
    ...u,
    roles: datos.user.roles ?? u.roles,
    companies,
    permisos: datos.user.permisos ?? u.permisos,
    permisosPorEmpresa: datos.user.permisosPorEmpresa ?? u.permisosPorEmpresa,
    rolesPorEmpresa: datos.user.rolesPorEmpresa ?? u.rolesPorEmpresa,
    esAdminGlobal: datos.user.esAdminGlobal ?? u.esAdminGlobal,
    personalizadoPorEmpresa: datos.user.personalizadoPorEmpresa ?? u.personalizadoPorEmpresa,
    debeCambiarContrasena: datos.user.debeCambiarContrasena ?? u.debeCambiarContrasena,
    empresas,
    empresaActiva: activa,
  };
  localStorage.setItem(USER_KEY, JSON.stringify(nuevo));
  if (deLaPestana && !valida(deLaPestana) && typeof window !== 'undefined' && window.location.pathname.startsWith('/dashboard')) {
    // Ya no tiene acceso a la empresa de esta pestaña (se la han quitado o la han
    // desactivado): carga completa, para que nada de lo que hay en pantalla se
    // quede mostrando ni guardando en la empresa anterior. La pestaña no se fija
    // antes: hasta que se descarga, sigue en la que se ve. Fuera de /dashboard
    // (cambiar la contraseña) basta con haber corregido la guardada.
    if (activa) {
      window.location.assign('/dashboard');
    } else {
      // No le queda ninguna empresa: al login, que se lo explica.
      clearSession();
      window.location.replace('/login?sinEmpresas=1');
    }
    return;
  }
  window.dispatchEvent(new Event(EVENTO_SESION));
}

/**
 * Marca en la sesion guardada que el servidor exige cambiar la contrasena
 * (403 CAMBIO_CONTRASENA_OBLIGATORIO). No borra la sesion: el token sigue
 * valiendo para /auth/me y /auth/cambiar-contrasena.
 */
export function marcarCambioObligatorio(): void {
  const u = getUser();
  if (!u || u.debeCambiarContrasena) return;
  localStorage.setItem(USER_KEY, JSON.stringify({ ...u, debeCambiarContrasena: true }));
}

/**
 * Tras POST /auth/cambiar-contrasena: guarda el token nuevo (los anteriores
 * dejan de valer) y los permisos que devuelve el servidor, sin la marca de
 * contrasena provisional y conservando la empresa activa.
 */
export function marcarContrasenaCambiada(
  token: string,
  datos: { user?: Partial<SessionUser> & { email?: string }; empresas?: EmpresaSesion[] },
): void {
  const u = getUser();
  const d = datos.user ?? {};
  const email = d.email ?? u?.email ?? '';
  const companies = d.companies ?? u?.companies ?? [];
  const esAdminGlobal = d.esAdminGlobal ?? u?.esAdminGlobal ?? false;
  // La de esta pestaña primero: la guardada puede ser de otra.
  const previa = empresaDeLaPestana ?? u?.empresaActiva;
  const activa = previa && (esAdminGlobal || companies.includes(previa)) ? previa : empresaInicial(email, companies, esAdminGlobal);
  saveSession(token, {
    ...(u ?? {}),
    email,
    roles: d.roles ?? u?.roles ?? [],
    companies,
    empresas: datos.empresas ?? u?.empresas,
    empresaActiva: activa,
    permisos: d.permisos ?? u?.permisos,
    permisosPorEmpresa: d.permisosPorEmpresa ?? u?.permisosPorEmpresa,
    rolesPorEmpresa: d.rolesPorEmpresa ?? u?.rolesPorEmpresa,
    personalizadoPorEmpresa: d.personalizadoPorEmpresa ?? u?.personalizadoPorEmpresa,
    esAdminGlobal,
    debeCambiarContrasena: false,
  });
  window.dispatchEvent(new Event(EVENTO_SESION));
}
