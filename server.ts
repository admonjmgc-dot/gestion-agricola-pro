import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import type { 
  User, Cliente, Finca, Maquinaria, Apero, Cultivo, TrabajoAgricola, 
  ParteTrabajo, BackupSnapshot, EmailDispatchLog, ProcedenciaCliente 
} from "./src/types";
import crypto from "node:crypto";
import { stripSensitiveUserFields } from "./src/lib/passwordUtils";
import type { Fichaje } from "./src/types";
import {
  signToken, verifyToken, extractBearer, hashPasswordSecure, checkPassword, createLoginLimiter, verifyFirebaseIdToken
} from "./server-lib/security.ts";
import { authorizeRequest, isWorkerRole } from "./server-lib/permissions.ts";
import { registrarEntrada, registrarSalida, aplicarEdicionAdmin, nuevoFichajeManual } from "./server-lib/fichajes.ts";
import { crearSolicitud, resolverSolicitud } from "./server-lib/corrections.ts";
import type { SolicitudCorreccion } from "./server-lib/corrections.ts";
import { buildAuditEntry, changedFields, sanitizeForAudit } from "./server-lib/audit.ts";
import type { AuditEntry } from "./server-lib/audit.ts";
import { PERSISTED_COLLECTIONS, computeOps, markCommitted, createRemoteStore, withTimeout, stableStringify } from "./server-lib/persistence.ts";
import type { RemoteStore } from "./server-lib/persistence.ts";

const app = express();
app.set("trust proxy", true);
const PORT = 3000;

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Prevent aggressive caching on mobile browsers for API requests
app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

// ---------------------------------------------------------------------------
// 1) La base de datos en la nube tiene que estar cargada. 2) Todo cambio se escribe en Firestore ANTES de
//    responder: si no se pudo guardar, el usuario ve un error (nunca un falso "guardado").
// ---------------------------------------------------------------------------
app.use("/api", async (req, res, next) => {
  if (!persistenceReady) {
    try { await ensureLoaded(); } catch (e) { console.error("[DB] Reintento de carga fallido:", e); }
    if (!persistenceReady) {
      return res.status(503).json({
        error: "La base de datos en la nube no está disponible en este momento. No se ha guardado ningún cambio; inténtelo de nuevo en unos segundos."
      });
    }
  }
  const mutating = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method);
  if (mutating && !req.path.startsWith("/auth/")) {
    const origEnd = res.end.bind(res) as (...a: any[]) => any;
    (res as any).end = (...args: any[]) => {
      (res as any).end = origEnd;
      if (res.statusCode >= 400 || !dirty) return origEnd(...args);
      flushDirty().then(() => origEnd(...args)).catch((err) => {
        console.error("[DB] Error al persistir en Firestore:", err);
        try {
          res.statusCode = 500;
          res.removeHeader("Content-Length");
          res.setHeader("Content-Type", "application/json; charset=utf-8");
        } catch { /* cabeceras ya enviadas */ }
        origEnd(JSON.stringify({ error: "No se pudo guardar el cambio en la base de datos en la nube. Inténtelo de nuevo." }));
      });
      return res;
    };
  }
  next();
});

// ---------------------------------------------------------------------------
// Sesión y permisos: ninguna ruta de /api responde sin un token firmado válido (salvo el inicio de sesión),
// y cada rol solo accede a lo que le corresponde (server-lib/permissions.ts).
// ---------------------------------------------------------------------------
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.SESSION_SECRET) {
  console.warn("[SEGURIDAD] Falta SESSION_SECRET: las sesiones se cerrarán cada vez que el servidor se reinicie. Defínala en los Secretos del proyecto.");
}
const loginLimiter = createLoginLimiter({ maxFailures: 8, windowMs: 15 * 60 * 1000 });

app.use("/api", (req, res, next) => {
  const token = extractBearer(req.headers.authorization);
  const payload = token ? verifyToken(token, SESSION_SECRET) : null;
  let user: User | undefined;
  if (payload) {
    user = db.users.find((u) => u.id === payload.uid && u.active);
    if (user && user.role !== payload.role) user = undefined; // si cambió su rol, debe volver a entrar
  }
  const decision = authorizeRequest(req.method, req.path, user ? user.role : undefined);
  if (!decision.allow) return res.status(decision.status).json({ error: decision.error });
  (req as any).authUser = user;
  next();
});

const DATA_DIR = path.join(process.cwd(), "data");
const BACKUP_DIR = path.join(DATA_DIR, "backups");
const DB_FILE = path.join(DATA_DIR, "agro_db.json");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

interface DatabaseSchema {
  users: User[];
  clientes: Cliente[];
  fincas: Finca[];
  maquinaria: Maquinaria[];
  aperos: Apero[];
  cultivos: Cultivo[];
  labores: TrabajoAgricola[];
  partes: ParteTrabajo[];
  emails: EmailDispatchLog[];
  procedencias: ProcedenciaCliente[];
  fichajes: Fichaje[];
  solicitudes: SolicitudCorreccion[];
  auditoria: AuditEntry[];
  lastBackup: string;
}

const DEFAULT_USERS: User[] = [
  {
    id: "usr-admin",
    username: "admin",
    password: "admin123",
    name: "Administrador General",
    email: "admonjmgc@gmail.com",
    role: "admin",
    phone: "+34 600 123 456",
    active: true,
    specialty: "Gestión y Coordinación Técnica",
    licenseFito: true,
    createdAt: "2026-01-10T08:00:00.000Z",
    lastLogin: new Date().toISOString()
  },
  {
    id: "usr-1789712779952",
    username: "jesus.barrera",
    password: "agro123",
    name: "jesus barrera",
    email: "jesus.barrera@agrogestion.es",
    role: "operario",
    phone: "",
    active: true,
    specialty: "Tractorista y Maquinaria",
    licenseFito: true,
    createdAt: "2026-09-18T06:26:19.953Z",
    lastLogin: "2026-09-18T11:04:48.533Z"
  }
];

const DEFAULT_PROCEDENCIAS: ProcedenciaCliente[] = [
  { id: "proc-1", nombre: "Recomendación / Boca a boca", descripcion: "Recomendado por otro agricultor o cliente habitual", createdAt: "2026-01-01T00:00:00.000Z" },
  { id: "proc-2", nombre: "Cooperativa Agrícola", descripcion: "Derivado de la cooperativa local o comarcal", createdAt: "2026-01-01T00:00:00.000Z" },
  { id: "proc-3", nombre: "Feria del Campo / Evento", descripcion: "Captado en ferias agrícolas, demostraciones o eventos del sector", createdAt: "2026-01-01T00:00:00.000Z" },
  { id: "proc-4", nombre: "Comercial Propio / Visita", descripcion: "Prospección directa y visita técnica", createdAt: "2026-01-01T00:00:00.000Z" },
  { id: "proc-5", nombre: "Internet / Web / Redes", descripcion: "Búsqueda en Google, web o redes sociales", createdAt: "2026-01-01T00:00:00.000Z" },
  { id: "proc-6", nombre: "Cliente Histórico", descripcion: "Relación comercial continuada de campañas anteriores", createdAt: "2026-01-01T00:00:00.000Z" }
];

const DEFAULT_CLIENTES: Cliente[] = [];

const DEFAULT_CULTIVOS: Cultivo[] = [
  { id: "cul-1", nombre: "Olivo (Picual)", variedad: "Picual Intensivo", ciclo: "permanente", notas: "Marco 7x7" },
  { id: "cul-2", nombre: "Olivo (Arbequina)", variedad: "Arbequina Superintensivo", ciclo: "permanente", notas: "Riego por goteo" },
  { id: "cul-3", nombre: "Almendro", variedad: "Guara", ciclo: "permanente", notas: "Poda y recolección con paraguas" },
  { id: "cul-4", nombre: "Viñedo (Tempranillo)", variedad: "Tempranillo en espaldera", ciclo: "permanente", notas: "Deshojado y vendimia" },
  { id: "cul-5", nombre: "Trigo Duro", variedad: "Amílcar", ciclo: "anual", notas: "Secano / Regadío eventual" },
  { id: "cul-6", nombre: "Cebada", variedad: "Pewter", ciclo: "anual", notas: "Siembra directa" },
  { id: "cul-7", nombre: "Pistacho", variedad: "Kerman", ciclo: "permanente", notas: "Injerto sobre cornicabra" },
  { id: "cul-8", nombre: "Maíz Forrajero", variedad: "Pioneer 1570", ciclo: "anual", notas: "Regadío por pivot" }
];

const DEFAULT_FINCAS: Finca[] = [];

const DEFAULT_MAQUINARIA: Maquinaria[] = [];

const DEFAULT_APEROS: Apero[] = [];

const DEFAULT_LABORES: TrabajoAgricola[] = [
  {
    id: "lab-1",
    nombre: "Tratamiento Fitosanitario (Fungicida / Cobre)",
    categoria: "tratamiento",
    unidadHabitual: "hectareas",
    descripcion: "Aplicación fitosanitaria foliar con atomizador o barras"
  },
  {
    id: "lab-2",
    nombre: "Tratamiento Herbicida en Ruedos / Calles",
    categoria: "tratamiento",
    unidadHabitual: "hectareas",
    descripcion: "Control de malezas en línea de cultivo con campana"
  },
  {
    id: "lab-3",
    nombre: "Desbroce y Triturado de Restos de Poda",
    categoria: "preparacion",
    unidadHabitual: "hectareas",
    descripcion: "Triturado de leña fina y desbroce de cubierta vegetal"
  },
  {
    id: "lab-4",
    nombre: "Poda de Formación y Limpieza",
    categoria: "poda",
    unidadHabitual: "horas",
    descripcion: "Poda manual con tijera eléctrica o motosierra de pértiga"
  },
  {
    id: "lab-5",
    nombre: "Desvaretado y Eliminación de Chupones",
    categoria: "poda",
    unidadHabitual: "horas",
    descripcion: "Corte de brotes bajeros en el tronco principal"
  },
  {
    id: "lab-6",
    nombre: "Pase de Grada de Discos / Labor Superficial",
    categoria: "preparacion",
    unidadHabitual: "hectareas",
    descripcion: "Romper costra, desyerbar y alisar el terreno"
  },
  {
    id: "lab-7",
    nombre: "Subsolado Profundo / Descompactación",
    categoria: "preparacion",
    unidadHabitual: "hectareas",
    descripcion: "Rotura de suela de labor a 50-60 cm de profundidad"
  },
  {
    id: "lab-8",
    nombre: "Siembra Directa con Abonado Localizado",
    categoria: "siembra",
    unidadHabitual: "hectareas",
    descripcion: "Siembra neumática de cereal / leguminosa"
  },
  {
    id: "lab-9",
    nombre: "Abonado de Fondo / Enmienda Orgánica",
    categoria: "preparacion",
    unidadHabitual: "hectareas",
    descripcion: "Distribución de abono complejo o compost con esparcidor"
  },
  {
    id: "lab-10",
    nombre: "Revisión y Purga de Sectores de Riego",
    categoria: "riego",
    unidadHabitual: "horas",
    descripcion: "Comprobación de goteros, presiones y filtros de cabezal"
  },
  {
    id: "lab-11",
    nombre: "Rulada / Compactado de Cereal",
    categoria: "preparacion",
    unidadHabitual: "hectareas",
    descripcion: "Pase de rodillo liso para asentar suelo y enterrar piedras"
  },
  {
    id: "lab-12",
    nombre: "Cosecha y Transporte a Cooperativa",
    categoria: "cosecha",
    unidadHabitual: "hectareas",
    descripcion: "Siega con cosechadora y acarreo en bañera"
  }
];

// Production initial state: Partes start empty so user deletions and additions are authoritative
const DEFAULT_PARTES: ParteTrabajo[] = [];

const DEFAULT_EMAILS: EmailDispatchLog[] = [];

let db: DatabaseSchema = {
  users: [...DEFAULT_USERS],
  clientes: [...DEFAULT_CLIENTES],
  fincas: [...DEFAULT_FINCAS],
  maquinaria: [...DEFAULT_MAQUINARIA],
  aperos: [...DEFAULT_APEROS],
  cultivos: [...DEFAULT_CULTIVOS],
  labores: [...DEFAULT_LABORES],
  partes: [...DEFAULT_PARTES],
  emails: [...DEFAULT_EMAILS],
  procedencias: [...DEFAULT_PROCEDENCIAS],
  fichajes: [],
  solicitudes: [],
  auditoria: [],
  lastBackup: new Date().toISOString()
};

// ==========================================
// PERSISTENCIA DURADERA EN FIRESTORE (única fuente de verdad)
// El disco del servidor en la nube se borra al reiniciar: data/agro_db.json solo es copia local y semilla
// de la primera migración.
// ==========================================
let remoteStore: RemoteStore | null = null;
let persistenceReady = false;
let dirty = false;
let flushChain: Promise<void> = Promise.resolve();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let loadPromise: Promise<void> | null = null;
let persistedMetaSig = "";
const persistedState: Record<string, Map<string, string>> = {};

async function getStore(): Promise<RemoteStore> {
  if (remoteStore) return remoteStore;
  const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "firebase-applet-config.json"), "utf-8"));
  remoteStore = await createRemoteStore(cfg, process.env.FIREBASE_SERVICE_ACCOUNT);
  console.log(`[DB] Guardado en Firestore (modo ${remoteStore.mode}).`);
  return remoteStore;
}

async function doFlush(): Promise<void> {
  if (!dirty) return;
  dirty = false;
  try {
    const store = await getStore();
    const ops = computeOps((c) => (db as any)[c], persistedState);
    if (ops.length > 0) {
      await store.commit(ops);
      markCommitted(ops, persistedState);
    }
    const meta = { migrated: true, lastBackup: db.lastBackup || "" };
    const sig = JSON.stringify(meta);
    if (sig !== persistedMetaSig) {
      await store.writeMeta(meta);
      persistedMetaSig = sig;
    }
  } catch (err) {
    dirty = true;
    scheduleFlush(5000);
    throw err;
  }
}

