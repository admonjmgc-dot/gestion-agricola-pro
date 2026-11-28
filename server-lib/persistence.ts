// Guardado duradero en Firestore. El disco del servidor en la nube se borra al reiniciar, por eso
// todo lo importante se escribe aquí y el servidor no responde "guardado" hasta que está escrito.
export const PERSISTED_COLLECTIONS = [
  "users", "clientes", "fincas", "maquinaria", "aperos", "cultivos", "labores", "partes",
  "emails", "procedencias", "fichajes", "solicitudes", "auditoria"
] as const;

export type Op = { type: "set" | "delete"; coll: string; id: string; data?: any; sig?: string };

export function stableStringify(v: any): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return "[" + v.map(stableStringify).join(",") + "]";
  const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(v[k])).join(",") + "}";
}

export function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Tiempo agotado (${label})`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

// Compara lo que hay en memoria con lo último escrito y devuelve solo las diferencias.
export function computeOps(
  getList: (collection: string) => any[] | undefined,
  persisted: Record<string, Map<string, string>>,
  collections: readonly string[] = PERSISTED_COLLECTIONS
): Op[] {
  const ops: Op[] = [];
  let seq = 0;
  for (const c of collections) {
    const list = getList(c) || [];
    if (!persisted[c]) persisted[c] = new Map();
    const prev = persisted[c];
    const seen = new Set<string>();
    for (const rec of list) {
      if (!rec.id) rec.id = `${c}-${Date.now()}-${seq++}`;
      const id = String(rec.id);
      seen.add(id);
      const sig = stableStringify(rec);
      if (prev.get(id) !== sig) ops.push({ type: "set", coll: c, id, data: JSON.parse(JSON.stringify(rec)), sig });
    }
    prev.forEach((_s, id) => { if (!seen.has(id)) ops.push({ type: "delete", coll: c, id }); });
  }
  return ops;
}

export function markCommitted(ops: Op[], persisted: Record<string, Map<string, string>>) {
  for (const op of ops) {
    if (!persisted[op.coll]) persisted[op.coll] = new Map();
    if (op.type === "set") persisted[op.coll].set(op.id, op.sig as string);
    else persisted[op.coll].delete(op.id);
  }
}

export interface RemoteStore {
  mode: "web" | "admin";
  readAll(collections: readonly string[]): Promise<Record<string, any[]>>;
  readMeta(): Promise<any>;
  commit(ops: Op[]): Promise<void>;
  writeMeta(meta: any): Promise<void>;
}

export interface FirebaseConfigLike {
  projectId: string;
  firestoreDatabaseId?: string;
  [k: string]: any;
}

const BATCH = 400;

// Modo recomendado (seguro): cuenta de servicio + firebase-admin. Permite dejar Firestore cerrado a navegadores.
async function createAdminStore(cfg: FirebaseConfigLike, serviceAccountJson: string): Promise<RemoteStore> {
  const appMod: any = await import("firebase-admin/app");
  const fsMod: any = await import("firebase-admin/firestore");
  const app = appMod.getApps().length
    ? appMod.getApp()
    : appMod.initializeApp({ credential: appMod.cert(JSON.parse(serviceAccountJson)), projectId: cfg.projectId });
  const fdb = cfg.firestoreDatabaseId ? fsMod.getFirestore(app, cfg.firestoreDatabaseId) : fsMod.getFirestore(app);
  return {
    mode: "admin",
    async readAll(collections) {
      const out: Record<string, any[]> = {};
      await Promise.all(collections.map(async (c) => {
        const snap = await fdb.collection(c).get();
        out[c] = snap.docs.map((d: any) => ({ ...d.data(), id: d.id }));
      }));
      return out;
    },
    async readMeta() {
      const d = await fdb.collection("_system").doc("server_meta").get();
      return d.exists ? d.data() : {};
    },
    async commit(ops) {
      for (let i = 0; i < ops.length; i += BATCH) {
        const b = fdb.batch();
        for (const op of ops.slice(i, i + BATCH)) {
          const ref = fdb.collection(op.coll).doc(op.id);
          if (op.type === "set") b.set(ref, op.data); else b.delete(ref);
        }
        await withTimeout(b.commit(), 25000, "escritura en Firestore");
      }
    },
    async writeMeta(meta) {
      await withTimeout(fdb.collection("_system").doc("server_meta").set(meta), 25000, "escritura en Firestore");
    }
  };
}

// Modo compatible: SDK web sin identificar (el que ya usa AI Studio). Funciona, pero las reglas de Firestore
// tienen que permitir el acceso, así que no se puede cerrar la base de datos a los navegadores.
async function createWebStore(cfg: FirebaseConfigLike): Promise<RemoteStore> {
  const appMod: any = await import("firebase/app");
  const fsMod: any = await import("firebase/firestore");
  const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(cfg);
  const fdb = cfg.firestoreDatabaseId ? fsMod.getFirestore(app, cfg.firestoreDatabaseId) : fsMod.getFirestore(app);
  return {
    mode: "web",
    async readAll(collections) {
      const out: Record<string, any[]> = {};
      await Promise.all(collections.map(async (c) => {
        const snap = await fsMod.getDocs(fsMod.collection(fdb, c));
        out[c] = snap.docs.map((d: any) => ({ ...d.data(), id: d.id }));
      }));
      return out;
    },
    async readMeta() {
      const d = await fsMod.getDoc(fsMod.doc(fdb, "_system", "server_meta"));
      return d.exists() ? d.data() : {};
    },
    async commit(ops) {
      for (let i = 0; i < ops.length; i += BATCH) {
        const b = fsMod.writeBatch(fdb);
        for (const op of ops.slice(i, i + BATCH)) {
          const ref = fsMod.doc(fdb, op.coll, op.id);
          if (op.type === "set") b.set(ref, op.data); else b.delete(ref);
        }
        await withTimeout(b.commit(), 25000, "escritura en Firestore");
      }
    },
    async writeMeta(meta) {
      await withTimeout(fsMod.setDoc(fsMod.doc(fdb, "_system", "server_meta"), meta), 25000, "escritura en Firestore");
    }
  };
}

export async function createRemoteStore(cfg: FirebaseConfigLike, serviceAccountJson?: string): Promise<RemoteStore> {
  if (serviceAccountJson && serviceAccountJson.trim()) {
    try {
      return await createAdminStore(cfg, serviceAccountJson);
    } catch (e) {
      console.error("[DB] No se pudo iniciar firebase-admin; se usa el modo compatible:", e);
    }
  }
  return createWebStore(cfg);
}
