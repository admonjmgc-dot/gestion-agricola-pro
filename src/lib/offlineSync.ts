import type { Cliente, Finca, Maquinaria, Apero, Cultivo, TrabajoAgricola, ParteTrabajo, ProcedenciaCliente, User, Fichaje } from "../types";

export interface LocalDatabaseSnapshot {
  clientes: Cliente[];
  fincas: Finca[];
  maquinaria: Maquinaria[];
  aperos: Apero[];
  cultivos: Cultivo[];
  labores: TrabajoAgricola[];
  partes: ParteTrabajo[];
  fichajes?: Fichaje[];
  procedencias: ProcedenciaCliente[];
  users: User[];
  lastUpdated: string;
  hasCustomChanges: boolean;
}

const STORAGE_KEY = "agro_offline_secure_snapshot_v1";

export const DEMO_IDS = {
  partes: new Set(["pt-101", "pt-102", "pt-103", "pt-104", "pt-105", "pt-106"]),
  clientes: new Set(["cli-1", "cli-2", "cli-3", "cli-4"]),
  fincas: new Set(["fin-1", "fin-2", "fin-3", "fin-4", "fin-5"]),
  maquinaria: new Set(["maq-1", "maq-2", "maq-3", "maq-4", "maq-5", "maq-7"]),
  aperos: new Set(["ape-1", "ape-2", "ape-3", "ape-4", "ape-5", "ape-6", "ape-7"]),
  users: new Set(["usr-juan", "usr-carlos", "usr-antonio", "usr-juan-perez"])
};

// Helper to sanitize any snapshot removing example artifacts
export function sanitizeSnapshot(snapshot: LocalDatabaseSnapshot): LocalDatabaseSnapshot {
  return {
    ...snapshot,
    partes: (snapshot.partes || []).filter(p => !DEMO_IDS.partes.has(p.id)),
    clientes: (snapshot.clientes || []).filter(c => !DEMO_IDS.clientes.has(c.id)),
    fincas: (snapshot.fincas || []).filter(f => !DEMO_IDS.fincas.has(f.id)),
    maquinaria: (snapshot.maquinaria || []).filter(m => !DEMO_IDS.maquinaria.has(m.id)),
    aperos: (snapshot.aperos || []).filter(a => !DEMO_IDS.aperos.has(a.id)),
    users: (snapshot.users || []).filter(u => !DEMO_IDS.users.has(u.id))
  };
}

export function clearLocalSnapshot(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    // Ignore storage restrictions
  }
}

// Helper to check if the current client list matches the default demo clients
export function isDefaultDemoClientList(clientes: Cliente[]): boolean {
  if (clientes.length === 0) return false;
  // Default demo clients: cli-1, cli-2, cli-3, cli-4
  const demoIds = DEMO_IDS.clientes;
  return clientes.length === 4 && clientes.every(c => demoIds.has(c.id));
}

// Save snapshot to browser's persistent localStorage
export function saveLocalSnapshot(data: Omit<LocalDatabaseSnapshot, "lastUpdated" | "hasCustomChanges">, hasCustomChanges = true): void {
  try {
    const snapshot: LocalDatabaseSnapshot = {
      ...data,
      lastUpdated: new Date().toISOString(),
      hasCustomChanges
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch (err) {
    console.warn("[OfflineSync] No se pudo guardar snapshot local en localStorage:", err);
  }
}

// Retrieve snapshot from browser's persistent localStorage
export function getLocalSnapshot(): LocalDatabaseSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.clientes)) {
      return parsed as LocalDatabaseSnapshot;
    }
    return null;
  } catch (err) {
    console.error("[OfflineSync] Error al leer snapshot local:", err);
    return null;
  }
}

// Export database as downloadable JSON file to user's computer
export function downloadDatabaseJsonBackup(data: any): void {
  try {
    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStr = new Date().toISOString().split("T")[0];
    a.href = url;
    a.download = `Copia_Seguridad_AgroGestion_${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error("[OfflineSync] Error al descargar copia:", err);
  }
}