function flushDirty(): Promise<void> {
  const run = flushChain.catch(() => {}).then(doFlush);
  flushChain = run;
  return run;
}

function scheduleFlush(delayMs: number) {
  if (flushTimer || !persistenceReady) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushDirty().catch((err) => console.error("[DB] Error en el guardado diferido:", err));
  }, delayMs);
}

function ensureLoaded(): Promise<void> {
  if (persistenceReady) return Promise.resolve();
  if (!loadPromise) loadPromise = loadDatabase().finally(() => { loadPromise = null; });
  return loadPromise;
}

// Las copias exportadas no llevan contraseñas: al restaurar se conservan las actuales de cada usuario
function keepCredentials(incoming: any, current: DatabaseSchema) {
  if (!incoming || !Array.isArray(incoming.users)) return;
  for (const u of incoming.users) {
    if (u.passwordHash || u.password) continue;
    const cur = current.users.find((c) => c.id === u.id);
    if (cur) {
      if (cur.passwordHash) u.passwordHash = cur.passwordHash;
      if (cur.password) u.password = cur.password;
    }
  }
}

function ensureSchema(target: DatabaseSchema) {
  const t: any = target;
  for (const c of PERSISTED_COLLECTIONS) {
    if (!Array.isArray(t[c])) t[c] = [];
  }
}

async function loadDatabase() {
  // 1) Leer Firestore. Si no se puede, NO se arranca con datos viejos del disco (así nunca se pisa la nube).
  let remote: { data: Record<string, any[]>; meta: any } | null = null;
  for (let attempt = 1; attempt <= 3 && !remote; attempt++) {
    try {
      const store = await getStore();
      const data = await withTimeout(store.readAll(PERSISTED_COLLECTIONS), 30000, "lectura de Firestore");
      const meta = await withTimeout(store.readMeta(), 30000, "lectura de Firestore");
      remote = { data, meta: meta || {} };
    } catch (e) {
      console.error(`[DB] No se pudo leer Firestore (intento ${attempt}/3):`, e);
      if (attempt < 3) await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  if (!remote) throw new Error("Firestore no disponible");
  const migrated = !!remote.meta.migrated;

  // 2) Archivo local: solo semilla de la primera migración (colecciones que aún no existen en la nube)
  let fileParsed: any = null;
  if (fs.existsSync(DB_FILE)) {
    try { fileParsed = JSON.parse(fs.readFileSync(DB_FILE, "utf-8")); } catch (e) { console.error("[DB] Archivo local ilegible:", e); }
  }
  const src: any = {};
  for (const c of PERSISTED_COLLECTIONS) {
    const r = remote.data[c] || [];
    if (r.length > 0 || migrated) src[c] = r;
    else if (fileParsed && Array.isArray(fileParsed[c])) src[c] = fileParsed[c];
  }
  if (Array.isArray(src.users) && src.users.length === 0) delete src.users; // sin usuarios => administrador por defecto
  src.lastBackup = remote.meta.lastBackup || (fileParsed && fileParsed.lastBackup) || undefined;
  const parsed: any = Object.keys(src).some((k) => k !== "lastBackup" && src[k] !== undefined) ? src : null;

  try {
    if (parsed) {

      let aperosList: Apero[] = Array.isArray(parsed.aperos)
        ? parsed.aperos
        : [...DEFAULT_APEROS];

      let maquinariaList: Maquinaria[] = [];
      const rawMaq: Maquinaria[] = Array.isArray(parsed.maquinaria)
        ? parsed.maquinaria
        : [...DEFAULT_MAQUINARIA];

      for (const m of rawMaq) {
        const isApero = (m.tipo as string) === "aperos" || (m.tipo as string) === "atomizador" || (m.tipo as string) === "remolque";
        if (isApero) {
          const already = aperosList.some(a => a.id === m.id || a.nombre.toLowerCase() === m.nombre.toLowerCase());
          if (!already) {
            aperosList.push({
              id: m.id.startsWith("ape-") ? m.id : `ape-${m.id}`,
              nombre: m.nombre,
              tipo: (m.tipo as string) === "atomizador" ? "atomizador" : ((m.tipo as string) === "remolque" ? "remolque" : "grada"),
              marcaModelo: m.marcaModelo || "",
              matricula: m.matricula || "Apero S/M",
              numeroSerie: "",
              estado: m.estado || "operativo",
              horasUso: m.horasUso || 0,
              createdAt: m.createdAt || new Date().toISOString()
            });
          }
        } else {
          maquinariaList.push(m);
        }
      }

      db = {
        users: parsed.users || DEFAULT_USERS,
        clientes: (parsed.clientes !== undefined ? parsed.clientes : DEFAULT_CLIENTES).map((c: any) => ({
          ...c,
          nif: c.nif || c.cif || "",
          domicilio: c.domicilio || c.direccion || "",
          codigoPostal: c.codigoPostal || "",
          localidad: c.localidad || "",
          provincia: c.provincia || "",
          procedencia: c.procedencia || "Cliente Histórico",
          fincasIds: Array.isArray(c.fincasIds) ? c.fincasIds : []
        })),
        fincas: parsed.fincas !== undefined ? parsed.fincas : DEFAULT_FINCAS,
        maquinaria: maquinariaList,
        aperos: aperosList,
        cultivos: parsed.cultivos !== undefined ? parsed.cultivos : DEFAULT_CULTIVOS,
        labores: parsed.labores !== undefined ? parsed.labores : DEFAULT_LABORES,
        partes: (parsed.partes !== undefined ? parsed.partes : DEFAULT_PARTES).map((p: any) => ({
          ...p,
          litrosGasoil: p.litrosGasoil !== undefined && p.litrosGasoil !== null ? Number(p.litrosGasoil) : null,
          maquinariaIds: Array.isArray(p.maquinariaIds) ? p.maquinariaIds : [],
          maquinariaNombres: Array.isArray(p.maquinariaNombres) ? p.maquinariaNombres : [],
          aperosIds: Array.isArray(p.aperosIds) ? p.aperosIds : [],
          aperosNombres: Array.isArray(p.aperosNombres) ? p.aperosNombres : []
        })),
        emails: parsed.emails || DEFAULT_EMAILS,
        procedencias: Array.isArray(parsed.procedencias)
          ? parsed.procedencias 
          : DEFAULT_PROCEDENCIAS,
        fichajes: [],
        solicitudes: [],
        auditoria: [],
        lastBackup: parsed.lastBackup || new Date().toISOString()
      };

      // Many-to-many reconciliation on server load without overwriting co-owners
      const clientFincasMap = new Map<string, Set<string>>();
      db.clientes.forEach(c => {
        clientFincasMap.set(c.id, new Set(Array.isArray(c.fincasIds) ? c.fincasIds : []));
      });
      db.fincas.forEach(f => {
        if (f.clienteId && clientFincasMap.has(f.clienteId)) {
          clientFincasMap.get(f.clienteId)!.add(f.id);
        }
        if (Array.isArray(f.clientesIds)) {
          f.clientesIds.forEach(cid => {
            if (cid && clientFincasMap.has(cid)) {
              clientFincasMap.get(cid)!.add(f.id);
            }
          });
        }
      });
      db.clientes.forEach(c => {
        c.fincasIds = Array.from(clientFincasMap.get(c.id) || []);
      });
      const clientNameMap = new Map<string, string>(db.clientes.map(c => [c.id, c.nombre]));
      db.fincas.forEach(f => {
        const ownerIds: string[] = [];
        for (const [clientId, fSet] of clientFincasMap.entries()) {
          if (fSet.has(f.id)) {
            ownerIds.push(clientId);
          }
        }
        f.clientesIds = ownerIds;
        f.clientesNombres = ownerIds.map(id => clientNameMap.get(id) || "").filter(Boolean);
        if (ownerIds.length > 0) {
          const primaryId = f.clienteId && ownerIds.includes(f.clienteId) ? f.clienteId : ownerIds[0];
          f.clienteId = primaryId;
          f.clienteNombre = clientNameMap.get(primaryId) || f.clienteNombre || "Sin cliente";
        } else {
          f.clienteId = "";
          f.clienteNombre = "Sin cliente";
        }
      });

      db.fichajes = Array.isArray(parsed.fichajes) ? parsed.fichajes : [];
      db.solicitudes = Array.isArray(parsed.solicitudes) ? parsed.solicitudes : [];
      db.auditoria = Array.isArray(parsed.auditoria) ? parsed.auditoria : [];
      console.log("[DB] Base de datos cargada desde Firestore y reconciliada en modo multi-cliente.");
    } else {
      console.log("[DB] Base de datos nueva: se inicializa con los valores por defecto.");
    }
    // Estado ya persistido = lo que había en la nube; el resto (migración / normalización) se escribe ahora.
    for (const c of PERSISTED_COLLECTIONS) {
      const m = new Map<string, string>();
      (remote.data[c] || []).forEach((r: any) => m.set(String(r.id), stableStringify(r)));
      persistedState[c] = m;
    }
    persistenceReady = true;
    dirty = true;
    await flushDirty().catch((e) => console.error("[DB] Primer guardado en la nube pendiente:", e));
  } catch (err) {
    console.error("[DB] Error al cargar la base de datos:", err);
    throw err;
  }
}

function saveDatabase() {
  dirty = true;
  // Copia local (solo caché: el disco del servidor en la nube se borra al reiniciar)
  try {
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf-8");
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.error("[DB] Error al guardar copia local:", err);
  }
  // Red de seguridad si el cambio no viene de una petición HTTP (la petición espera al guardado real)
  scheduleFlush(1500);
}

// Registra en el historial de auditoría un cambio hecho por el usuario autenticado
function recordAudit(
  req: express.Request,
  accion: AuditEntry["accion"],
  entidad: AuditEntry["entidad"],
  registroId: string,
  antes?: any,
  despues?: any,
  motivo?: string
) {
  const u = (req as any).authUser as User | undefined;
  if (!u) return;
  let a: any = antes;
  let d: any = despues;
  if (accion === "modificar" && antes && despues) {
    const c = changedFields(antes, despues);
    if (!c.changed) return;
    a = c.antes;
    d = c.despues;
  } else {
    a = antes !== undefined ? sanitizeForAudit(antes) : undefined;
    d = despues !== undefined ? sanitizeForAudit(despues) : undefined;
  }
  db.auditoria.unshift(
    buildAuditEntry(
      { user: { id: u.id, name: u.name, role: u.role }, accion, entidad, registroId, antes: a, despues: d, motivo },
      new Date(),
      `aud-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`
    )
  );
}

function createPeriodicSnapshot(type: 'automatico' | 'manual' = 'automatico'): BackupSnapshot {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `backup_agro_${type}_${timestamp}.json`;
  const filePath = path.join(BACKUP_DIR, filename);

  const snapshotContent = JSON.stringify(db, null, 2);
  fs.writeFileSync(filePath, snapshotContent, "utf-8");

  const totalRecords = db.partes.length + db.clientes.length + db.fincas.length + db.maquinaria.length + db.users.length;
  const sizeKb = Math.round(Buffer.byteLength(snapshotContent, 'utf-8') / 1024);

  db.lastBackup = new Date().toISOString();
  saveDatabase();

  return {
    id: filename,
    filename,
    timestamp: new Date().toISOString(),
    sizeKb,
    totalRecords,
    type
  };
}

// La base de datos se carga desde Firestore en startServer() (ensureLoaded)

// ==========================================
// API ROUTES
// ==========================================

// Auth Endpoints
const WORKER_SESSION_SECONDS = 30 * 24 * 3600; // los trabajadores no tienen que volver a entrar cada día
const ADMIN_SESSION_SECONDS = 12 * 3600;

function issueSession(user: User): string {
  return signToken({ uid: user.id, role: user.role }, SESSION_SECRET, user.role === "admin" ? ADMIN_SESSION_SECONDS : WORKER_SESSION_SECONDS);
}

app.post("/api/auth/login", async (req, res) => {
  const { username, password } = req.body || {};
  if (!username) {
    return res.status(400).json({ error: "Debe ingresar usuario o correo electrónico" });
  }

  const cleanIdentifier = String(username).trim().toLowerCase();
  const rawPassword = String(password || "");
  if (!rawPassword.trim()) {
    return res.status(400).json({ error: "Debe ingresar su contraseña." });
  }

  const limiterKey = `${req.ip}|${cleanIdentifier}`;
  if (loginLimiter.isBlocked(limiterKey)) {
    const minutes = Math.ceil(loginLimiter.retryAfterMs(limiterKey) / 60000);
    return res.status(429).json({ error: `Demasiados intentos fallidos. Espere ${minutes} minuto(s) antes de volver a intentarlo.` });
  }

  // Allow login by username OR by registered email
  const user = db.users.find((u) => {
    const matchUsername = u.username && u.username.toLowerCase() === cleanIdentifier;
    const matchEmail = u.email && u.email.toLowerCase() === cleanIdentifier;
    return matchUsername || matchEmail;
  });

  // Mismo mensaje si el usuario no existe o la contraseña falla (no se revela qué usuarios existen)
  const check = user ? await checkPassword(rawPassword, user.password, user.passwordHash) : { ok: false, needsUpgrade: false };
  if (!user || !check.ok) {
    loginLimiter.fail(limiterKey);
    return res.status(401).json({ error: "Usuario o contraseña incorrectos. Verifique sus credenciales con el administrador." });
  }

  if (!user.active) {
    return res.status(403).json({ error: "Este usuario ha sido desactivado por el administrador." });
  }

  loginLimiter.reset(limiterKey);
  if (check.needsUpgrade) {
    // Contraseña guardada en formato antiguo: se cambia a scrypt de forma transparente
    user.passwordHash = await hashPasswordSecure(rawPassword.trim());
    delete user.password;
  }
  user.lastLogin = new Date().toISOString();
  saveDatabase();

  res.json({ user: stripSensitiveUserFields(user), token: issueSession(user) });
});

// Quick login disabled for security: all users must authenticate with credentials
app.post("/api/auth/quick-login", (_req, res) => {
  return res.status(403).json({
    error: "Acceso rápido deshabilitado por seguridad. Utilice su usuario y contraseña."
  });
});

// Google Authentication for Administrator
let googleCertCache: { certs: Record<string, string>; exp: number } | null = null;
async function getGoogleCerts(): Promise<Record<string, string>> {
  if (googleCertCache && googleCertCache.exp > Date.now()) return googleCertCache.certs;
  const r = await fetch("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");
  const certs = (await r.json()) as Record<string, string>;
  const maxAge = /max-age=(\d+)/.exec(r.headers.get("cache-control") || "");
  googleCertCache = { certs, exp: Date.now() + (maxAge ? parseInt(maxAge[1], 10) : 3600) * 1000 };
  return certs;
}

app.post("/api/auth/google", async (req, res) => {
  // El correo NO se acepta tal cual lo manda el navegador: hay que presentar el ID token de Google/Firebase
  // y el servidor comprueba su firma. Sin eso, cualquiera podría hacerse pasar por el administrador.
  const { idToken, name } = req.body || {};
  if (!idToken) {
    return res.status(400).json({ error: "Debe proporcionar una cuenta de Google válida" });
  }
  const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "firebase-applet-config.json"), "utf-8"));
  let verified = null;
  try {
    verified = await verifyFirebaseIdToken(String(idToken), { projectId: cfg.projectId, getCerts: getGoogleCerts });
  } catch (e) {
    console.error("[AUTH] No se pudo verificar el token de Google:", e);
  }
  if (!verified) {
    return res.status(401).json({ error: "No se pudo verificar la cuenta de Google. Inténtelo de nuevo o use usuario y contraseña." });
  }
  const email = verified.email;
  const cleanEmail = String(email).trim().toLowerCase();

  // Check if this matches the administrator email or any registered admin
  let user = db.users.find((u) => u.email && u.email.toLowerCase() === cleanEmail);

  // If email is admonjmgc@gmail.com or matches admin
  if (!user && cleanEmail === "admonjmgc@gmail.com") {
    user = db.users.find((u) => u.role === "admin");
    if (user) {
      user.email = cleanEmail;
    }
  }

  // If still not found and email is admonjmgc@gmail.com, attach admin user
  if (!user && cleanEmail === "admonjmgc@gmail.com") {
    user = {
      id: "usr-admin",
      username: "admin",
      name: name || "Administrador General",
      email: cleanEmail,
      role: "admin",
      phone: "+34 600 123 456",
      active: true,
      specialty: "Gestión y Coordinación Técnica",
      licenseFito: true,
      createdAt: new Date().toISOString(),
      lastLogin: new Date().toISOString()
    };
    db.users.push(user);
  }

  if (!user) {
    return res.status(403).json({ 
      error: `La cuenta ${email} no está autorizada como administrador. Los operarios deben iniciar sesión con su nombre de usuario y contraseña.` 
    });
  }

  if (user.role !== "admin") {
    return res.status(403).json({ error: "El acceso con Google es solo para el administrador. Use su usuario y contraseña." });
  }

  if (!user.active) {
    return res.status(403).json({ error: "Este usuario ha sido desactivado por el administrador." });
  }

  user.lastLogin = new Date().toISOString();
  if (name && (!user.name || user.name === "Administrador General")) {
    user.name = name;
  }
  saveDatabase();

  res.json({ user: stripSensitiveUserFields(user), token: issueSession(user) });
});

