import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import type { 
  User, 
  Cliente, 
  Finca, 
  Maquinaria, 
  Apero,
  Cultivo, 
  TrabajoAgricola, 
  ParteTrabajo, 
  DashboardStats,
  ProcedenciaCliente,
  Fichaje
} from "./types";
import { Navbar } from "./components/Navbar";
import { LoginForm } from "./components/LoginForm";
import { MobileParteForm } from "./components/MobileParteForm";
import { DashboardView } from "./components/DashboardView";
import { PartesSupervisionView } from "./components/PartesSupervisionView";
import { MasterDataManagement } from "./components/MasterDataManagement";
import { UsersManagement } from "./components/UsersManagement";
import { ReportsAndEmailView } from "./components/ReportsAndEmailView";
import { BackupsAndSecurityView } from "./components/BackupsAndSecurityView";
import { ShareWorkersModal } from "./components/ShareWorkersModal";
import { FichajeView } from "./components/FichajeView";
import { FichajesAdminView } from "./components/FichajesAdminView";
import { OperarioHomeView } from "./components/OperarioHomeView";
import { ParteSencilloForm } from "./components/ParteSencilloForm";
import { SolicitudesView } from "./components/SolicitudesView";
import { AuditoriaView } from "./components/AuditoriaView";
import type { SolicitudCorreccion } from "../server-lib/corrections";
import { CheckCircle2, Clock, Tractor, AlertCircle } from "lucide-react";
import { saveLocalSnapshot, getLocalSnapshot, clearLocalSnapshot } from "./lib/offlineSync";
import { reconcileClientsAndFincas } from "./lib/reconcileData";
import { stripSensitiveUserFields } from "./lib/passwordUtils";

function getSafeStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setSafeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore iframe storage restriction
  }
}

function removeSafeStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore iframe storage restriction
  }
}

