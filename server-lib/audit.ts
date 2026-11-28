// Historial de auditoría: quién cambió qué, cuándo y por qué.
export interface AuditEntry {
  id: string;
  fecha: string; // ISO, hora del servidor
  usuarioId: string;
  usuarioNombre: string;
  usuarioRol: string;
  accion: "crear" | "modificar" | "eliminar" | "resolver" | "cerrar";
  entidad: "fichaje" | "parte" | "usuario" | "solicitud" | "catalogo" | "sistema";
  registroId: string;
  antes?: any;
  despues?: any;
  motivo?: string;
}

const SECRET_KEYS = new Set(["password", "passwordHash", "token"]);
const MAX_STR = 500;
const MAX_ARR = 50;

export function sanitizeForAudit(value: any, depth = 0): any {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === "string") return value.length > MAX_STR ? value.slice(0, MAX_STR) + "…[truncado]" : value;
  if (typeof value !== "object") return value;
  if (depth > 4) return "[…]";
  if (Array.isArray(value)) return value.slice(0, MAX_ARR).map((v) => sanitizeForAudit(v, depth + 1));
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (SECRET_KEYS.has(k)) continue;
    out[k] = sanitizeForAudit(v, depth + 1);
  }
  return out;
}

const IGNORED_DIFF_KEYS = new Set(["updatedAt", "password", "passwordHash"]);

export function changedFields(before: Record<string, any> | null | undefined, after: Record<string, any> | null | undefined) {
  const b = before || {};
  const a = after || {};
  const antes: Record<string, any> = {};
  const despues: Record<string, any> = {};
  const keys = new Set([...Object.keys(b), ...Object.keys(a)]);
  for (const k of keys) {
    if (IGNORED_DIFF_KEYS.has(k)) continue;
    if (JSON.stringify(b[k]) !== JSON.stringify(a[k])) {
      antes[k] = sanitizeForAudit(b[k]);
      despues[k] = sanitizeForAudit(a[k]);
    }
  }
  return { antes, despues, changed: Object.keys(antes).length > 0 };
}

export function buildAuditEntry(
  p: {
    user: { id: string; name: string; role: string };
    accion: AuditEntry["accion"];
    entidad: AuditEntry["entidad"];
    registroId: string;
    antes?: any;
    despues?: any;
    motivo?: string;
  },
  now: Date,
  id: string
): AuditEntry {
  const entry: AuditEntry = {
    id,
    fecha: now.toISOString(),
    usuarioId: p.user.id,
    usuarioNombre: p.user.name,
    usuarioRol: p.user.role,
    accion: p.accion,
    entidad: p.entidad,
    registroId: p.registroId
  };
  if (p.antes !== undefined) entry.antes = p.antes;
  if (p.despues !== undefined) entry.despues = p.despues;
  if (p.motivo && p.motivo.trim()) entry.motivo = p.motivo.trim().slice(0, 500);
  return entry;
}