app.get("/api/auth/me", (req, res) => {
  const user = (req as any).authUser as User | undefined;
  if (!user) return res.status(401).json({ error: "Sesión inválida" });
  res.json({ user: stripSensitiveUserFields(user) });
});

app.post("/api/auth/change-password", async (req, res) => {
  const user = (req as any).authUser as User | undefined;
  if (!user) return res.status(401).json({ error: "Sesión inválida" });
  const { currentPassword, newPassword } = req.body || {};
  const check = await checkPassword(String(currentPassword || ""), user.password, user.passwordHash);
  if (!check.ok) return res.status(400).json({ error: "La contraseña actual no es correcta." });
  const next = String(newPassword || "").trim();
  if (next.length < 8) return res.status(400).json({ error: "La nueva contraseña debe tener al menos 8 caracteres." });
  user.passwordHash = await hashPasswordSecure(next);
  delete user.password;
  user.updatedAt = new Date().toISOString();
  saveDatabase();
  res.json({ success: true, message: "Contraseña cambiada correctamente." });
});

// Users Management (Admin only) - NEVER expose password or passwordHash over API
app.get("/api/users", (_req, res) => {
  res.json(db.users.map((u) => stripSensitiveUserFields(u)));
});

app.post("/api/users", async (req, res) => {
  const { id, username, password, name, email, role, phone, specialty, licenseFito } = req.body;

  if (!username || !password || !String(password).trim() || !name) {
    return res.status(400).json({ error: "Nombre, usuario y contraseña son obligatorios" });
  }

  if (role === "admin") {
    return res.status(400).json({ error: "Solo existe un administrador principal; no se pueden crear más." });
  }
  const existing = db.users.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
  if (existing) {
    return res.status(400).json({ error: "El nombre de usuario ya está en uso. Elija otro." });
  }

  const passwordHash = await hashPasswordSecure(String(password).trim());
  const now = new Date().toISOString();
  const safeId = typeof id === "string" && /^[a-zA-Z0-9_-]{3,128}$/.test(id) ? id : `usr-${Date.now()}`;

  const newUser: User = {
    id: safeId,
    username: username.trim(),
    passwordHash,
    name: name.trim(),
    email: email ? email.trim() : `${username.trim()}@agrogestion.es`,
    role: role === "operario_maquinaria" ? "operario_maquinaria" : "operario",
    phone: phone || "",
    active: true,
    specialty: specialty || "Operario de campo",
    licenseFito: !!licenseFito,
    createdAt: now,
    updatedAt: now
  };

  db.users.push(newUser);
  recordAudit(req, "crear", "usuario", newUser.id, undefined, newUser);
  saveDatabase();
  res.status(201).json(stripSensitiveUserFields(newUser));
});

app.put("/api/users/:id", async (req, res) => {
  const { id } = req.params;
  const index = db.users.findIndex((u) => u.id === id);
  if (index === -1) {
    return res.status(404).json({ error: "Usuario no encontrado" });
  }

  const current = db.users[index];
  const {
    password: incomingPassword,
    passwordHash: _ignoredHash,
    id: _ignoredId,
    ...restBody
  } = req.body || {};

  const updated: User = {
    ...current,
    ...restBody,
    id: current.id,
    updatedAt: new Date().toISOString()
  };

  // Rol: solo valores válidos y un único administrador
  if (restBody.role !== undefined && restBody.role !== current.role) {
    if (current.role === "admin") {
      return res.status(400).json({ error: "No se puede cambiar el rol del administrador principal." });
    }
    if (restBody.role !== "operario" && restBody.role !== "operario_maquinaria") {
      return res.status(400).json({ error: "Rol no válido. Solo hay un administrador; el resto son operario u operario de maquinaria." });
    }
  }
  if (typeof restBody.username === "string") {
    updated.username = restBody.username.trim();
    const dup = db.users.find((u) => u.id !== id && u.username.toLowerCase() === updated.username.toLowerCase());
    if (dup) return res.status(400).json({ error: "El nombre de usuario ya está en uso. Elija otro." });
  }
  const me = (req as any).authUser as User | undefined;
  if (me && me.id === id && restBody.active === false) {
    return res.status(400).json({ error: "No puede desactivar su propia cuenta." });
  }

  if (typeof incomingPassword === "string" && incomingPassword.trim().length > 0) {
    updated.passwordHash = await hashPasswordSecure(incomingPassword.trim());
    delete updated.password;
  }

  db.users[index] = updated;
  recordAudit(req, "modificar", "usuario", id, current, updated, incomingPassword ? "Cambio de contraseña/datos" : undefined);
  saveDatabase();
  res.json(stripSensitiveUserFields(updated));
});

app.delete("/api/users/:id", (req, res) => {
  const { id } = req.params;
  if (id === "usr-admin") {
    return res.status(400).json({ error: "No se puede eliminar al administrador principal del sistema" });
  }

  const index = db.users.findIndex((u) => u.id === id);
  if (index === -1) {
    return res.status(404).json({ error: "Usuario no encontrado" });
  }

  // Soft safeguard: verify if user has work parts registered
  const partsCount = db.partes.filter(p => p.operarioId === id).length;
  if (partsCount > 0 && req.query.force !== "true") {
    return res.status(409).json({ 
      error: `Este operario tiene ${partsCount} partes de trabajo registrados. Para evitar inconsistencias, puede desactivarlo o confirmar eliminación forzada.` 
    });
  }

  const removedUser = db.users[index];
  db.users.splice(index, 1);
  recordAudit(req, "eliminar", "usuario", id, removedUser);
  saveDatabase();
  res.json({ success: true, message: "Usuario eliminado correctamente" });
});

// Procedencias Endpoints
app.get("/api/procedencias", (req, res) => {
  res.json(db.procedencias || []);
});

app.post("/api/procedencias", (req, res) => {
  const { nombre, descripcion } = req.body;
  if (!nombre || !nombre.trim()) {
    return res.status(400).json({ error: "El nombre de la procedencia es obligatorio" });
  }

  const existing = (db.procedencias || []).find(
    p => p.nombre.toLowerCase() === nombre.trim().toLowerCase()
  );
  if (existing) {
    return res.status(409).json({ error: "Ya existe una procedencia con este nombre" });
  }

  const newProc: ProcedenciaCliente = {
    id: `proc-${Date.now()}`,
    nombre: nombre.trim(),
    descripcion: descripcion?.trim() || "",
    createdAt: new Date().toISOString()
  };

  if (!db.procedencias) db.procedencias = [];
  db.procedencias.push(newProc);
  saveDatabase();
  res.status(201).json(newProc);
});

app.put("/api/procedencias/:id", (req, res) => {
  const { id } = req.params;
  if (!db.procedencias) db.procedencias = [];
  const index = db.procedencias.findIndex(p => p.id === id);
  if (index === -1) return res.status(404).json({ error: "Procedencia no encontrada" });

  const { nombre, descripcion } = req.body;
  const oldName = db.procedencias[index].nombre;
  const newName = nombre ? nombre.trim() : oldName;

  db.procedencias[index] = {
    ...db.procedencias[index],
    nombre: newName,
    descripcion: descripcion !== undefined ? descripcion.trim() : db.procedencias[index].descripcion
  };

  // If name changed, synchronize in clients
  if (oldName !== newName) {
    db.clientes.forEach(c => {
      if (c.procedencia === oldName) {
        c.procedencia = newName;
      }
    });
  }

  saveDatabase();
  res.json(db.procedencias[index]);
});

app.delete("/api/procedencias/:id", (req, res) => {
  const { id } = req.params;
  if (!db.procedencias) db.procedencias = [];
  const index = db.procedencias.findIndex(p => p.id === id);
  if (index === -1) {
    return res.json({ success: true, message: "Procedencia ya eliminada" });
  }

  const procName = db.procedencias[index].nombre;
  // Automatically disassociate from any clients so user is never blocked
  db.clientes.forEach(c => {
    if (c.procedencia === procName) {
      c.procedencia = "Sin procedencia";
    }
  });

  db.procedencias.splice(index, 1);
  saveDatabase();
  res.json({ success: true, message: "Procedencia eliminada correctamente" });
});

// Clientes Endpoints
app.get("/api/clientes", (req, res) => {
  const enriched = db.clientes.map(c => {
    const ownedFincas = db.fincas
      .filter(f => f.clienteId === c.id || (Array.isArray(f.clientesIds) && f.clientesIds.includes(c.id)))
      .map(f => f.id);
    const combinedIds = Array.from(new Set([...(c.fincasIds || []), ...ownedFincas]));
    return {
      ...c,
      fincasIds: combinedIds
    };
  });
  const viewer = (req as any).authUser as User | undefined;
  if (viewer && isWorkerRole(viewer.role)) {
    // Un operario solo necesita saber qué cliente es, no sus datos fiscales ni de contacto
    return res.json(enriched.map((c) => ({
      ...c, nif: "", cif: "", domicilio: "", direccion: "", codigoPostal: "", telefono: "", email: "", contacto: "", notas: ""
    })));
  }
  res.json(enriched);
});

