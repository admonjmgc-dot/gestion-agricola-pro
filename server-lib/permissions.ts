// Matriz de permisos por rol. Se aplica en el servidor a TODAS las peticiones de /api.
export type Role = "admin" | "operario" | "operario_maquinaria";

export const WORKER_ROLES: string[] = ["operario", "operario_maquinaria"];

export function isWorkerRole(role: string | undefined): boolean {
  return !!role && WORKER_ROLES.includes(role);
}

export interface Decision {
  allow: boolean;
  status: number;
  error?: string;
  isPublic?: boolean;
}

const CATALOGS = ["clientes", "fincas", "maquinaria", "aperos", "cultivos", "labores", "procedencias"];

const ALLOW: Decision = { allow: true, status: 200 };
const PUBLIC: Decision = { allow: true, status: 200, isPublic: true };

function normalize(apiPath: string): string[] {
  const clean = String(apiPath || "").split("?")[0].replace(/\/+$/, "");
  return clean.split("/").filter(Boolean).map((s) => s.toLowerCase());
}

export function authorizeRequest(method: string, apiPath: string, role: string | undefined): Decision {
  const m = String(method || "").toUpperCase();
  const seg = normalize(apiPath);
  const key = `${m} /${seg.join("/")}`;

  // Rutas públicas: solo el inicio de sesión (la ruta de Google verifica su propio token)
  if (key === "POST /auth/login" || key === "POST /auth/google" || key === "POST /auth/quick-login") return PUBLIC;

  if (!role) {
    return { allow: false, status: 401, error: "Sesión no válida o caducada. Vuelva a iniciar sesión." };
  }
  if (role === "admin") return ALLOW;

  if (!isWorkerRole(role)) {
    return { allow: false, status: 403, error: "Rol no reconocido." };
  }

  // ---- A partir de aquí: operario / operario_maquinaria ----
  const [head, second] = seg;
  const forbidden: Decision = { allow: false, status: 403, error: "No tiene permiso para realizar esta acción." };

  if (key === "GET /auth/me" || key === "POST /auth/change-password") return ALLOW;

  // Catálogos: solo lectura (para rellenar el parte)
  if (m === "GET" && seg.length === 1 && CATALOGS.includes(head)) return ALLOW;

  // Partes: ver los suyos (el servidor filtra) y crear. Nunca modificar ni borrar.
  if (head === "partes" && seg.length === 1 && (m === "GET" || m === "POST")) return ALLOW;

  // Fichajes: ver los suyos y fichar entrada/salida
  if (head === "fichajes") {
    if (m === "GET" && seg.length === 1) return ALLOW;
    if (m === "POST" && seg.length === 2 && (second === "entrada" || second === "salida")) return ALLOW;
    return forbidden;
  }

  // Solicitudes de corrección: pedir una y ver las suyas
  if (head === "solicitudes") {
    if ((m === "GET" || m === "POST") && seg.length === 1) return ALLOW;
    return forbidden;
  }

  return forbidden;
}