export default function App() {
  // Restore logged in user session (sanitized, without passwords)
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const stored = getSafeStorage("agro_user");
      if (!stored) return null;
      const parsed = JSON.parse(stored);
      return parsed ? (stripSensitiveUserFields(parsed) as User) : null;
    } catch {
      return null;
    }
  });

  // Immediate hydration from localStorage cache while Firestore loads
  const initialSnap = useMemo(() => {
    try {
      return getLocalSnapshot();
    } catch {
      return null;
    }
  }, []);

  const [currentTab, setCurrentTab] = useState<string>(() => {
    try {
      const stored = getSafeStorage("agro_user");
      const u = stored ? JSON.parse(stored) : null;
      return u?.role && u.role !== "admin" ? "operario-inicio" : "dashboard";
    } catch {
      return "dashboard";
    }
  });
  const [loading, setLoading] = useState<boolean>(() => !initialSnap || (initialSnap.clientes.length === 0 && initialSnap.fincas.length === 0));
  const [notification, setNotification] = useState<string | null>(null);
  const [errorNotification, setErrorNotification] = useState<string | null>(null);

  // Core Data Collections initialized from cache until cloud responds
  const [partes, setPartes] = useState<ParteTrabajo[]>(() => initialSnap?.partes || []);
  const [clientes, setClientes] = useState<Cliente[]>(() => initialSnap?.clientes || []);
  const [fincas, setFincas] = useState<Finca[]>(() => initialSnap?.fincas || []);
  const [maquinaria, setMaquinaria] = useState<Maquinaria[]>(() => initialSnap?.maquinaria || []);
  const [aperos, setAperos] = useState<Apero[]>(() => initialSnap?.aperos || []);
  const [cultivos, setCultivos] = useState<Cultivo[]>(() => initialSnap?.cultivos || []);
  const [labores, setLabores] = useState<TrabajoAgricola[]>(() => initialSnap?.labores || []);
  const [procedencias, setProcedencias] = useState<ProcedenciaCliente[]>(() => initialSnap?.procedencias || []);
  const [users, setUsers] = useState<User[]>(() => initialSnap?.users || []);
  const [fichajes, setFichajes] = useState<Fichaje[]>([]);
  const [solicitudes, setSolicitudes] = useState<SolicitudCorreccion[]>([]);
  const [lastBackupTime, setLastBackupTime] = useState<string>("");
  const [isShareWorkersOpen, setIsShareWorkersOpen] = useState<boolean>(false);

  // References to preserve authoritative raw collections for bidirectional reconciliation
  const rawClientesRef = useRef<Cliente[]>(initialSnap?.clientes || []);
  const rawFincasRef = useRef<Finca[]>(initialSnap?.fincas || []);
  const hasLoadedFromCloudRef = useRef<boolean>(false);
  const syncEpochRef = useRef<number>(0);
  const lastRefreshAtRef = useRef<number>(0);
  const latestSnapshotRef = useRef<{
    clientes: Cliente[];
    fincas: Finca[];
    maquinaria: Maquinaria[];
    aperos: Apero[];
    cultivos: Cultivo[];
    labores: TrabajoAgricola[];
    partes: ParteTrabajo[];
    procedencias: ProcedenciaCliente[];
    users: User[];
  }>({
    clientes: initialSnap?.clientes || [],
    fincas: initialSnap?.fincas || [],
    maquinaria: initialSnap?.maquinaria || [],
    aperos: initialSnap?.aperos || [],
    cultivos: initialSnap?.cultivos || [],
    labores: initialSnap?.labores || [],
    partes: initialSnap?.partes || [],
    procedencias: initialSnap?.procedencias || [],
    users: initialSnap?.users || []
  });

  const persistSnapshotPatch = useCallback(
    (patch: Partial<typeof latestSnapshotRef.current>) => {
      const merged = {
        ...latestSnapshotRef.current,
        ...patch
      };
      merged.users = (merged.users || []).map(stripSensitiveUserFields) as User[];
      latestSnapshotRef.current = merged;
      saveLocalSnapshot(merged, true);
    },
    []
  );

  // Compute live DashboardStats dynamically from Firestore state
  const stats = useMemo<DashboardStats>(() => {
    const todayStr = new Date().toISOString().split("T")[0];
    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth();

    const partesMes = partes.filter((p) => {
      const d = new Date(p.fecha);
      return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
    });

    const totalHorasMes = partesMes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0);
    const totalHaMes = partesMes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0);
    const partesHoy = partes.filter((p) => p.fecha === todayStr).length;

    const workerMap: Record<
      string,
      { operarioId: string; nombre: string; totalHoras: number; totalHa: number; partesCount: number }
    > = {};

    users
      .filter((u) => u.role !== "admin" && u.active)
      .forEach((w) => {
        workerMap[w.id] = {
          operarioId: w.id,
          nombre: w.name,
          totalHoras: 0,
          totalHa: 0,
          partesCount: 0
        };
      });

    partes.forEach((p) => {
      if (!workerMap[p.operarioId]) {
        workerMap[p.operarioId] = {
          operarioId: p.operarioId,
          nombre: p.operarioNombre,
          totalHoras: 0,
          totalHa: 0,
          partesCount: 0
        };
      }
      workerMap[p.operarioId].totalHoras += p.horasTrabajadas || 0;
      workerMap[p.operarioId].totalHa += p.hectareasTrabajadas || 0;
      workerMap[p.operarioId].partesCount += 1;
    });

    const evolucionSemanal: { dia: string; fecha: string; horas: number; hectareas: number }[] = [];
    const days = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateKey = d.toISOString().split("T")[0];
      const dayName = days[d.getDay()];

      const dayPartes = partes.filter((p) => p.fecha === dateKey);
      const horas = dayPartes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0);
      const hectareas = dayPartes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0);

      evolucionSemanal.push({
        dia: `${dayName} ${d.getDate()}`,
        fecha: dateKey,
        horas: Number(horas.toFixed(1)),
        hectareas: Number(hectareas.toFixed(1))
      });
    }

    const laborCountMap: Record<string, number> = {};
    partes.forEach((p) => {
      const labor = (p.laborNombre || "Otros").split("(")[0].trim();
      laborCountMap[labor] = (laborCountMap[labor] || 0) + (p.hectareasTrabajadas || p.horasTrabajadas || 1);
    });

    const distribucionLabores = Object.entries(laborCountMap)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, value]) => ({ name, value: Number(value.toFixed(1)) }));

    return {
      totalHorasMes: Number(totalHorasMes.toFixed(1)),
      totalHaMes: Number(totalHaMes.toFixed(1)),
      totalPartesMes: partesMes.length,
      partesHoy,
      operariosActivos: users.filter((u) => u.role !== "admin" && u.active).length,
      clientesActivos: clientes.length,
      rendimientoPorOperario: Object.values(workerMap),
      evolucionSemanal,
      distribucionLabores
    };
  }, [partes, users, clientes]);

  // Authoritative reconciliation: never resurrects removed links or drops co-owners
  const updateReconciledData = useCallback((nextClientes?: Cliente[], nextFincas?: Finca[]) => {
    if (nextClientes !== undefined && Array.isArray(nextClientes)) {
      rawClientesRef.current = nextClientes;
    }
    if (nextFincas !== undefined && Array.isArray(nextFincas)) {
      rawFincasRef.current = nextFincas;
    }

    const { reconciledClientes, reconciledFincas } = reconcileClientsAndFincas(
      rawClientesRef.current,
      rawFincasRef.current
    );

    setClientes(reconciledClientes);
    setFincas(reconciledFincas);
    persistSnapshotPatch({
      clientes: reconciledClientes,
      fincas: reconciledFincas
    });
  }, [persistSnapshotPatch]);

  const handleDirectUpdate = useCallback(
    (catalogKey: string, item: any, affectedFincas?: Finca[], affectedClientes?: Cliente[]) => {
      // Invalidate any in-flight refreshAllData read started before this mutation
      syncEpochRef.current += 1;

      if (catalogKey === "clientes") {
        const currentC = rawClientesRef.current;
        const nextClientes = currentC.some((c) => c.id === item.id)
          ? currentC.map((c) => (c.id === item.id ? { ...c, ...item } : c))
          : [item, ...currentC];

        let nextFincas = rawFincasRef.current;
        if (Array.isArray(affectedFincas) && affectedFincas.length > 0) {
          const affMap = new Map(affectedFincas.map((f) => [f.id, f]));
          nextFincas = nextFincas.map((f) => affMap.get(f.id) || f);
        }
        updateReconciledData(nextClientes, nextFincas);
      } else if (catalogKey === "fincas") {
        const currentF = rawFincasRef.current;
        const nextFincas = currentF.some((f) => f.id === item.id)
          ? currentF.map((f) => (f.id === item.id ? { ...f, ...item } : f))
          : [item, ...currentF];

        let nextClientes = rawClientesRef.current;
        if (Array.isArray(affectedClientes) && affectedClientes.length > 0) {
          const affMap = new Map(affectedClientes.map((c) => [c.id, c]));
          nextClientes = nextClientes.map((c) => affMap.get(c.id) || c);
        }
        updateReconciledData(nextClientes, nextFincas);
      } else if (catalogKey === "maquinaria") {
        setMaquinaria((prev) => {
          const next = prev.some((m) => m.id === item.id) ? prev.map((m) => (m.id === item.id ? item : m)) : [item, ...prev];
          persistSnapshotPatch({ maquinaria: next });
          return next;
        });
      } else if (catalogKey === "aperos") {
        setAperos((prev) => {
          const next = prev.some((a) => a.id === item.id) ? prev.map((a) => (a.id === item.id ? item : a)) : [item, ...prev];
          persistSnapshotPatch({ aperos: next });
          return next;
        });
      } else if (catalogKey === "cultivos") {
        setCultivos((prev) => {
          const next = prev.some((cu) => cu.id === item.id) ? prev.map((cu) => (cu.id === item.id ? item : cu)) : [item, ...prev];
          persistSnapshotPatch({ cultivos: next });
          return next;
        });
      } else if (catalogKey === "labores") {
        setLabores((prev) => {
          const next = prev.some((l) => l.id === item.id) ? prev.map((l) => (l.id === item.id ? item : l)) : [item, ...prev];
          persistSnapshotPatch({ labores: next });
          return next;
        });
      } else if (catalogKey === "procedencias") {
        setProcedencias((prev) => {
          const next = prev.some((pr) => pr.id === item.id) ? prev.map((pr) => (pr.id === item.id ? item : pr)) : [item, ...prev];
          persistSnapshotPatch({ procedencias: next });
          return next;
        });
      } else if (catalogKey === "users") {
        const safeUser = stripSensitiveUserFields(item) as User;
        setUsers((prev) => {
          const next = prev.some((u) => u.id === safeUser.id)
            ? prev.map((u) => (u.id === safeUser.id ? { ...u, ...safeUser } : u))
            : [safeUser, ...prev];
          persistSnapshotPatch({ users: next });
          return next;
        });
      }
    },
    [updateReconciledData, persistSnapshotPatch]
  );

  const handleDirectDelete = useCallback(
    (catalogKey: string, ids: string[]) => {
      syncEpochRef.current += 1;
      const idSet = new Set(ids);
      if (catalogKey === "clientes") {
        const nextClientes = rawClientesRef.current.filter((c) => !idSet.has(c.id));
        updateReconciledData(nextClientes, undefined);
      } else if (catalogKey === "fincas") {
        const nextFincas = rawFincasRef.current.filter((f) => !idSet.has(f.id));
        const nextClientes = rawClientesRef.current.map((c) =>
          Array.isArray(c.fincasIds) ? { ...c, fincasIds: c.fincasIds.filter((fid) => !idSet.has(fid)) } : c
        );
        updateReconciledData(nextClientes, nextFincas);
      } else if (catalogKey === "maquinaria") {
        setMaquinaria((prev) => {
          const next = prev.filter((m) => !idSet.has(m.id));
          persistSnapshotPatch({ maquinaria: next });
          return next;
        });
      } else if (catalogKey === "aperos") {
        setAperos((prev) => {
          const next = prev.filter((a) => !idSet.has(a.id));
          persistSnapshotPatch({ aperos: next });
          return next;
        });
      } else if (catalogKey === "cultivos") {
        setCultivos((prev) => {
          const next = prev.filter((cu) => !idSet.has(cu.id));
          persistSnapshotPatch({ cultivos: next });
          return next;
        });
      } else if (catalogKey === "labores") {
        setLabores((prev) => {
          const next = prev.filter((l) => !idSet.has(l.id));
          persistSnapshotPatch({ labores: next });
          return next;
        });
      } else if (catalogKey === "procedencias") {
        setProcedencias((prev) => {
          const next = prev.filter((pr) => !idSet.has(pr.id));
          persistSnapshotPatch({ procedencias: next });
          return next;
        });
      } else if (catalogKey === "users") {
        setUsers((prev) => {
          const next = prev.filter((u) => !idSet.has(u.id));
          persistSnapshotPatch({ users: next });
          return next;
        });
      }
    },
    [updateReconciledData, persistSnapshotPatch]
  );

  // Centralized data loader: Firestore is the single authoritative source of truth
  // TODOS los datos vienen del servidor (que los guarda en la nube); el navegador no habla con Firestore.
  const refreshAllData = useCallback(async () => {
    if (!getSafeStorage("agro_token")) {
      setLoading(false);
      return;
    }
    const myEpoch = ++syncEpochRef.current;
    lastRefreshAtRef.current = Date.now();

    let isAdminUser = false;
    try {
      isAdminUser = JSON.parse(getSafeStorage("agro_user") || "null")?.role === "admin";
    } catch { /* sesión ilegible */ }

    const getJson = async <T,>(url: string): Promise<T | null> => {
      try {
        const r = await fetch(url);
        return r.ok ? ((await r.json()) as T) : null;
      } catch {
        return null;
      }
    };

    try {
      const [pData, cData, fData, mData, aData, cuData, lData, prData, uData, fiData, soData] = await Promise.all([
        getJson<ParteTrabajo[]>("/api/partes"),
        getJson<Cliente[]>("/api/clientes"),
        getJson<Finca[]>("/api/fincas"),
        getJson<Maquinaria[]>("/api/maquinaria"),
        getJson<Apero[]>("/api/aperos"),
        getJson<Cultivo[]>("/api/cultivos"),
        getJson<TrabajoAgricola[]>("/api/labores"),
        getJson<ProcedenciaCliente[]>("/api/procedencias"),
        isAdminUser ? getJson<User[]>("/api/users") : Promise.resolve(null),
        getJson<Fichaje[]>("/api/fichajes"),
        getJson<SolicitudCorreccion[]>("/api/solicitudes")
      ]);

      // Descartar respuestas viejas si ya empezó un cambio o una recarga más reciente
      if (myEpoch !== syncEpochRef.current) return;

      // Servidor inalcanzable: se muestra la última copia local solo si todavía no se había cargado nada
      if (pData === null && cData === null && fData === null) {
        if (!hasLoadedFromCloudRef.current) {
          const localSnap = getLocalSnapshot();
          if (localSnap) {
            rawClientesRef.current = localSnap.clientes || [];
            rawFincasRef.current = localSnap.fincas || [];
            const { reconciledClientes, reconciledFincas } = reconcileClientsAndFincas(rawClientesRef.current, rawFincasRef.current);
            setPartes(localSnap.partes || []);
            setClientes(reconciledClientes);
            setFincas(reconciledFincas);
            setMaquinaria(localSnap.maquinaria || []);
            setAperos(localSnap.aperos || []);
            setCultivos(localSnap.cultivos || []);
            setLabores(localSnap.labores || []);
            setProcedencias(localSnap.procedencias || []);
          }
        }
        return;
      }

      hasLoadedFromCloudRef.current = true;
      const snapshotPatch: Partial<typeof latestSnapshotRef.current> = {};

      if (pData !== null) {
        const sortedPartes = [...pData].sort(
          (a, b) => (b.fecha || "").localeCompare(a.fecha || "") || (b.createdAt || "").localeCompare(a.createdAt || "")
        );
        setPartes(sortedPartes);
        snapshotPatch.partes = sortedPartes;
      }
      if (cData !== null || fData !== null) {
        if (cData !== null) rawClientesRef.current = cData;
        if (fData !== null) rawFincasRef.current = fData;
        const { reconciledClientes: cleanClientes, reconciledFincas: cleanFincas } = reconcileClientsAndFincas(
          rawClientesRef.current,
          rawFincasRef.current
        );
        setClientes(cleanClientes);
        setFincas(cleanFincas);
        snapshotPatch.clientes = cleanClientes;
        snapshotPatch.fincas = cleanFincas;
      }
      if (mData !== null) { setMaquinaria(mData); snapshotPatch.maquinaria = mData; }
      if (aData !== null) { setAperos(aData); snapshotPatch.aperos = aData; }
      if (cuData !== null) { setCultivos(cuData); snapshotPatch.cultivos = cuData; }
      if (lData !== null) { setLabores(lData); snapshotPatch.labores = lData; }
      if (prData !== null) { setProcedencias(prData); snapshotPatch.procedencias = prData; }
      if (uData !== null) {
        const safeUsers = uData.map(stripSensitiveUserFields) as User[];
        setUsers(safeUsers);
        snapshotPatch.users = safeUsers;
      }
      if (fiData !== null) setFichajes(fiData);
      if (soData !== null) setSolicitudes(soData);

      persistSnapshotPatch(snapshotPatch);

      if (isAdminUser) {
        fetch("/api/backups/list")
          .then((r) => (r.ok ? r.json() : null))
          .then((bData) => {
            if (bData?.lastBackup) setLastBackupTime(bData.lastBackup);
          })
          .catch(() => {});
      }
    } catch (err) {
      console.error("Error al cargar los datos del servidor:", err);
    } finally {
      setLoading(false);
    }
  }, [persistSnapshotPatch]);

  // Sesión caducada o no válida (el servidor respondió 401): volver a la pantalla de entrada
  useEffect(() => {
    const onExpired = () => {
      handleLogout();
      setErrorNotification("Su sesión ha caducado. Vuelva a entrar con su usuario y contraseña.");
    };
    window.addEventListener("agro-session-expired", onExpired);
    return () => window.removeEventListener("agro-session-expired", onExpired);
  }, []);

  // El rol real lo dice el servidor, no lo que haya guardado el navegador
  useEffect(() => {
    if (!currentUser) return;
    fetch("/api/auth/me")
      .then(async (r) => {
        if (!r.ok) return;
        const d = await r.json();
        const safe = stripSensitiveUserFields(d.user) as User;
        setSafeStorage("agro_user", JSON.stringify(safe));
        setCurrentUser((prev) => (prev && (prev.role !== safe.role || prev.name !== safe.name) ? safe : prev));
      })
      .catch(() => {});
  }, [currentUser?.id]);

  // Datos siempre del servidor (única fuente de verdad): al entrar, cada 30 s y al volver a la pestaña
  useEffect(() => {
    if (!currentUser) return;
    refreshAllData();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refreshAllData();
    }, 30000);
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshAllData();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [currentUser?.id, refreshAllData]);

  // Adjust initial tab according to role
  useEffect(() => {
    if (currentUser) {
      if (currentUser.role !== "admin" && !["operario-inicio","fichaje","nuevo-parte","mis-partes","mi-rendimiento","correcciones"].includes(currentTab)) {
        setCurrentTab("operario-inicio");
      }
    }
  }, [currentUser]);

  const handleLoginSuccess = (user: User, token: string) => {
    const safeUser = stripSensitiveUserFields(user) as User;
    setCurrentUser(safeUser);
    setSafeStorage("agro_user", JSON.stringify(safeUser));
    setSafeStorage("agro_token", token);
    setCurrentTab(safeUser.role === "admin" ? "dashboard" : "operario-inicio");
    refreshAllData();
  };

  const handleLogout = () => {
    setCurrentUser(null);
    removeSafeStorage("agro_user");
    removeSafeStorage("agro_token");
    // En un móvil compartido no debe quedar nada del usuario anterior
    try { clearLocalSnapshot(); } catch { /* sin acceso al almacenamiento */ }
    setPartes([]); setClientes([]); setFincas([]); setUsers([]); setFichajes([]); setSolicitudes([]);
    hasLoadedFromCloudRef.current = false;
  };

  const readError = async (res: Response, fallback: string) => {
    const body: any = await res.json().catch(() => ({}));
    return (body && body.error) || fallback;
  };

  const handleParteCreated = async (newParte: ParteTrabajo) => {
    setErrorNotification(null);
    syncEpochRef.current += 1;
    let res: Response;
    try {
      res = await fetch("/api/partes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newParte)
      });
    } catch {
      throw new Error("Sin conexión con el servidor: el parte NO se ha guardado. Lo escrito sigue en pantalla; compruebe la cobertura y pulse de nuevo en Guardar.");
    }
    if (!res.ok) {
      throw new Error(await readError(res, "El servidor no pudo guardar el parte. Lo escrito sigue en pantalla; inténtelo de nuevo."));
    }
    const saved: any = await res.json();
    const { affectedCliente: _ac, affectedFinca: _af, ...finalParte } = saved;

    syncEpochRef.current += 1;
    setPartes((prev) => {
      const next = [finalParte as ParteTrabajo, ...prev.filter((p) => p.id !== finalParte.id)];
      persistSnapshotPatch({ partes: next });
      return next;
    });
    setNotification(`¡Parte ${finalParte.numeroParte} guardado con éxito!`);
    setTimeout(() => setNotification(null), 4000);

    refreshAllData();

    if (currentUser?.role === "admin") {
      setCurrentTab("supervision");
    } else {
      setCurrentTab("mis-partes");
    }
  };

  const handleParteDeleted = async (id: string) => {
    setErrorNotification(null);
    const motivo = window.prompt("Motivo de la eliminación (queda registrado en el historial de auditoría):", "");
    if (motivo === null) throw new Error("Eliminación cancelada.");
    syncEpochRef.current += 1;
    let res: Response;
    try {
      res = await fetch(`/api/partes/${id}?motivo=${encodeURIComponent(motivo.trim())}`, { method: "DELETE" });
    } catch {
      setErrorNotification("Sin conexión con el servidor: el parte NO se ha eliminado.");
      setTimeout(() => setErrorNotification(null), 5000);
      throw new Error("Sin conexión con el servidor.");
    }
    if (!res.ok) {
      const msg = await readError(res, "No se pudo eliminar el parte en el servidor.");
      setErrorNotification(msg);
      setTimeout(() => setErrorNotification(null), 5000);
      throw new Error(msg);
    }
    syncEpochRef.current += 1;
    setPartes((prev) => {
      const next = prev.filter((p) => p.id !== id);
      persistSnapshotPatch({ partes: next });
      return next;
    });
    setNotification("Parte de trabajo eliminado (queda constancia en el historial).");
    setTimeout(() => setNotification(null), 3000);
  };

  const handleParteUpdated = async (updatedParte: ParteTrabajo) => {
    setErrorNotification(null);
    syncEpochRef.current += 1;
    let res: Response;
    try {
      res = await fetch(`/api/partes/${updatedParte.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedParte)
      });
    } catch {
      throw new Error("Sin conexión con el servidor: los cambios NO se han guardado.");
    }
    if (!res.ok) throw new Error(await readError(res, "No se pudieron guardar los cambios del parte."));
    const saved: ParteTrabajo = await res.json();
    syncEpochRef.current += 1;
    setPartes((prev) => {
      const next = prev.map((p) => (p.id === saved.id ? saved : p));
      persistSnapshotPatch({ partes: next });
      return next;
    });
  };

  // ---- Fichajes (la hora la pone el servidor) ----
  const handleFichar = async (
    accion: "entrada" | "salida",
    payload: { lat: number | null; lng: number | null; precisionM: number | null; estado: string; observaciones?: string }
  ): Promise<Fichaje> => {
    let res: Response;
    try {
      res = await fetch(`/api/fichajes/${accion}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
    } catch {
      throw new Error("Sin conexión con el servidor: el fichaje NO se ha registrado. Compruebe la cobertura e inténtelo de nuevo.");
    }
    if (!res.ok) throw new Error(await readError(res, "No se pudo registrar el fichaje."));
    const saved: Fichaje = await res.json();
    setFichajes((prev) => [saved, ...prev.filter((f) => f.id !== saved.id)]);
    return saved;
  };

  const handleSaveFichajeAdmin = async (f: Fichaje, motivo: string) => {
    const isEdit = fichajes.some((x) => x.id === f.id);
    const res = await fetch(isEdit ? `/api/fichajes/${f.id}` : "/api/fichajes", {
      method: isEdit ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operarioId: f.operarioId,
        fecha: f.fecha,
        horaEntrada: f.horaEntrada || "",
        fechaSalida: f.fechaSalida || null,
        horaSalida: f.horaSalida || "",
        observaciones: f.observaciones || "",
        motivo
      })
    });
    if (!res.ok) throw new Error(await readError(res, "No se pudo guardar el fichaje."));
    const saved: Fichaje = await res.json();
    setFichajes((prev) => (isEdit ? prev.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...prev]));
  };

  const handleDeleteFichajeAdmin = async (id: string, motivo: string) => {
    const res = await fetch(`/api/fichajes/${id}?motivo=${encodeURIComponent(motivo)}`, { method: "DELETE" });
    if (!res.ok) throw new Error(await readError(res, "No se pudo eliminar el fichaje."));
    setFichajes((prev) => prev.filter((x) => x.id !== id));
  };

  // ---- Solicitudes de corrección ----
  const handleCrearSolicitud = async (parteId: string, motivo: string) => {
    const res = await fetch("/api/solicitudes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parteId, motivo })
    });
    if (!res.ok) throw new Error(await readError(res, "No se pudo enviar la solicitud."));
    const saved: SolicitudCorreccion = await res.json();
    setSolicitudes((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
  };

  const handleResolverSolicitud = async (id: string, decision: "aceptada" | "rechazada", respuesta: string) => {
    const res = await fetch(`/api/solicitudes/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision, respuesta })
    });
    if (!res.ok) throw new Error(await readError(res, "No se pudo resolver la solicitud."));
    const saved: SolicitudCorreccion = await res.json();
    setSolicitudes((prev) => prev.map((s) => (s.id === saved.id ? saved : s)));
  };

  // If not logged in, render authentication view
  if (!currentUser) {
    return <LoginForm onLoginSuccess={handleLoginSuccess} users={users} />;
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-800">
      {/* Top Application Navbar */}
      <Navbar
        currentUser={currentUser}
        currentTab={currentTab}
        onTabChange={setCurrentTab}
        onLogout={handleLogout}
        lastBackupTime={lastBackupTime}
        onOpenShareWorkers={() => setIsShareWorkersOpen(true)}
      />

      {/* Persistent Notification Banner */}
      {notification && (
        <div className="bg-emerald-600 text-white px-4 py-2.5 text-center text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-sm animate-fade-in">
          <CheckCircle2 className="w-4 h-4" />
          <span>{notification}</span>
        </div>
      )}
      {errorNotification && (
        <div className="bg-red-600 text-white px-4 py-2.5 text-center text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 shadow-sm animate-fade-in">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorNotification}</span>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">
        {loading ? (
          <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
            <div className="h-10 w-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs sm:text-sm font-medium text-slate-500">
              Cargando base de datos agrícola centralizada...
            </p>
          </div>
        ) : (
          <>
            {/* Admin Dashboard */}
            {currentUser.role === "admin" && currentTab === "dashboard" && (
              <DashboardView
                stats={stats}
                partes={partes}
                users={users}
                onNavigateToPartes={() => setCurrentTab("supervision")}
                onNavigateToNuevoParte={() => setCurrentTab("nuevo-parte")}
              />
            )}

            {/* Work Parts Supervision & Filterable Log */}
            {(currentTab === "supervision" || (currentUser.role !== "admin" && currentTab === "mis-partes")) && (
              <PartesSupervisionView
                partes={partes}
                clientes={clientes}
                fincas={fincas}
                maquinaria={maquinaria}
                aperos={aperos}
                cultivos={cultivos}
                labores={labores}
                users={users}
                onParteDeleted={handleParteDeleted}
                onParteUpdated={handleParteUpdated}
                onNavigateToNuevoParte={() => setCurrentTab("nuevo-parte")}
                currentUser={currentUser}
                onSolicitarCorreccion={() => setCurrentTab("correcciones")}
                onOpenShareWorkers={() => setIsShareWorkersOpen(true)}
              />
            )}

            {/* Mobile-first Parte de Trabajo Input */}
            {(currentTab === "nuevo-parte" || (currentUser.role !== "admin" && currentTab === "dashboard")) && (
              currentUser.role === "operario" ? (
                <ParteSencilloForm currentUser={currentUser} labores={labores} onParteCreated={handleParteCreated} />
              ) : (
                <MobileParteForm
                  currentUser={currentUser}
                  clientes={clientes}
                  fincas={fincas}
                  maquinaria={maquinaria}
                  aperos={aperos}
                  cultivos={cultivos}
                  labores={currentUser.role === "admin" ? labores : labores.filter((l) => l.activo !== false)}
                  users={users}
                  onParteCreated={handleParteCreated}
                />
              )
            )}

            {/* Worker Weekly Summary (for operario role) */}
            {currentUser.role !== "admin" && currentTab === "mi-rendimiento" && (
              <div className="space-y-6">
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
                  <div className="flex items-center gap-3 mb-2">
                    <div className="h-10 w-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">Mi Rendimiento en Campo</h2>
                      <p className="text-xs text-slate-500">Resumen personal de jornadas y horas registradas</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5">
                    <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-100">
                      <span className="text-xs text-emerald-700 font-semibold block">Total Partes Realizados</span>
                      <span className="text-2xl font-black text-emerald-900">
                        {partes.filter(p => p.operarioId === currentUser.id).length}
                      </span>
                    </div>
                    <div className="p-4 bg-sky-50 rounded-xl border border-sky-100">
                      <span className="text-xs text-sky-700 font-semibold block">Total Horas Acumuladas</span>
                      <span className="text-2xl font-black text-sky-900">
                        {partes.filter(p => p.operarioId === currentUser.id).reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0).toFixed(1)} h
                      </span>
                    </div>
                    <div className="p-4 bg-purple-50 rounded-xl border border-purple-100">
                      <span className="text-xs text-purple-700 font-semibold block">Superficie Total Cubierta</span>
                      <span className="text-2xl font-black text-purple-900">
                        {partes.filter(p => p.operarioId === currentUser.id).reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0).toFixed(1)} Ha
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">Últimas labores registradas por mí</h3>
                  <div className="space-y-2">
                    {partes.filter(p => p.operarioId === currentUser.id).slice(0, 5).map(p => (
                      <div key={p.id} className="p-3 bg-slate-50 rounded-xl flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-slate-900 block">{p.laborNombre}</span>
                          <span className="text-slate-500">{p.fincaNombre} ({p.clienteNombre}) - {p.fecha}</span>
                        </div>
                        <div className="text-right font-mono font-bold text-emerald-700">
                          {p.horasTrabajadas}h / {p.hectareasTrabajadas} Ha
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Trabajador: inicio sencillo (fichar, parte, mis partes) */}
            {currentUser.role !== "admin" && currentTab === "operario-inicio" && (
              <OperarioHomeView
                currentUser={currentUser}
                fichajes={fichajes}
                partes={partes}
                onGoToFichaje={() => setCurrentTab("fichaje")}
                onGoToNuevoParte={() => setCurrentTab("nuevo-parte")}
                onGoToMisPartes={() => setCurrentTab("mis-partes")}
                onGoToMiResumen={() => setCurrentTab("mi-rendimiento")}
              />
            )}

            {/* Fichaje de entrada/salida (hora oficial del servidor) */}
            {currentUser.role !== "admin" && currentTab === "fichaje" && (
              <FichajeView
                currentUser={currentUser}
                fichajes={fichajes}
                onFichar={handleFichar}
                onBackHome={() => setCurrentTab("operario-inicio")}
              />
            )}

            {/* Admin: control de fichajes */}
            {currentUser.role === "admin" && currentTab === "fichajes-admin" && (
              <FichajesAdminView
                fichajes={fichajes}
                users={users}
                onSaveFichaje={handleSaveFichajeAdmin}
                onDeleteFichaje={handleDeleteFichajeAdmin}
              />
            )}

            {/* Solicitudes de corrección de partes */}
            {currentTab === "correcciones" && (
              <SolicitudesView
                currentUser={currentUser}
                partes={partes}
                solicitudes={solicitudes}
                onCreate={handleCrearSolicitud}
                onResolve={handleResolverSolicitud}
                onGoToPartes={() => setCurrentTab("supervision")}
              />
            )}

            {/* Admin: historial de auditoría */}
            {currentUser.role === "admin" && currentTab === "auditoria" && <AuditoriaView />}

            {/* Admin: Operarios y Accesos */}
            {currentUser.role === "admin" && currentTab === "usuarios" && (
              <UsersManagement
                users={users}
                partes={partes}
                onRefreshUsers={refreshAllData}
                onDirectUpdate={handleDirectUpdate}
                onDirectDelete={handleDirectDelete}
              />
            )}

            {/* Admin: Altas y Catálogos (Excel / Manual) */}
            {currentUser.role === "admin" && currentTab === "catalogos" && (
              <MasterDataManagement
                clientes={clientes}
                fincas={fincas}
                maquinaria={maquinaria}
                aperos={aperos}
                cultivos={cultivos}
                labores={labores}
                procedencias={procedencias}
                users={users}
                onRefreshData={refreshAllData}
                onDirectUpdate={handleDirectUpdate}
                onDirectDelete={handleDirectDelete}
              />
            )}

            {/* Admin: Informes de Clientes y Envío por Correo */}
            {currentUser.role === "admin" && currentTab === "informes" && (
              <ReportsAndEmailView
                partes={partes}
                clientes={clientes}
                users={users}
              />
            )}

            {/* Admin: Seguridad y Backups */}
            {currentUser.role === "admin" && currentTab === "seguridad" && (
              <BackupsAndSecurityView
                onDatabaseRestored={refreshAllData}
                onOpenShareWorkers={() => setIsShareWorkersOpen(true)}
              />
            )}
          </>
        )}
      </main>

      {/* Share Mobile App URL Modal */}
      <ShareWorkersModal
        isOpen={isShareWorkersOpen}
        onClose={() => setIsShareWorkersOpen(false)}
        users={users}
      />

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-4 px-6 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Tractor className="w-4 h-4 text-emerald-600" />
            <span className="font-bold text-slate-700">Gestión Agrícola Pro</span>
            <span>— Sistema Centralizado de Partes de Trabajo</span>
          </div>
          <div className="flex items-center gap-4 text-slate-400">
            <span>Base de datos segura</span>
            <span>•</span>
            <span>Copias automáticas cada 30 min</span>
            <span>•</span>
            <span>Exportación Excel & PDF</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