app.post("/api/clientes", (req, res) => {
  const { 
    nombre, 
    nif, 
    cif, 
    domicilio, 
    direccion, 
    codigoPostal, 
    localidad, 
    provincia, 
    procedencia, 
    fincasIds, 
    telefono, 
    email, 
    contacto, 
    notas 
  } = req.body;

  if (!nombre || !nombre.trim()) {
    return res.status(400).json({ error: "El nombre o razón social del cliente es obligatorio" });
  }

  const newId = `cli-${Date.now()}`;
  const assignedFincas: string[] = Array.isArray(fincasIds) ? fincasIds : [];

  const newCliente: Cliente = {
    id: newId,
    nombre: nombre.trim(),
    nif: (nif || cif || "").trim(),
    cif: (cif || nif || "").trim(),
    domicilio: (domicilio || direccion || "").trim(),
    direccion: (domicilio || direccion || "").trim(),
    codigoPostal: (codigoPostal || "").trim(),
    localidad: (localidad || "").trim(),
    provincia: (provincia || "").trim(),
    procedencia: (procedencia || "").trim(),
    fincasIds: assignedFincas,
    telefono: (telefono || "").trim(),
    email: (email || "").trim(),
    contacto: (contacto || "").trim(),
    notas: (notas || "").trim(),
    createdAt: new Date().toISOString()
  };

  db.clientes.push(newCliente);

  // Additive many-to-many link: NEVER remove finca from existing owners!
  const affectedFincas: Finca[] = [];
  if (assignedFincas.length > 0) {
    const clientNameMap = new Map<string, string>(db.clientes.map(c => [c.id, c.nombre]));
    db.fincas.forEach(f => {
      if (assignedFincas.includes(f.id)) {
        const nextOwners = Array.from(new Set([
          ...(Array.isArray(f.clientesIds) ? f.clientesIds : []),
          ...(f.clienteId ? [f.clienteId] : []),
          newId
        ]));
        f.clientesIds = nextOwners;
        f.clientesNombres = nextOwners.map(cid => clientNameMap.get(cid) || "").filter(Boolean);
        if (!f.clienteId || f.clienteNombre === "Sin cliente") {
          f.clienteId = newId;
          f.clienteNombre = newCliente.nombre;
        }
        affectedFincas.push(f);
      }
    });
  }

  saveDatabase();
  res.status(201).json({
    ...newCliente,
    affectedFincas
  });
});

app.put("/api/clientes/:id", (req, res) => {
  const { id } = req.params;
  const index = db.clientes.findIndex((c) => c.id === id);
  if (index === -1) return res.status(404).json({ error: "Cliente no encontrado" });

  const { 
    nombre, 
    nif, 
    cif, 
    domicilio, 
    direccion, 
    codigoPostal, 
    localidad, 
    provincia, 
    procedencia, 
    fincasIds, 
    telefono, 
    email, 
    contacto, 
    notas 
  } = req.body;

  const current = db.clientes[index];
  const updatedCliente: Cliente = {
    ...current,
    nombre: nombre ? nombre.trim() : current.nombre,
    nif: nif !== undefined ? nif.trim() : (cif !== undefined ? cif.trim() : current.nif),
    cif: cif !== undefined ? cif.trim() : (nif !== undefined ? nif.trim() : current.cif),
    domicilio: domicilio !== undefined ? domicilio.trim() : (direccion !== undefined ? direccion.trim() : current.domicilio),
    direccion: domicilio !== undefined ? domicilio.trim() : (direccion !== undefined ? direccion.trim() : current.direccion),
    codigoPostal: codigoPostal !== undefined ? codigoPostal.trim() : current.codigoPostal,
    localidad: localidad !== undefined ? localidad.trim() : current.localidad,
    provincia: provincia !== undefined ? provincia.trim() : current.provincia,
    procedencia: procedencia !== undefined ? procedencia.trim() : current.procedencia,
    telefono: telefono !== undefined ? telefono.trim() : current.telefono,
    email: email !== undefined ? email.trim() : current.email,
    contacto: contacto !== undefined ? contacto.trim() : current.contacto,
    notas: notas !== undefined ? notas.trim() : current.notas,
    fincasIds: Array.isArray(fincasIds) ? fincasIds : current.fincasIds,
    id
  };

  db.clientes[index] = updatedCliente;

  // Synchronize fincas assignment (many-to-many preserving co-owners)
  const affectedFincas: Finca[] = [];
  const clientNameMap = new Map<string, string>(db.clientes.map(c => [c.id, c.nombre]));

  if (Array.isArray(fincasIds)) {
    db.fincas.forEach(f => {
      const hasThisClient = fincasIds.includes(f.id);
      const otherOwners = db.clientes
        .filter(c => c.id !== id && Array.isArray(c.fincasIds) && c.fincasIds.includes(f.id))
        .map(c => c.id);

      const wasLinked =
        f.clienteId === id ||
        (Array.isArray(f.clientesIds) && f.clientesIds.includes(id));

      if (hasThisClient) {
        const nextOwners = Array.from(new Set([...otherOwners, id]));
        f.clientesIds = nextOwners;
        f.clientesNombres = nextOwners.map(cid => clientNameMap.get(cid) || "").filter(Boolean);
        if (!f.clienteId || f.clienteNombre === "Sin cliente") {
          f.clienteId = id;
          f.clienteNombre = updatedCliente.nombre;
        } else if (f.clienteId === id) {
          f.clienteNombre = updatedCliente.nombre;
        }
        affectedFincas.push(f);
      } else if (wasLinked) {
        f.clientesIds = otherOwners;
        f.clientesNombres = otherOwners.map(cid => clientNameMap.get(cid) || "").filter(Boolean);
        if (otherOwners.length > 0) {
          const nextPrimary = otherOwners.includes(f.clienteId) ? f.clienteId : otherOwners[0];
          f.clienteId = nextPrimary;
          f.clienteNombre = clientNameMap.get(nextPrimary) || "Sin cliente";
        } else {
          f.clienteId = "";
          f.clienteNombre = "Sin cliente";
        }
        affectedFincas.push(f);
      }
    });
  } else if (nombre && nombre !== current.nombre) {
    db.fincas.forEach(f => {
      const owners = db.clientes
        .filter(c => Array.isArray(c.fincasIds) && c.fincasIds.includes(f.id))
        .map(c => c.id);
      if (f.clienteId === id || owners.includes(id)) {
        if (f.clienteId === id) {
          f.clienteNombre = updatedCliente.nombre;
        }
        if (Array.isArray(f.clientesIds)) {
          f.clientesNombres = f.clientesIds.map(cid => clientNameMap.get(cid) || "").filter(Boolean);
        }
        affectedFincas.push(f);
      }
    });
  }

  saveDatabase();
  res.json({
    ...updatedCliente,
    affectedFincas
  });
});

app.post("/api/clientes/:clienteId/link-finca/:fincaId", (req, res) => {
  const { clienteId, fincaId } = req.params;
  const cliente = db.clientes.find(c => c.id === clienteId);
  const finca = db.fincas.find(f => f.id === fincaId);
  if (!cliente) return res.status(404).json({ error: "Cliente no encontrado" });

  if (!Array.isArray(cliente.fincasIds)) cliente.fincasIds = [];
  if (!cliente.fincasIds.includes(fincaId)) {
    cliente.fincasIds.push(fincaId);
  }
  if (finca) {
    const clientNameMap = new Map<string, string>(db.clientes.map(c => [c.id, c.nombre]));
    const nextOwners = Array.from(new Set([
      ...(Array.isArray(finca.clientesIds) ? finca.clientesIds : []),
      ...(finca.clienteId ? [finca.clienteId] : []),
      cliente.id
    ]));
    finca.clientesIds = nextOwners;
    finca.clientesNombres = nextOwners.map(cid => clientNameMap.get(cid) || "").filter(Boolean);
    if (!finca.clienteId || finca.clienteNombre === "Sin cliente") {
      finca.clienteId = cliente.id;
      finca.clienteNombre = cliente.nombre;
    }
  }
  saveDatabase();
  res.json({ success: true, cliente, finca });
});

app.delete("/api/clientes/:id", (req, res) => {
  const { id } = req.params;
  const index = db.clientes.findIndex((c) => c.id === id);
  if (index === -1) return res.status(404).json({ error: "Cliente no encontrado" });

  const fincasCount = db.fincas.filter(
    f => f.clienteId === id || (Array.isArray(f.clientesIds) && f.clientesIds.includes(id))
  ).length;
  if (fincasCount > 0 && req.query.force !== "true") {
    return res.status(409).json({ 
      error: `No se puede borrar el cliente porque tiene ${fincasCount} finca(s) asociada(s). Reasigne o elimine las fincas primero, o confirme borrado forzado.` 
    });
  }

  db.clientes.splice(index, 1);
  const clientNameMap = new Map<string, string>(db.clientes.map(c => [c.id, c.nombre]));

  // Disassociate deleted client while preserving remaining co-owners
  db.fincas.forEach(f => {
    const remaining = (Array.isArray(f.clientesIds) ? f.clientesIds : []).filter(cid => cid !== id && clientNameMap.has(cid));
    f.clientesIds = remaining;
    f.clientesNombres = remaining.map(cid => clientNameMap.get(cid) || "").filter(Boolean);
    if (f.clienteId === id) {
      if (remaining.length > 0) {
        f.clienteId = remaining[0];
        f.clienteNombre = clientNameMap.get(remaining[0]) || "Sin cliente";
      } else {
        f.clienteId = "";
        f.clienteNombre = "Sin cliente";
      }
    }
  });

  saveDatabase();
  res.json({ success: true, message: "Cliente eliminado correctamente" });
});

app.post("/api/clientes/clear-demo", (req, res) => {
  const demoClientIds = new Set(["cli-1", "cli-2", "cli-3", "cli-4"]);
  const demoFincaIds = new Set(["fin-1", "fin-2", "fin-3", "fin-4"]);
  
  db.clientes = db.clientes.filter(c => !demoClientIds.has(c.id));
  db.fincas = db.fincas.filter(f => !demoClientIds.has(f.clienteId) && !demoFincaIds.has(f.id));
  
  saveDatabase();
  createPeriodicSnapshot('manual');
  res.json({ success: true, message: "Clientes y fincas de ejemplo eliminados con éxito" });
});

// Fincas Endpoints
app.get("/api/fincas", (_req, res) => {
  const clientNameMap = new Map<string, string>(db.clientes.map(c => [c.id, c.nombre]));
  const enrichedFincas = db.fincas.map(f => {
    const owners = db.clientes.filter(
      c =>
        (Array.isArray(c.fincasIds) && c.fincasIds.includes(f.id)) ||
        f.clienteId === c.id ||
        (Array.isArray(f.clientesIds) && f.clientesIds.includes(c.id))
    );
    const ownerIds = owners.map(o => o.id);
    const ownerNames = owners.map(o => o.nombre);
    const primaryId = f.clienteId && ownerIds.includes(f.clienteId) ? f.clienteId : (ownerIds[0] || "");
    const primaryName = primaryId ? (clientNameMap.get(primaryId) || f.clienteNombre || "Sin cliente") : "Sin cliente";

    return {
      ...f,
      clienteId: primaryId,
      clienteNombre: primaryName,
      clientesIds: ownerIds,
      clientesNombres: ownerNames
    };
  });
  res.json(enrichedFincas);
});

app.post("/api/fincas", (req, res) => {
  const { nombre, clienteId, clientesIds, poligono, parcela, superficieHa, localidad, cultivoPrincipalId, notas } = req.body;
  if (!nombre) {
    return res.status(400).json({ error: "El nombre de la finca es obligatorio" });
  }

  const targetOwnerIds: string[] = Array.from(new Set([
    ...(Array.isArray(clientesIds) ? clientesIds.filter(Boolean) : []),
    ...(clienteId ? [clienteId] : [])
  ]));
  const ownerClientes = db.clientes.filter(c => targetOwnerIds.includes(c.id));
  const primaryCliente = ownerClientes[0];
  const cultivo = db.cultivos.find(cu => cu.id === cultivoPrincipalId);

  const newFinca: Finca = {
    id: `fin-${Date.now()}`,
    nombre: nombre.trim(),
    clienteId: primaryCliente ? primaryCliente.id : "",
    clienteNombre: primaryCliente ? primaryCliente.nombre : "Sin cliente",
    clientesIds: ownerClientes.map(c => c.id),
    clientesNombres: ownerClientes.map(c => c.nombre),
    poligono: poligono || "",
    parcela: parcela || "",
    superficieHa: Number(superficieHa) || 0,
    localidad: localidad || "",
    cultivoPrincipalId: cultivoPrincipalId || "",
    cultivoPrincipalNombre: cultivo ? cultivo.nombre : "",
    notas: notas || "",
    createdAt: new Date().toISOString()
  };

  db.fincas.push(newFinca);

  // Add finca to every selected owner's fincasIds without touching other clients
  ownerClientes.forEach(c => {
    if (!Array.isArray(c.fincasIds)) c.fincasIds = [];
    if (!c.fincasIds.includes(newFinca.id)) {
      c.fincasIds.push(newFinca.id);
    }
  });

  saveDatabase();
  res.status(201).json({
    ...newFinca,
    affectedClientes: ownerClientes
  });
});

app.put("/api/fincas/:id", (req, res) => {
  const { id } = req.params;
  const index = db.fincas.findIndex((f) => f.id === id);
  if (index === -1) return res.status(404).json({ error: "Finca no encontrada" });

  const currentFinca = db.fincas[index];
  const previousOwnerIds = new Set<string>(
    db.clientes
      .filter(c => (Array.isArray(c.fincasIds) && c.fincasIds.includes(id)) || currentFinca.clienteId === c.id)
      .map(c => c.id)
  );

  let nextOwnerIds: string[];
  if (Array.isArray(req.body.clientesIds)) {
    nextOwnerIds = Array.from(new Set(req.body.clientesIds.filter((x: any) => typeof x === "string" && x.trim())));
  } else if (req.body.clienteId !== undefined) {
    if (req.body.clienteId) {
      nextOwnerIds = Array.from(new Set([...Array.from(previousOwnerIds), req.body.clienteId]));
    } else {
      nextOwnerIds = Array.from(previousOwnerIds).filter(cid => cid !== currentFinca.clienteId);
    }
  } else {
    nextOwnerIds = Array.from(previousOwnerIds);
  }

  const ownerClientes = db.clientes.filter(c => nextOwnerIds.includes(c.id));
  const primaryCliente =
    (req.body.clienteId && ownerClientes.find(c => c.id === req.body.clienteId)) ||
    ownerClientes.find(c => c.id === currentFinca.clienteId) ||
    ownerClientes[0];

  const cultivo = db.cultivos.find(cu => cu.id === req.body.cultivoPrincipalId);

  db.fincas[index] = {
    ...currentFinca,
    ...req.body,
    clienteId: primaryCliente ? primaryCliente.id : "",
    clienteNombre: primaryCliente ? primaryCliente.nombre : "Sin cliente",
    clientesIds: ownerClientes.map(c => c.id),
    clientesNombres: ownerClientes.map(c => c.nombre),
    cultivoPrincipalNombre: cultivo ? cultivo.nombre : currentFinca.cultivoPrincipalNombre,
    id
  };

  // Reconcile ONLY clients added or explicitly removed from this finca
  const affectedClientes: Cliente[] = [];
  const nextOwnerSet = new Set(ownerClientes.map(c => c.id));

  db.clientes.forEach(c => {
    const hadFinca = Array.isArray(c.fincasIds) && c.fincasIds.includes(id);
    const shouldHave = nextOwnerSet.has(c.id);
    if (shouldHave && !hadFinca) {
      if (!Array.isArray(c.fincasIds)) c.fincasIds = [];
      c.fincasIds.push(id);
      affectedClientes.push(c);
    } else if (!shouldHave && hadFinca) {
      c.fincasIds = (c.fincasIds || []).filter(fId => fId !== id);
      affectedClientes.push(c);
    }
  });

  saveDatabase();
  res.json({
    ...db.fincas[index],
    affectedClientes
  });
});

app.delete("/api/fincas/:id", (req, res) => {
  const { id } = req.params;
  const index = db.fincas.findIndex((f) => f.id === id);
  if (index !== -1) {
    db.fincas.splice(index, 1);
    // Also remove from any cliente.fincasIds
    db.clientes.forEach(c => {
      if (c.fincasIds) {
        c.fincasIds = c.fincasIds.filter(fId => fId !== id);
      }
    });
    saveDatabase();
  }
  res.json({ success: true, message: "Finca eliminada correctamente" });
});

// Maquinaria Endpoints
app.get("/api/maquinaria", (req, res) => {
  res.json(db.maquinaria);
});

app.post("/api/maquinaria", (req, res) => {
  const { nombre, tipo, matricula, marcaModelo, estado, horasUso } = req.body;
  if (!nombre) return res.status(400).json({ error: "El nombre de la máquina es obligatorio" });

  const newMaq: Maquinaria = {
    id: `maq-${Date.now()}`,
    nombre: nombre.trim(),
    tipo: tipo || "otro",
    matricula: matricula?.trim() || "",
    marcaModelo: marcaModelo?.trim() || "",
    estado: estado || "operativo",
    horasUso: Number(horasUso) || 0,
    createdAt: new Date().toISOString()
  };

  db.maquinaria.push(newMaq);
  saveDatabase();
  res.status(201).json(newMaq);
});

app.put("/api/maquinaria/:id", (req, res) => {
  const { id } = req.params;
  const index = db.maquinaria.findIndex((m) => m.id === id);
  if (index === -1) return res.status(404).json({ error: "Maquinaria no encontrada" });

  db.maquinaria[index] = { ...db.maquinaria[index], ...req.body, id };
  saveDatabase();
  res.json(db.maquinaria[index]);
});

app.delete("/api/maquinaria/:id", (req, res) => {
  const { id } = req.params;
  const index = db.maquinaria.findIndex((m) => m.id === id);
  if (index !== -1) {
    db.maquinaria.splice(index, 1);
    saveDatabase();
  }
  res.json({ success: true, message: "Maquinaria eliminada correctamente" });
});

// Aperos Endpoints
app.get("/api/aperos", (req, res) => {
  res.json(db.aperos || []);
});

app.post("/api/aperos", (req, res) => {
  const { nombre, tipo, marcaModelo, matricula, numeroSerie, estado, horasUso, notas } = req.body;
  if (!nombre) return res.status(400).json({ error: "El nombre del apero es obligatorio" });

  const newApero: Apero = {
    id: `ape-${Date.now()}`,
    nombre: nombre.trim(),
    tipo: tipo || "otro",
    marcaModelo: marcaModelo?.trim() || "",
    matricula: matricula?.trim() || "Apero S/M",
    numeroSerie: numeroSerie?.trim() || "",
    estado: estado || "operativo",
    horasUso: Number(horasUso) || 0,
    notas: notas?.trim() || "",
    createdAt: new Date().toISOString()
  };

  if (!db.aperos) db.aperos = [];
  db.aperos.push(newApero);
  saveDatabase();
  res.status(201).json(newApero);
});

app.put("/api/aperos/:id", (req, res) => {
  const { id } = req.params;
  if (!db.aperos) db.aperos = [];
  const index = db.aperos.findIndex((a) => a.id === id);
  if (index === -1) return res.status(404).json({ error: "Apero no encontrado" });

  db.aperos[index] = { ...db.aperos[index], ...req.body, id };
  saveDatabase();
  res.json(db.aperos[index]);
});

app.delete("/api/aperos/:id", (req, res) => {
  const { id } = req.params;
  if (!db.aperos) db.aperos = [];
  const index = db.aperos.findIndex((a) => a.id === id);
  if (index !== -1) {
    db.aperos.splice(index, 1);
    saveDatabase();
  }
  res.json({ success: true, message: "Apero eliminado correctamente" });
});

// Cultivos Endpoints
app.get("/api/cultivos", (req, res) => {
  res.json(db.cultivos);
});

app.post("/api/cultivos", (req, res) => {
  const { nombre, variedad, ciclo, notas } = req.body;
  if (!nombre) return res.status(400).json({ error: "El nombre del cultivo es obligatorio" });

  const newCultivo: Cultivo = {
    id: `cul-${Date.now()}`,
    nombre: nombre.trim(),
    variedad: variedad?.trim() || "",
    ciclo: ciclo || "permanente",
    notas: notas?.trim() || ""
  };

  db.cultivos.push(newCultivo);
  saveDatabase();
  res.status(201).json(newCultivo);
});

app.put("/api/cultivos/:id", (req, res) => {
  const { id } = req.params;
  const index = db.cultivos.findIndex(c => c.id === id);
  if (index === -1) return res.status(404).json({ error: "Cultivo no encontrado" });

  db.cultivos[index] = { ...db.cultivos[index], ...req.body, id };
  saveDatabase();
  res.json(db.cultivos[index]);
});

app.delete("/api/cultivos/:id", (req, res) => {
  const { id } = req.params;
  const index = db.cultivos.findIndex(c => c.id === id);
  if (index !== -1) {
    // Unassign from fincas
    db.fincas.forEach(f => {
      if (f.cultivoPrincipalId === id) {
        f.cultivoPrincipalId = "";
        f.cultivoPrincipalNombre = "";
      }
    });
    db.cultivos.splice(index, 1);
    saveDatabase();
  }
  res.json({ success: true, message: "Cultivo eliminado correctamente" });
});

// Labores Endpoints
app.get("/api/labores", (req, res) => {
  res.json(db.labores);
});

app.post("/api/labores", (req, res) => {
  const { nombre, categoria, unidadHabitual, descripcion } = req.body;
  if (!nombre) return res.status(400).json({ error: "El nombre de la labor es obligatorio" });

  const newLabor: TrabajoAgricola = {
    id: `lab-${Date.now()}`,
    nombre: nombre.trim(),
    categoria: categoria || "otro",
    unidadHabitual: unidadHabitual || "hectareas",
    descripcion: descripcion?.trim() || ""
  };

  db.labores.push(newLabor);
  saveDatabase();
  res.status(201).json(newLabor);
});

app.put("/api/labores/:id", (req, res) => {
  const { id } = req.params;
  const index = db.labores.findIndex(l => l.id === id);
  if (index === -1) return res.status(404).json({ error: "Labor no encontrada" });

  db.labores[index] = { ...db.labores[index], ...req.body, id };
  saveDatabase();
  res.json(db.labores[index]);
});

app.delete("/api/labores/:id", (req, res) => {
  const { id } = req.params;
  const index = db.labores.findIndex(l => l.id === id);
  if (index !== -1) {
    db.labores.splice(index, 1);
    saveDatabase();
  }
  res.json({ success: true, message: "Labor eliminada correctamente" });
});

// Bulk Delete endpoint for any catalog
app.post("/api/bulk-delete/:entity", (req, res) => {
  const { entity } = req.params;
  const { ids } = req.body;

  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ error: "Debe proporcionar una lista de identificadores a eliminar" });
  }

  const idSet = new Set(ids);
  let deletedCount = 0;

  switch (entity) {
    case "cultivos": {
      const initial = db.cultivos.length;
      db.cultivos = db.cultivos.filter(c => !idSet.has(c.id));
      deletedCount = initial - db.cultivos.length;
      // Disassociate from fincas
      db.fincas.forEach(f => {
        if (f.cultivoPrincipalId && idSet.has(f.cultivoPrincipalId)) {
          f.cultivoPrincipalId = "";
          f.cultivoPrincipalNombre = "";
        }
      });
      break;
    }
    case "labores": {
      const initial = db.labores.length;
      db.labores = db.labores.filter(l => !idSet.has(l.id));
      deletedCount = initial - db.labores.length;
      break;
    }
    case "clientes": {
      const initial = db.clientes.length;
      db.clientes = db.clientes.filter(c => !idSet.has(c.id));
      deletedCount = initial - db.clientes.length;
      const clientNameMap = new Map<string, string>(db.clientes.map(c => [c.id, c.nombre]));
      // Disassociate deleted clients while preserving remaining co-owners
      db.fincas.forEach(f => {
        const remaining = (Array.isArray(f.clientesIds) ? f.clientesIds : []).filter(cid => !idSet.has(cid) && clientNameMap.has(cid));
        f.clientesIds = remaining;
        f.clientesNombres = remaining.map(cid => clientNameMap.get(cid) || "").filter(Boolean);
        if (idSet.has(f.clienteId)) {
          if (remaining.length > 0) {
            f.clienteId = remaining[0];
            f.clienteNombre = clientNameMap.get(remaining[0]) || "Sin cliente";
          } else {
            f.clienteId = "";
            f.clienteNombre = "Sin cliente";
          }
        }
      });
      break;
    }
    case "fincas": {
      const initial = db.fincas.length;
      db.fincas = db.fincas.filter(f => !idSet.has(f.id));
      deletedCount = initial - db.fincas.length;
      // Remove from any client's fincasIds
      db.clientes.forEach(c => {
        if (c.fincasIds) {
          c.fincasIds = c.fincasIds.filter(fId => !idSet.has(fId));
        }
      });
      break;
    }
    case "maquinaria": {
      const initial = db.maquinaria.length;
      db.maquinaria = db.maquinaria.filter(m => !idSet.has(m.id));
      deletedCount = initial - db.maquinaria.length;
      break;
    }
    case "aperos": {
      if (!db.aperos) db.aperos = [];
      const initial = db.aperos.length;
      db.aperos = db.aperos.filter(a => !idSet.has(a.id));
      deletedCount = initial - db.aperos.length;
      break;
    }
    case "procedencias": {
      if (!db.procedencias) db.procedencias = [];
      const deletedProcNames = new Set(
        db.procedencias.filter(p => idSet.has(p.id)).map(p => p.nombre.trim().toLowerCase())
      );
      const initial = db.procedencias.length;
      db.procedencias = db.procedencias.filter(p => !idSet.has(p.id));
      deletedCount = initial - db.procedencias.length;
      db.clientes.forEach(c => {
        if (c.procedencia && deletedProcNames.has(c.procedencia.trim().toLowerCase())) {
          c.procedencia = "Sin procedencia";
        }
      });
      break;
    }
    case "users":
    case "operarios": {
      const initial = db.users.length;
      db.users = db.users.filter(u => !idSet.has(u.id) || u.id === "usr-admin");
      deletedCount = initial - db.users.length;
      break;
    }
    default:
      return res.status(400).json({ error: "Entidad no válida para borrado en bloque" });
  }

  saveDatabase();
  res.json({ success: true, deletedCount, message: `Se han eliminado ${deletedCount} registros correctamente.` });
});

// Bulk Import from Spreadsheet (Clientes, Fincas, Maquinaria, Cultivos, Labores, Operarios)
app.post("/api/import/:entity", async (req, res) => {
  const { entity } = req.params;
  const { rows, mode } = req.body; // mode: 'append' or 'replace'

  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ error: "No se proporcionaron filas para importar" });
  }

  let importedCount = 0;
  const newlyCreated: any[] = [];

  switch (entity) {
    case "clientes": {
      if (mode === "replace") db.clientes = [];
      for (const row of rows) {
        if (!row.nombre && !row.Nombre) continue;
        const dom = String(row.domicilio || row.Domicilio || row.direccion || row.Direccion || row["Dirección"] || "").trim();
        const nifVal = String(row.nif || row.NIF || row.cif || row.CIF || "").trim();
        const cp = String(row.codigoPostal || row.CodigoPostal || row["Código Postal"] || row.CP || "").trim();
        const loc = String(row.localidad || row.Localidad || row.Municipio || "").trim();
        const prov = String(row.provincia || row.Provincia || "").trim();
        const proc = String(row.procedencia || row.Procedencia || "Cliente Histórico").trim();

        const item: Cliente = {
          id: `cli-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          nombre: String(row.nombre || row.Nombre).trim(),
          nif: nifVal,
          cif: nifVal,
          domicilio: dom,
          direccion: dom,
          codigoPostal: cp,
          localidad: loc,
          provincia: prov,
          procedencia: proc,
          fincasIds: [],
          telefono: String(row.telefono || row.Telefono || row["Teléfono"] || "").trim(),
          email: String(row.email || row.Email || row.Correo || "").trim(),
          contacto: String(row.contacto || row.Contacto || "").trim(),
          notas: String(row.notas || row.Notas || "").trim(),
          createdAt: new Date().toISOString()
        };
        db.clientes.push(item);
        newlyCreated.push(item);
        importedCount++;
      }
      break;
    }
    case "procedencias": {
      if (mode === "replace") db.procedencias = [];
      for (const row of rows) {
        const nom = String(row.nombre || row.Nombre || "").trim();
        if (!nom) continue;
        if (db.procedencias.some(p => p.nombre.toLowerCase() === nom.toLowerCase())) continue;
        const item: ProcedenciaCliente = {
          id: `proc-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          nombre: nom,
          descripcion: String(row.descripcion || row.Descripcion || row["Descripción"] || "").trim(),
          createdAt: new Date().toISOString()
        };
        db.procedencias.push(item);
        newlyCreated.push(item);
        importedCount++;
      }
      break;
    }
    case "fincas": {
      if (mode === "replace") db.fincas = [];
      for (const row of rows) {
        if (!row.nombre && !row.Nombre) continue;
        const cliName = String(row.cliente || row.Cliente || "").trim();
        const foundCli = cliName ? db.clientes.find(c => c.nombre.toLowerCase() === cliName.toLowerCase()) : undefined;
        
        const item: Finca = {
          id: `fin-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          nombre: String(row.nombre || row.Nombre).trim(),
          clienteId: foundCli ? foundCli.id : "",
          clienteNombre: foundCli ? foundCli.nombre : (cliName || "Sin cliente"),
          poligono: String(row.poligono || row.Poligono || row["Polígono"] || "").trim(),
          parcela: String(row.parcela || row.Parcela || "").trim(),
          superficieHa: Number(row.superficieHa || row.Superficie || row.Hectareas || row["Hectáreas"] || 0),
          localidad: String(row.localidad || row.Localidad || row.Municipio || "").trim(),
          cultivoPrincipalNombre: String(row.cultivo || row.Cultivo || "").trim(),
          notas: String(row.notas || row.Notas || "").trim(),
          createdAt: new Date().toISOString()
        };
        db.fincas.push(item);
        if (foundCli) {
          if (!Array.isArray(foundCli.fincasIds)) foundCli.fincasIds = [];
          if (!foundCli.fincasIds.includes(item.id)) {
            foundCli.fincasIds.push(item.id);
          }
        }
        newlyCreated.push(item);
        importedCount++;
      }
      break;
    }
    case "maquinaria": {
      if (mode === "replace") db.maquinaria = [];
      for (const row of rows) {
        if (!row.nombre && !row.Nombre) continue;
        const item: Maquinaria = {
          id: `maq-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          nombre: String(row.nombre || row.Nombre).trim(),
          tipo: (row.tipo || row.Tipo || "otro").toLowerCase() as any,
          matricula: String(row.matricula || row.Matricula || row["Matrícula"] || "").trim(),
          marcaModelo: String(row.marcaModelo || row.Modelo || row.Marca || "").trim(),
          estado: (row.estado || row.Estado || "operativo").toLowerCase() as any,
          horasUso: Number(row.horasUso || row.Horas || 0),
          createdAt: new Date().toISOString()
        };
        db.maquinaria.push(item);
        newlyCreated.push(item);
        importedCount++;
      }
      break;
    }
    case "aperos": {
      if (mode === "replace") db.aperos = [];
      if (!db.aperos) db.aperos = [];
      for (const row of rows) {
        if (!row.nombre && !row.Nombre) continue;
        const item: Apero = {
          id: `ape-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          nombre: String(row.nombre || row.Nombre).trim(),
          tipo: (row.tipo || row.Tipo || "otro").toLowerCase() as any,
          marcaModelo: String(row.marcaModelo || row.Modelo || row.Marca || "").trim(),
          matricula: String(row.matricula || row.Matricula || row["Matrícula"] || "Apero S/M").trim(),
          numeroSerie: String(row.numeroSerie || row["Número Serie"] || row["Numero de Serie"] || "").trim(),
          estado: (row.estado || row.Estado || "operativo").toLowerCase() as any,
          horasUso: Number(row.horasUso || row.Horas || 0),
          notas: String(row.notas || row.Notas || "").trim(),
          createdAt: new Date().toISOString()
        };
        db.aperos.push(item);
        newlyCreated.push(item);
        importedCount++;
      }
      break;
    }
    case "cultivos": {
      if (mode === "replace") db.cultivos = [];
      for (const row of rows) {
        if (!row.nombre && !row.Nombre) continue;
        const item: Cultivo = {
          id: `cul-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          nombre: String(row.nombre || row.Nombre).trim(),
          variedad: String(row.variedad || row.Variedad || "").trim(),
          ciclo: (row.ciclo || row.Ciclo || "permanente").toLowerCase() as any,
          notas: String(row.notas || row.Notas || "").trim()
        };
        db.cultivos.push(item);
        newlyCreated.push(item);
        importedCount++;
      }
      break;
    }
    case "labores": {
      if (mode === "replace") db.labores = [];
      for (const row of rows) {
        if (!row.nombre && !row.Nombre) continue;
        const item: TrabajoAgricola = {
          id: `lab-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          nombre: String(row.nombre || row.Nombre).trim(),
          categoria: (row.categoria || row.Categoria || "otro").toLowerCase() as any,
          unidadHabitual: (row.unidadHabitual || row.Unidad || "hectareas").toLowerCase() as any,
          descripcion: String(row.descripcion || row.Descripcion || row["Descripción"] || "").trim()
        };
        db.labores.push(item);
        newlyCreated.push(item);
        importedCount++;
      }
      break;
    }
    case "operarios": {
      for (const row of rows) {
        const username = String(row.usuario || row.Usuario || row.username || "").trim();
        const rawPassword = String(row.contrasena || row["Contraseña"] || row.password || "").trim();
        const name = String(row.nombre || row.Nombre || row.Operario || "").trim();
        if (!name || !rawPassword) continue;

        const effectiveUser = username || name.toLowerCase().replace(/\s+/g, ".");
        if (db.users.some(u => u.username.toLowerCase() === effectiveUser.toLowerCase())) {
          continue; // skip duplicate
        }

        const passwordHash = await hashPasswordSecure(rawPassword);
        const now = new Date().toISOString();
        const item: User = {
          id: `usr-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          username: effectiveUser,
          passwordHash,
          name: name,
          email: String(row.email || row.Email || `${effectiveUser}@agrogestion.es`),
          role: "operario",
          phone: String(row.telefono || row.Telefono || ""),
          active: true,
          specialty: String(row.especialidad || row.Especialidad || "Operario agrícola"),
          licenseFito: String(row.carnetFito || row["Carnet Fitosanitario"] || "").toLowerCase().includes("si"),
          createdAt: now,
          updatedAt: now
        };
        db.users.push(item);
        newlyCreated.push(stripSensitiveUserFields(item));
        importedCount++;
      }
      break;
    }
    default:
      return res.status(400).json({ error: "Entidad de importación no válida" });
  }

  saveDatabase();
  res.json({
    success: true,
    importedCount,
    items: newlyCreated,
    message: `Se han importado ${importedCount} registros con éxito en ${entity}.`
  });
});

// Partes de Trabajo Endpoints
app.get("/api/partes", (req, res) => {
  const { operarioId, clienteId, fechaDesde, fechaHasta, labor } = req.query;
  let filtered = [...db.partes];

  // Un trabajador solo ve SUS partes, diga lo que diga la petición
  const viewer = (req as any).authUser as User | undefined;
  if (viewer && isWorkerRole(viewer.role)) {
    filtered = filtered.filter(p => p.operarioId === viewer.id);
  } else if (operarioId) {
    filtered = filtered.filter(p => p.operarioId === operarioId);
  }
  if (clienteId) {
    filtered = filtered.filter(p => p.clienteId === clienteId);
  }
  if (fechaDesde) {
    filtered = filtered.filter(p => p.fecha >= String(fechaDesde));
  }
  if (fechaHasta) {
    filtered = filtered.filter(p => p.fecha <= String(fechaHasta));
  }
  if (labor) {
    filtered = filtered.filter(p => p.laborNombre.toLowerCase().includes(String(labor).toLowerCase()));
  }

  // Sort by date descending
  filtered.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());

  res.json(filtered);
});

app.post("/api/partes", (req, res) => {
  const {
    id,
    numeroParte: incomingNumeroParte,
    fecha,
    operarioId: bodyOperarioId,
    clienteId,
    clienteNombre,
    fincaId,
    fincaNombre,
    cultivoId,
    cultivoNombre,
    laborNombre,
    laborId,
    horasTrabajadas,
    hectareasTrabajadas,
    jornadasPersonal,
    litrosGasoil,
    maquinariaIds,
    maquinariaNombres,
    aperosIds,
    aperosNombres,
    descripcion
  } = req.body;

  // El parte siempre queda a nombre del usuario autenticado (un trabajador no puede crear partes a nombre de otro)
  const poster = (req as any).authUser as User;
  const operarioId = isWorkerRole(poster.role) ? poster.id : bodyOperarioId;

  const resolvedFincaNombre = String(fincaNombre || "").trim();
  const resolvedLaborNombre = String(laborNombre || "").trim();
  const resolvedClienteNombre = String(clienteNombre || "").trim();

  if (!fecha || !operarioId) {
    return res.status(400).json({ error: "Fecha y operario son obligatorios" });
  }

  const isWorker = isWorkerRole(poster.role);

  // Reintento seguro: si el móvil reenvía el mismo parte (mismo id) no se duplica.
  if (id) {
    const already = db.partes.find(p => p.id === id);
    if (already) {
      if (already.operarioId === operarioId) return res.status(200).json(already);
      return res.status(409).json({ error: "Ya existe un parte con ese identificador." });
    }
  }

  // Un operario "sencillo" solo puede usar labores activas del listado que gestiona el administrador.
  if (poster.role === "operario") {
    const laborCat = db.labores.find((l: any) => (laborId && l.id === laborId) || (!laborId && l.nombre.toLowerCase() === resolvedLaborNombre.toLowerCase()));
    if (!laborCat) return res.status(400).json({ error: "Elija una labor de la lista." });
    if ((laborCat as any).activo === false) return res.status(400).json({ error: "Esa labor ya no está disponible. Elija otra." });
  }

  const operario = db.users.find(u => u.id === operarioId);
  const finca = db.fincas.find(f =>
    (fincaId && f.id === fincaId) ||
    (resolvedFincaNombre && f.nombre.toLowerCase() === resolvedFincaNombre.toLowerCase())
  );

  // Resolve client: Priority to explicit clienteId / clienteNombre, then finca's assigned client
  let cliente = null;
  if (clienteId) {
    cliente = db.clientes.find(c => c.id === clienteId);
  }
  if (!cliente && resolvedClienteNombre) {
    const qName = resolvedClienteNombre.toLowerCase();
    cliente = db.clientes.find(c => c.nombre.toLowerCase() === qName);
  }
  if (!cliente && finca?.clienteId) {
    cliente = db.clientes.find(c => c.id === finca.clienteId);
  }

  // Auto-register client if new name was provided and doesn't exist
  if (!isWorker && !cliente && resolvedClienteNombre) {
    const newClient: Cliente = {
      id: clienteId || `cli-${Date.now()}`,
      nombre: resolvedClienteNombre,
      nif: "",
      domicilio: "",
      codigoPostal: "",
      localidad: finca?.localidad || "",
      provincia: "",
      procedencia: "Registro desde Parte",
      fincasIds: [],
      createdAt: new Date().toISOString()
    };
    db.clientes.push(newClient);
    cliente = newClient;
  }

  // Resolve cultivo first so if new finca is created it gets the cultivo
  const resolvedCultivoNombre = String(cultivoNombre || "").trim();
  const cultivo = db.cultivos.find(cu =>
    (cultivoId && cu.id === cultivoId) ||
    (resolvedCultivoNombre && cu.nombre.toLowerCase() === resolvedCultivoNombre.toLowerCase()) ||
    (finca?.cultivoPrincipalId && cu.id === finca.cultivoPrincipalId)
  );

  const finalCultivoId = cultivo ? cultivo.id : (cultivoId || "");
  const finalCultivoNombre = cultivo ? cultivo.nombre : (resolvedCultivoNombre || finca?.cultivoPrincipalNombre || "");

  // Only create new finca in catalog if a finca name AND a client exist (otherwise keep text on parte without polluting catalog)
  let finalFinca = finca;
  if (!isWorker && !finalFinca && resolvedFincaNombre && cliente) {
    const newFincaId = fincaId || `fin-custom-${Date.now()}`;
    finalFinca = {
      id: newFincaId,
      nombre: resolvedFincaNombre,
      clienteId: cliente.id,
      clienteNombre: cliente.nombre,
      clientesIds: [cliente.id],
      clientesNombres: [cliente.nombre],
      poligono: "",
      parcela: "",
      superficieHa: Number(hectareasTrabajadas) || 0,
      localidad: cliente.localidad || "",
      cultivoPrincipalId: finalCultivoId || "",
      cultivoPrincipalNombre: finalCultivoNombre || "",
      notas: "Registrada automáticamente desde parte de trabajo",
      createdAt: new Date().toISOString()
    };
    db.fincas.push(finalFinca);
  }

  const finalFincaId = finalFinca ? finalFinca.id : (fincaId || "");
  const finalFincaNombre = finalFinca ? finalFinca.nombre : resolvedFincaNombre;

  // Additively link Finca <-> Cliente (never remove existing co-owners)
  if (!isWorker && cliente && finalFinca) {
    if (!Array.isArray(cliente.fincasIds)) {
      cliente.fincasIds = [];
    }
    if (!cliente.fincasIds.includes(finalFinca.id)) {
      cliente.fincasIds.push(finalFinca.id);
    }

    const currentOwners = Array.isArray(finalFinca.clientesIds)
      ? finalFinca.clientesIds
      : finalFinca.clienteId
      ? [finalFinca.clienteId]
      : [];
    if (!currentOwners.includes(cliente.id)) {
      const nextOwners = Array.from(new Set([...currentOwners, cliente.id]));
      const nextOwnerNames = nextOwners
        .map(cid => db.clientes.find(c => c.id === cid)?.nombre || "")
        .filter(Boolean);
      finalFinca.clientesIds = nextOwners;
      finalFinca.clientesNombres = nextOwnerNames;
      finalFinca.clienteId = finalFinca.clienteId || cliente.id;
      finalFinca.clienteNombre = nextOwnerNames.join(", ") || cliente.nombre;
    }
  }

  const validMaqIds = Array.isArray(maquinariaIds) ? maquinariaIds : [];
  const resolvedMaqNombres = validMaqIds.map(mid => {
    const m = db.maquinaria.find(x => x.id === mid);
    return m ? m.nombre : mid;
  });
  const finalMaqNombres = Array.isArray(maquinariaNombres) && maquinariaNombres.length > 0
    ? maquinariaNombres
    : resolvedMaqNombres;

  const validAperosIds = Array.isArray(aperosIds) ? aperosIds : [];
  const resolvedApeNombres = validAperosIds.map(aid => {
    const a = db.aperos ? db.aperos.find(x => x.id === aid) : null;
    return a ? a.nombre : aid;
  });
  const finalAperosNombres = Array.isArray(aperosNombres) && aperosNombres.length > 0
    ? aperosNombres
    : resolvedApeNombres;

  const year = new Date().getFullYear();
  const nextNum = db.partes.length + 1;
  const numeroParte = incomingNumeroParte || `PAR-${year}-${String(nextNum).padStart(4, "0")}`;

  const gasoilVal = litrosGasoil !== undefined && litrosGasoil !== null && String(litrosGasoil).trim() !== ""
    ? Math.max(0, Number(litrosGasoil))
    : null;

  const jornadasVal = jornadasPersonal !== undefined && jornadasPersonal !== null && String(jornadasPersonal).trim() !== ""
    ? Math.max(0, Number(jornadasPersonal))
    : null;

  const newParte: ParteTrabajo = {
    id: id || `pt-${Date.now()}`,
    numeroParte,
    fecha: String(fecha).trim(),
    operarioId,
    operarioNombre: operario ? operario.name : (req.body.operarioNombre || "Operario"),
    clienteId: cliente ? cliente.id : (clienteId || finalFinca?.clienteId || ""),
    clienteNombre: cliente ? cliente.nombre : (resolvedClienteNombre || (finalFinca?.clienteNombre && finalFinca.clienteNombre !== "Sin cliente" ? finalFinca.clienteNombre : "")),
    fincaId: finalFincaId,
    fincaNombre: finalFincaNombre,
    cultivoId: finalCultivoId,
    cultivoNombre: finalCultivoNombre,
    laborId: laborId || "",
    laborNombre: resolvedLaborNombre,
    horasTrabajadas: Number(horasTrabajadas) || 0,
    hectareasTrabajadas: Number(hectareasTrabajadas) || 0,
    jornadasPersonal: jornadasVal,
    litrosGasoil: gasoilVal,
    maquinariaIds: validMaqIds,
    maquinariaNombres: finalMaqNombres,
    aperosIds: validAperosIds,
    aperosNombres: finalAperosNombres,
    descripcion: String(descripcion || "").trim(),
    estado: "completado",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  db.partes.unshift(newParte);
  saveDatabase();

  res.status(201).json({
    ...newParte,
    affectedCliente: cliente || undefined,
    affectedFinca: finalFinca || undefined
  });
});

app.put("/api/partes/:id", (req, res) => {
  const { id } = req.params;
  const index = db.partes.findIndex(p => p.id === id);
  if (index === -1) return res.status(404).json({ error: "Parte no encontrado" });

  const current = db.partes[index];
  const motivoAuditoria = String(req.body?.motivoAuditoria || "");
  delete req.body.motivoAuditoria;
  const updatedGasoil = req.body.litrosGasoil !== undefined
    ? (req.body.litrosGasoil !== null && String(req.body.litrosGasoil).trim() !== "" ? Math.max(0, Number(req.body.litrosGasoil)) : null)
    : current.litrosGasoil;

  const updatedJornadas = req.body.jornadasPersonal !== undefined
    ? (req.body.jornadasPersonal !== null && String(req.body.jornadasPersonal).trim() !== "" ? Math.max(0, Number(req.body.jornadasPersonal)) : null)
    : current.jornadasPersonal;

  const updatedAperosIds = Array.isArray(req.body.aperosIds) ? req.body.aperosIds : (current.aperosIds || []);
  const updatedAperosNombres = Array.isArray(req.body.aperosNombres)
    ? req.body.aperosNombres
    : (req.body.aperosIds ? req.body.aperosIds.map((aid: string) => {
        const a = db.aperos ? db.aperos.find(x => x.id === aid) : null;
        return a ? a.nombre : aid;
      }) : (current.aperosNombres || []));

  const facturadoVal = req.body.facturado !== undefined ? Boolean(req.body.facturado) : (current.facturado || false);
  const fechaFacturacionVal = req.body.fechaFacturacion !== undefined
    ? req.body.fechaFacturacion
    : (facturadoVal ? (current.fechaFacturacion || new Date().toISOString()) : null);

  const updated: ParteTrabajo = {
    ...current,
    ...req.body,
    jornadasPersonal: updatedJornadas,
    litrosGasoil: updatedGasoil,
    aperosIds: updatedAperosIds,
    aperosNombres: updatedAperosNombres,
    facturado: facturadoVal,
    fechaFacturacion: fechaFacturacionVal,
    id: current.id,
    updatedAt: new Date().toISOString()
  };

  db.partes[index] = updated;
  recordAudit(req, "modificar", "parte", id, current, updated, motivoAuditoria);
  saveDatabase();
  res.json(updated);
});

// Endpoint rápido para marcar/desmarcar facturación externa
app.patch("/api/partes/:id/facturado", (req, res) => {
  const { id } = req.params;
  const index = db.partes.findIndex(p => p.id === id);
  if (index === -1) return res.status(404).json({ error: "Parte no encontrado" });

  const current = db.partes[index];
  const nextFacturado = req.body.facturado !== undefined ? Boolean(req.body.facturado) : !current.facturado;
  const nextFechaFacturacion = nextFacturado
    ? (req.body.fechaFacturacion || new Date().toISOString())
    : null;

  db.partes[index] = {
    ...current,
    facturado: nextFacturado,
    fechaFacturacion: nextFechaFacturacion,
    updatedAt: new Date().toISOString()
  };

  recordAudit(req, "modificar", "parte", id, current, db.partes[index]);
  saveDatabase();
  res.json(db.partes[index]);
});

app.delete("/api/partes/:id", (req, res) => {
  const { id } = req.params;
  const index = db.partes.findIndex(p => p.id === id);
  if (index !== -1) {
    const removed = db.partes[index];
    db.partes.splice(index, 1);
    recordAudit(req, "eliminar", "parte", id, removed, undefined, String(req.query.motivo || ""));
    saveDatabase();
  }
  res.json({ success: true, message: "Parte de trabajo eliminado con seguridad" });
});

// Disabled dangerous overwrite endpoint: Firestore is the single source of truth
app.post("/api/partes/sync-all", (_req, res) => {
  return res.status(410).json({
    error: "Endpoint deshabilitado por seguridad. Utilice Firestore como fuente única de verdad."
  });
});

// ==========================================
// FICHAJES (hora del servidor, Europe/Madrid)
// ==========================================
const newId = (prefix: string) => `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

function workerRefOf(u: User) {
  return { id: u.id, name: u.name || u.nombre || u.username, dni: u.dni };
}

app.get("/api/fichajes", (req, res) => {
  const viewer = (req as any).authUser as User;
  const { operarioId, desde, hasta, estado } = req.query;
  let list = [...db.fichajes];
  if (isWorkerRole(viewer.role)) {
    list = list.filter((f) => f.operarioId === viewer.id); // un trabajador solo ve los suyos
  } else if (operarioId) {
    list = list.filter((f) => f.operarioId === operarioId);
  }
  if (desde) list = list.filter((f) => f.fecha >= String(desde));
  if (hasta) list = list.filter((f) => f.fecha <= String(hasta));
  if (estado) list = list.filter((f) => f.estado === estado);
  list.sort((a, b) => String(b.entradaTimestamp || b.createdAt).localeCompare(String(a.entradaTimestamp || a.createdAt)));
  res.json(list);
});

app.post("/api/fichajes/entrada", (req, res) => {
  const viewer = (req as any).authUser as User;
  const r = registrarEntrada(db.fichajes, workerRefOf(viewer), new Date(), req.body || {}, newId("fic"));
  if (!r.ok) return res.status(r.status).json({ error: r.error });
  if (r.value.marcadoRevision) {
    const idx = db.fichajes.findIndex((f) => f.id === r.value.marcadoRevision!.id);
    if (idx !== -1) {
      const before = db.fichajes[idx];
      db.fichajes[idx] = r.value.marcadoRevision;
      recordAudit(req, "modificar", "fichaje", before.id, before, db.fichajes[idx], "Salida no fichada (más de 16 h): marcado para revisión");
    }
  }
  const obsIn = typeof req.body?.observaciones === "string" ? req.body.observaciones.trim().slice(0, 300) : "";
  if (obsIn) r.value.fichaje.observaciones = obsIn;
  db.fichajes.unshift(r.value.fichaje);
  saveDatabase();
  res.status(201).json(r.value.fichaje);
});

app.post("/api/fichajes/salida", (req, res) => {
  const viewer = (req as any).authUser as User;
  const r = registrarSalida(db.fichajes, workerRefOf(viewer), new Date(), req.body || {});
  if (!r.ok) return res.status(r.status).json({ error: r.error });
  const idx = db.fichajes.findIndex((f) => f.id === r.value.id);
  if (idx === -1) return res.status(500).json({ error: "No se encontró el fichaje abierto." });
  const obsOut = typeof req.body?.observaciones === "string" ? req.body.observaciones.trim().slice(0, 300) : "";
  if (obsOut) r.value.observaciones = [r.value.observaciones, obsOut].filter(Boolean).join(" · ");
  db.fichajes[idx] = r.value;
  saveDatabase();
  res.json(r.value);
});

// Alta manual (fichaje olvidado) - solo administrador
app.post("/api/fichajes", (req, res) => {
  const { operarioId, motivo, ...input } = req.body || {};
  if (!String(motivo || "").trim()) return res.status(400).json({ error: "Indique el motivo del alta manual." });
  const worker = db.users.find((u) => u.id === operarioId);
  if (!worker) return res.status(400).json({ error: "Trabajador no encontrado." });
  const r = nuevoFichajeManual(workerRefOf(worker), input, new Date(), newId("fic"));
  if (!r.ok) return res.status(r.status).json({ error: r.error });
  db.fichajes.unshift(r.value);
  recordAudit(req, "crear", "fichaje", r.value.id, undefined, r.value, String(motivo));
  saveDatabase();
  res.status(201).json(r.value);
});

app.put("/api/fichajes/:id", (req, res) => {
  const idx = db.fichajes.findIndex((f) => f.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Fichaje no encontrado." });
  const { motivo, ...input } = req.body || {};
  if (!String(motivo || "").trim()) return res.status(400).json({ error: "Indique el motivo de la modificación." });
  const before = db.fichajes[idx];
  const r = aplicarEdicionAdmin(before, input, new Date());
  if (!r.ok) return res.status(r.status).json({ error: r.error });
  db.fichajes[idx] = r.value;
  recordAudit(req, "modificar", "fichaje", before.id, before, r.value, String(motivo));
  saveDatabase();
  res.json(r.value);
});

app.delete("/api/fichajes/:id", (req, res) => {
  const idx = db.fichajes.findIndex((f) => f.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Fichaje no encontrado." });
  const motivo = String(req.query.motivo || "").trim();
  if (!motivo) return res.status(400).json({ error: "Indique el motivo de la eliminación." });
  const removed = db.fichajes[idx];
  db.fichajes.splice(idx, 1);
  recordAudit(req, "eliminar", "fichaje", removed.id, removed, undefined, motivo);
  saveDatabase();
  res.json({ success: true });
});

// ==========================================
// SOLICITUDES DE CORRECCIÓN DE PARTES
// ==========================================
app.get("/api/solicitudes", (req, res) => {
  const viewer = (req as any).authUser as User;
  let list = [...db.solicitudes];
  if (isWorkerRole(viewer.role)) list = list.filter((s) => s.operarioId === viewer.id);
  if (req.query.estado) list = list.filter((s) => s.estado === req.query.estado);
  list.sort((a, b) => b.fecha.localeCompare(a.fecha));
  res.json(list);
});

app.post("/api/solicitudes", (req, res) => {
  const viewer = (req as any).authUser as User;
  const r = crearSolicitud(db.partes, db.solicitudes, { id: viewer.id, name: viewer.name }, req.body || {}, new Date(), newId("sol"));
  if (!r.ok) return res.status(r.status).json({ error: r.error });
  db.solicitudes.unshift(r.value);
  saveDatabase();
  res.status(201).json(r.value);
});

app.put("/api/solicitudes/:id", (req, res) => {
  const viewer = (req as any).authUser as User;
  const idx = db.solicitudes.findIndex((s) => s.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Solicitud no encontrada." });
  const before = db.solicitudes[idx];
  const r = resolverSolicitud(before, { id: viewer.id, name: viewer.name }, req.body || {}, new Date());
  if (!r.ok) return res.status(r.status).json({ error: r.error });
  db.solicitudes[idx] = r.value;
  recordAudit(req, "resolver", "solicitud", before.id, { estado: before.estado }, { estado: r.value.estado, respuesta: r.value.respuesta }, r.value.respuesta);
  saveDatabase();
  res.json(r.value);
});

// ==========================================
// AUDITORÍA (solo administrador)
// ==========================================
app.get("/api/auditoria", (req, res) => {
  const { entidad, registroId, desde, hasta } = req.query;
  let list = [...db.auditoria];
  if (entidad) list = list.filter((a) => a.entidad === entidad);
  if (registroId) list = list.filter((a) => a.registroId === registroId);
  if (desde) list = list.filter((a) => a.fecha.slice(0, 10) >= String(desde));
  if (hasta) list = list.filter((a) => a.fecha.slice(0, 10) <= String(hasta));
  list.sort((a, b) => b.fecha.localeCompare(a.fecha));
  const limit = Math.min(2000, Math.max(1, parseInt(String(req.query.limit || "500"), 10) || 500));
  res.json(list.slice(0, limit));
});

// ==========================================
// ALTA MASIVA DE USUARIOS (desde Excel) - solo administrador
// ==========================================
app.post("/api/users/bulk", async (req, res) => {
  const rows: any[] = Array.isArray(req.body?.users) ? req.body.users : [];
  if (rows.length === 0) return res.status(400).json({ error: "El archivo no contiene ninguna fila." });
  if (rows.length > 500) return res.status(400).json({ error: "Máximo 500 usuarios por archivo." });

  const normRole = (r: any): "operario" | "operario_maquinaria" | null => {
    const t = String(r ?? "").trim().toLowerCase().replace(/[_\s-]+/g, " ");
    if (t === "" || t === "operario") return "operario";
    if (t === "operario maquinaria" || t === "operario de maquinaria" || t === "maquinaria") return "operario_maquinaria";
    return null;
  };

  const taken = new Set(db.users.map((u) => u.username.toLowerCase()));
  const created: User[] = [];
  const errors: Array<{ fila: number; usuario?: string; error: string }> = [];
  const valid: Array<{ fila: number; name: string; username: string; password: string; role: "operario" | "operario_maquinaria" }> = [];

  rows.forEach((r, i) => {
    const fila = i + 2; // fila del Excel (1 = cabecera)
    const name = String(r?.nombre ?? r?.name ?? "").trim();
    const username = String(r?.usuario ?? r?.username ?? "").trim();
    const password = String(r?.contrasena ?? r?.password ?? "").trim();
    const role = normRole(r?.rol ?? r?.role);
    if (!name && !username && !password) return; // fila vacía
    if (!name) return void errors.push({ fila, usuario: username, error: "Falta el nombre." });
    if (!username) return void errors.push({ fila, error: "Falta el usuario." });
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) return void errors.push({ fila, usuario: username, error: "Usuario no válido (3-40 caracteres: letras, números, punto, guion)." });
    if (password.length < 6) return void errors.push({ fila, usuario: username, error: "La contraseña debe tener al menos 6 caracteres." });
    if (!role) return void errors.push({ fila, usuario: username, error: "Rol no válido: use 'operario' o 'operario maquinaria'." });
    if (taken.has(username.toLowerCase())) return void errors.push({ fila, usuario: username, error: "El usuario ya existe o está repetido en el archivo." });
    taken.add(username.toLowerCase());
    valid.push({ fila, name, username, password, role });
  });

  const now = new Date().toISOString();
  for (let i = 0; i < valid.length; i += 8) {
    const chunk = valid.slice(i, i + 8);
    const hashes = await Promise.all(chunk.map((v) => hashPasswordSecure(v.password)));
    chunk.forEach((v, k) => {
      const u: User = {
        id: newId("usr"),
        username: v.username,
        passwordHash: hashes[k],
        name: v.name,
        email: `${v.username}@agrogestion.es`,
        role: v.role,
        phone: "",
        active: true,
        specialty: v.role === "operario_maquinaria" ? "Operario de maquinaria" : "Operario de campo",
        licenseFito: false,
        createdAt: now,
        updatedAt: now
      };
      db.users.push(u);
      created.push(u);
    });
  }
  if (created.length > 0) {
    recordAudit(req, "crear", "usuario", "alta-masiva", undefined, { creados: created.length, usuarios: created.map((u) => u.username) });
    saveDatabase();
  }
  res.status(created.length > 0 ? 201 : 400).json({
    creados: created.length,
    errores: errors,
    usuarios: created.map((u) => stripSensitiveUserFields(u))
  });
});

// Email Dispatch Simulation with persistent log
app.post("/api/emails/send", (req, res) => {
  const { destinatario, clienteNombre, asunto, formato, mensaje } = req.body;

  if (!destinatario || !asunto) {
    return res.status(400).json({ error: "Destinatario y asunto son obligatorios" });
  }

  const logEntry: EmailDispatchLog = {
    id: `em-${Date.now()}`,
    fecha: new Date().toISOString(),
    destinatario: destinatario.trim(),
    clienteNombre: clienteNombre || "General",
    asunto: asunto.trim(),
    formato: formato || "PDF",
    mensaje: mensaje || "",
    estado: "enviado"
  };

  db.emails.unshift(logEntry);
  saveDatabase();

  res.json({ 
    success: true, 
    message: `Informe enviado con éxito a ${destinatario} en formato ${formato}.`,
    log: logEntry 
  });
});

app.get("/api/emails/history", (req, res) => {
  res.json(db.emails);
});

// Dashboard Statistics & Worker Performance Endpoints
app.get("/api/stats", (req, res) => {
  const todayStr = new Date().toISOString().split("T")[0];
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth();

  const partesMes = db.partes.filter(p => {
    const d = new Date(p.fecha);
    return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
  });

  const totalHorasMes = partesMes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0);
  const totalHaMes = partesMes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0);
  const partesHoy = db.partes.filter(p => p.fecha === todayStr).length;

  // Worker performance breakdown
  const workerMap: Record<string, { operarioId: string; nombre: string; totalHoras: number; totalHa: number; partesCount: number }> = {};
  
  // Initialize all active workers
  db.users.filter(u => u.role === "operario" && u.active).forEach(w => {
    workerMap[w.id] = {
      operarioId: w.id,
      nombre: w.name,
      totalHoras: 0,
      totalHa: 0,
      partesCount: 0
    };
  });

  db.partes.forEach(p => {
    if (!workerMap[p.operarioId]) {
      workerMap[p.operarioId] = {
        operarioId: p.operarioId,
        nombre: p.operarioNombre,
        totalHoras: 0,
        totalHa: 0,
        partesCount: 0
      };
    }
    workerMap[p.operarioId].totalHoras += (p.horasTrabajadas || 0);
    workerMap[p.operarioId].totalHa += (p.hectareasTrabajadas || 0);
    workerMap[p.operarioId].partesCount += 1;
  });

  // Weekly evolution (last 7 days)
  const evolucionSemanal: { dia: string; fecha: string; horas: number; hectareas: number }[] = [];
  const days = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
  
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const dateKey = d.toISOString().split("T")[0];
    const dayName = days[d.getDay()];

    const dayPartes = db.partes.filter(p => p.fecha === dateKey);
    const horas = dayPartes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0);
    const hectareas = dayPartes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0);

    evolucionSemanal.push({
      dia: `${dayName} ${d.getDate()}`,
      fecha: dateKey,
      horas: Number(horas.toFixed(1)),
      hectareas: Number(hectareas.toFixed(1))
    });
  }

  // Distribution by task category
  const laborCountMap: Record<string, number> = {};
  db.partes.forEach(p => {
    const labor = (p.laborNombre || "Sin labor").split("(")[0].trim();
    laborCountMap[labor] = (laborCountMap[labor] || 0) + (p.hectareasTrabajadas || p.horasTrabajadas || 1);
  });

  const distribucionLabores = Object.entries(laborCountMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, value]) => ({ name, value: Number(value.toFixed(1)) }));

  res.json({
    totalHorasMes: Number(totalHorasMes.toFixed(1)),
    totalHaMes: Number(totalHaMes.toFixed(1)),
    totalPartesMes: partesMes.length,
    partesHoy,
    operariosActivos: db.users.filter(u => u.role === "operario" && u.active).length,
    clientesActivos: db.clientes.length,
    rendimientoPorOperario: Object.values(workerMap),
    evolucionSemanal,
    distribucionLabores
  });
});

// Backups and Safety Endpoints
app.get("/api/backups/list", (req, res) => {
  try {
    const files = fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith(".json"));
    const backups: BackupSnapshot[] = files.map(filename => {
      const filePath = path.join(BACKUP_DIR, filename);
      const stats = fs.statSync(filePath);
      const isManual = filename.includes("_manual_");
      return {
        id: filename,
        filename,
        timestamp: stats.mtime.toISOString(),
        sizeKb: Math.round(stats.size / 1024),
        totalRecords: 0,
        type: (isManual ? "manual" : "automatico") as "manual" | "automatico"
      };
    }).sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    res.json({
      lastBackup: db.lastBackup,
      backups
    });
  } catch (err) {
    res.status(500).json({ error: "Error al listar copias de seguridad" });
  }
});

app.post("/api/backups/create", (req, res) => {
  try {
    const incomingSnap = req.body?.snapshot;
    if (incomingSnap && typeof incomingSnap === "object") {
      if (Array.isArray(incomingSnap.clientes)) db.clientes = incomingSnap.clientes;
      if (Array.isArray(incomingSnap.fincas)) db.fincas = incomingSnap.fincas;
      if (Array.isArray(incomingSnap.maquinaria)) db.maquinaria = incomingSnap.maquinaria;
      if (Array.isArray(incomingSnap.aperos)) db.aperos = incomingSnap.aperos;
      if (Array.isArray(incomingSnap.cultivos)) db.cultivos = incomingSnap.cultivos;
      if (Array.isArray(incomingSnap.labores)) db.labores = incomingSnap.labores;
      if (Array.isArray(incomingSnap.partes)) db.partes = incomingSnap.partes;
      if (Array.isArray(incomingSnap.procedencias)) db.procedencias = incomingSnap.procedencias;
      if (Array.isArray(incomingSnap.users) && incomingSnap.users.length > 0) db.users = incomingSnap.users;
    }
    const snapshot = createPeriodicSnapshot('manual');
    res.status(201).json({
      success: true,
      message: "Copia de seguridad manual generada con éxito",
      snapshot
    });
  } catch (err) {
    res.status(500).json({ error: "Error al generar la copia de seguridad" });
  }
});

app.post("/api/backups/restore/:filename", (req, res) => {
  const { filename } = req.params;
  const safeFilename = path.basename(filename);
  const filePath = path.join(BACKUP_DIR, safeFilename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: "Archivo de copia de seguridad no encontrado" });
  }

  try {
    // Safety auto-backup before restore
    createPeriodicSnapshot('automatico');

    const fileContent = fs.readFileSync(filePath, "utf-8");
    const restored = JSON.parse(fileContent);
    keepCredentials(restored, db);
    ensureSchema(restored);
    db = restored;
    saveDatabase();

    res.json({
      success: true,
      message: `Base de datos restaurada exitosamente a partir de ${safeFilename}`,
      database: { ...restored, users: restored.users.map((u: User) => stripSensitiveUserFields(u)) }
    });
  } catch (err) {
    res.status(500).json({ error: "Error al restaurar la copia de seguridad" });
  }
});

app.get("/api/backups/export", (_req, res) => {
  res.setHeader("Content-Disposition", `attachment; filename=agro_database_export_${Date.now()}.json`);
  res.setHeader("Content-Type", "application/json");
  const safeExport = {
    ...db,
    users: db.users.map((u) => stripSensitiveUserFields(u))
  };
  res.send(JSON.stringify(safeExport, null, 2));
});

app.post("/api/backups/import", (req, res) => {
  const { databaseJson } = req.body;
  if (!databaseJson || !databaseJson.users || !databaseJson.partes) {
    return res.status(400).json({ error: "Estructura de base de datos no válida para restaurar" });
  }

  try {
    // create safety snapshot
    createPeriodicSnapshot('automatico');
    keepCredentials(databaseJson, db);
    ensureSchema(databaseJson);
    db = databaseJson;
    saveDatabase();
    res.json({ success: true, message: "Base de datos importada y restaurada con éxito" });
  } catch (e) {
    res.status(500).json({ error: "Error al procesar el archivo de copia de seguridad" });
  }
});

// Periodic automated snapshot every 30 minutes
setInterval(() => {
  try {
    createPeriodicSnapshot('automatico');
    console.log("[CRON] Copia de seguridad periódica automática realizada.");
  } catch (e) {
    console.error("[CRON] Error al realizar backup automático", e);
  }
}, 30 * 60 * 1000);

// ==========================================
// VITE MIDDLEWARE & STATIC SERVING
// ==========================================
async function startServer() {
  try {
    await ensureLoaded();
    const existingBackups = fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith(".json"));
    if (existingBackups.length === 0) createPeriodicSnapshot('automatico');
  } catch (e) {
    console.error("[DB] Arranque sin base de datos; se reintentará en cada petición:", e);
  }
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith(".html")) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          res.setHeader("Pragma", "no-cache");
          res.setHeader("Expires", "0");
        }
      }
    }));
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Servidor de Gestión Agrícola Pro ejecutándose en http://0.0.0.0:${PORT}`);
  });
}

startServer();
