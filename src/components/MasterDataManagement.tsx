import React, { useState, useRef } from "react";
import { 
  Building2, 
  MapPin, 
  Tractor, 
  Wheat, 
  Wrench, 
  Users, 
  Plus, 
  Upload, 
  Download, 
  Trash2, 
  Edit, 
  Search, 
  FileSpreadsheet, 
  CheckCircle2, 
  AlertCircle,
  X,
  Layers,
  Bookmark,
  CheckSquare,
  Square
} from "lucide-react";
import type { Cliente, Finca, Maquinaria, Apero, Cultivo, TrabajoAgricola, User, ProcedenciaCliente } from "../types";
import { downloadCatalogTemplate, parseFileSpreadsheet } from "../lib/exportUtils";
import { stripSensitiveUserFields } from "../lib/passwordUtils";

interface MasterDataManagementProps {
  clientes: Cliente[];
  fincas: Finca[];
  maquinaria: Maquinaria[];
  aperos?: Apero[];
  cultivos: Cultivo[];
  labores: TrabajoAgricola[];
  procedencias: ProcedenciaCliente[];
  users: User[];
  onRefreshData: () => void;
  onDirectUpdate?: (catalogKey: string, item: any, affectedFincas?: Finca[], affectedClientes?: Cliente[]) => void;
  onDirectDelete?: (catalogKey: string, ids: string[]) => void;
}

type CatalogType = "clientes" | "fincas" | "procedencias" | "maquinaria" | "aperos" | "cultivos" | "labores" | "operarios";

export const MasterDataManagement: React.FC<MasterDataManagementProps> = ({
  clientes,
  fincas,
  maquinaria,
  aperos = [],
  cultivos,
  labores,
  procedencias = [],
  users,
  onRefreshData,
  onDirectUpdate,
  onDirectDelete
}) => {
  const [activeCatalog, setActiveCatalog] = useState<CatalogType>("clientes");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkDeleting, setIsBulkDeleting] = useState<boolean>(false);

  // In-app Delete Confirmation Modal State (guaranteed to work inside iframe)
  const [deleteModalState, setDeleteModalState] = useState<{
    isOpen: boolean;
    type: "single" | "bulk" | "demo";
    id?: string;
    name?: string;
    count?: number;
    catalog?: CatalogType;
    forceRequired?: boolean;
    errorMessage?: string;
  } | null>(null);

  // In-app Notification Feedback
  const [actionFeedback, setActionFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Modals state
  const [isNewModalOpen, setIsNewModalOpen] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);

  // Quick procedencia creation inside client modal
  const [isQuickProcOpen, setIsQuickProcOpen] = useState<boolean>(false);
  const [quickProcName, setQuickProcName] = useState<string>("");
  const [isSavingQuickProc, setIsSavingQuickProc] = useState<boolean>(false);

  // File import state
  const [importFile, setImportFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<any[]>([]);
  const [importMode, setImportMode] = useState<"append" | "replace">("append");
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importFeedback, setImportFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isClearingDemo, setIsClearingDemo] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasDemoClients = clientes.some(c => ["cli-1", "cli-2", "cli-3", "cli-4"].includes(c.id));

  const handleClearDemoClients = () => {
    setDeleteModalState({
      isOpen: true,
      type: "demo"
    });
  };

  // Form states for manual creation
  const [clienteForm, setClienteForm] = useState({
    nombre: "",
    nif: "",
    domicilio: "",
    codigoPostal: "",
    localidad: "",
    provincia: "",
    procedencia: "",
    fincasIds: [] as string[],
    telefono: "",
    email: "",
    contacto: "",
    notas: ""
  });

  const [procedenciaForm, setProcedenciaForm] = useState({
    nombre: "",
    descripcion: ""
  });

  const [fincaForm, setFincaForm] = useState({
    nombre: "", clientesIds: [] as string[], poligono: "", parcela: "", superficieHa: 10, localidad: "", cultivoPrincipalId: "", notas: ""
  });

  const [maquinariaForm, setMaquinariaForm] = useState({
    nombre: "", tipo: "tractor" as any, matricula: "", marcaModelo: "", estado: "operativo" as any, horasUso: 0
  });

  const [aperoForm, setAperoForm] = useState({
    nombre: "", tipo: "atomizador" as any, matricula: "", marcaModelo: "", numeroSerie: "", estado: "operativo" as any, horasUso: 0, notas: ""
  });

  const [cultivoForm, setCultivoForm] = useState({
    nombre: "", variedad: "", ciclo: "permanente" as any, notas: ""
  });

  const [laborForm, setLaborForm] = useState({
    nombre: "", categoria: "tratamiento" as any, unidadHabitual: "hectareas" as any, descripcion: "", activo: true
  });

  const [operarioForm, setOperarioForm] = useState({
    nombre: "", username: "", password: "", email: "", telefono: "", specialty: "Operario agrícola", licenseFito: false
  });
  const [operarioUsernameTouched, setOperarioUsernameTouched] = useState<boolean>(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setImportFile(file);
      try {
        const rows = await parseFileSpreadsheet(file);
        setParsedRows(rows);
        setImportFeedback(null);
      } catch (err) {
        setImportFeedback({ type: "error", message: "Error al leer el archivo. Asegúrese de que es un archivo Excel (.xlsx) o CSV válido." });
      }
    }
  };

  const executeImport = async () => {
    if (parsedRows.length === 0) return;
    setIsImporting(true);
    setImportFeedback({ type: "success", message: "Procesando e importando datos en la nube..." });

    try {
      const catalogKey = activeCatalog === "operarios" ? "users" : activeCatalog;
      const now = new Date().toISOString();
      const baseTs = Date.now();
      const itemsToSync: any[] = [];

      const pickVal = (row: Record<string, any>, candidates: string[]) => {
        const entries = Object.entries(row || {});
        for (const key of candidates) {
          const found = entries.find(([k]) => k.trim().toLowerCase() === key.toLowerCase());
          if (found && found[1] !== undefined && found[1] !== null && String(found[1]).trim() !== "") {
            return String(found[1]).trim();
          }
        }
        return "";
      };

      for (let idx = 0; idx < parsedRows.length; idx++) {
        const row = parsedRows[idx];
        const rowId = pickVal(row, ["id"]) || `${activeCatalog.slice(0, 3)}-${baseTs}-${idx}`;

        if (activeCatalog === "clientes") {
          const nombre = pickVal(row, ["nombre", "razon social", "razón social", "cliente"]);
          if (!nombre) continue;
          const nif = pickVal(row, ["nif", "cif", "dni", "nif/cif"]);
          const domicilio = pickVal(row, ["domicilio", "direccion", "dirección"]);
          itemsToSync.push({
            id: rowId,
            nombre,
            nif,
            cif: nif,
            domicilio,
            direccion: domicilio,
            codigoPostal: pickVal(row, ["codigo postal", "código postal", "cp", "codigopostal"]),
            localidad: pickVal(row, ["localidad", "municipio", "poblacion", "población"]),
            provincia: pickVal(row, ["provincia"]),
            procedencia: pickVal(row, ["procedencia", "origen"]),
            telefono: pickVal(row, ["telefono", "teléfono", "movil", "móvil"]),
            email: pickVal(row, ["email", "correo", "correo electronico"]),
            contacto: pickVal(row, ["contacto", "persona de contacto"]),
            notas: pickVal(row, ["notas", "observaciones"]),
            fincasIds: [],
            createdAt: now,
            updatedAt: now
          });
        } else if (activeCatalog === "fincas") {
          const nombre = pickVal(row, ["nombre", "finca", "parcela nombre"]);
          if (!nombre) continue;
          const clienteNombre = pickVal(row, ["cliente", "clientenombre", "propietario", "titular"]);
          const matchedCliente = clienteNombre
            ? clientes.find((c) => c.nombre.trim().toLowerCase() === clienteNombre.toLowerCase())
            : undefined;
          const supRaw = pickVal(row, ["superficieha", "superficie", "hectareas", "hectáreas", "ha"]);
          itemsToSync.push({
            id: rowId,
            nombre,
            clientesIds: matchedCliente ? [matchedCliente.id] : [],
            clientesNombres: matchedCliente ? [matchedCliente.nombre] : [],
            clienteId: matchedCliente ? matchedCliente.id : "",
            clienteNombre: matchedCliente ? matchedCliente.nombre : clienteNombre || "Sin cliente",
            poligono: pickVal(row, ["poligono", "polígono"]),
            parcela: pickVal(row, ["parcela"]),
            superficieHa: Number(supRaw.replace(",", ".")) || 0,
            localidad: pickVal(row, ["localidad", "municipio"]),
            notas: pickVal(row, ["notas", "observaciones"]),
            createdAt: now,
            updatedAt: now
          });
        } else if (activeCatalog === "procedencias") {
          const nombre = pickVal(row, ["nombre", "procedencia", "origen"]);
          if (!nombre) continue;
          itemsToSync.push({
            id: rowId,
            nombre,
            descripcion: pickVal(row, ["descripcion", "descripción", "observaciones"]),
            createdAt: now,
            updatedAt: now
          });
        } else if (activeCatalog === "maquinaria") {
          const nombre = pickVal(row, ["nombre", "maquina", "máquina"]);
          if (!nombre) continue;
          itemsToSync.push({
            id: rowId,
            nombre,
            tipo: pickVal(row, ["tipo"]) || "tractor",
            matricula: pickVal(row, ["matricula", "matrícula"]),
            marcaModelo: pickVal(row, ["marcamodelo", "marca y modelo", "modelo"]),
            estado: pickVal(row, ["estado"]) || "operativo",
            horasUso: Number(pickVal(row, ["horasuso", "horas"])) || 0,
            createdAt: now,
            updatedAt: now
          });
        } else if (activeCatalog === "aperos") {
          const nombre = pickVal(row, ["nombre", "apero"]);
          if (!nombre) continue;
          itemsToSync.push({
            id: rowId,
            nombre,
            tipo: pickVal(row, ["tipo"]) || "otro",
            matricula: pickVal(row, ["matricula", "matrícula"]),
            marcaModelo: pickVal(row, ["marcamodelo", "marca y modelo", "modelo"]),
            numeroSerie: pickVal(row, ["numeroserie", "numero de serie", "nº serie"]),
            estado: pickVal(row, ["estado"]) || "operativo",
            horasUso: Number(pickVal(row, ["horasuso", "horas"])) || 0,
            notas: pickVal(row, ["notas", "observaciones"]),
            createdAt: now,
            updatedAt: now
          });
        } else if (activeCatalog === "cultivos") {
          const nombre = pickVal(row, ["nombre", "cultivo"]);
          if (!nombre) continue;
          itemsToSync.push({
            id: rowId,
            nombre,
            variedad: pickVal(row, ["variedad"]),
            ciclo: pickVal(row, ["ciclo"]) || "permanente",
            notas: pickVal(row, ["notas", "observaciones"]),
            updatedAt: now
          });
        } else if (activeCatalog === "labores") {
          const nombre = pickVal(row, ["nombre", "labor", "trabajo"]);
          if (!nombre) continue;
          itemsToSync.push({
            id: rowId,
            nombre,
            categoria: pickVal(row, ["categoria", "categoría"]) || "otro",
            unidadHabitual: pickVal(row, ["unidadhabitual", "unidad"]) || "hectareas",
            descripcion: pickVal(row, ["descripcion", "descripción"]),
            updatedAt: now
          });
        } else if (activeCatalog === "operarios") {
          const name = pickVal(row, ["nombre", "name", "operario"]);
          const username = pickVal(row, ["username", "usuario"]);
          const rawPass = pickVal(row, ["password", "contraseña", "clave"]);
          if (!name || !username || !rawPass) continue;
          itemsToSync.push({
            id: rowId,
            name,
            nombre: name,
            username,
            role: "operario",
            email: pickVal(row, ["email", "correo"]),
            phone: pickVal(row, ["telefono", "teléfono", "phone"]),
            specialty: pickVal(row, ["especialidad", "specialty"]) || "Operario agrícola",
            licenseFito: ["si", "sí", "true", "1"].includes(pickVal(row, ["carnet", "licensefito"]).toLowerCase()),
            active: true,
            createdAt: now,
            updatedAt: now
          });
        }
      }

      if (itemsToSync.length === 0) {
        throw new Error(
          activeCatalog === "operarios"
            ? "No hay filas válidas (nombre, usuario y contraseña obligatorios)."
            : "No se detectaron filas válidas para importar."
        );
      }

      setImportFeedback({ type: "success", message: `Guardando ${itemsToSync.length} registros en la nube permanente...` });
      const impRes = await fetch(`/api/import/${activeCatalog}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: parsedRows, mode: importMode })
      });
      const impData = await impRes.json().catch(() => ({}));
      if (!impRes.ok) throw new Error(impData.error || "El servidor no pudo guardar la importación.");

      setImportFeedback({ type: "success", message: `¡Éxito! ${impData.importedCount ?? itemsToSync.length} registros importados y guardados correctamente.` });
      onRefreshData();
      setTimeout(() => {
        setIsImportModalOpen(false);
        setImportFile(null);
        setParsedRows([]);
      }, 1500);
    } catch (err: any) {
      setImportFeedback({ type: "error", message: err.message || "Error al importar y guardar en la nube" });
    } finally {
      setIsImporting(false);
    }
  };

  const handleQuickCreateProcedencia = async () => {
    if (!quickProcName.trim()) return;
    setIsSavingQuickProc(true);
    try {
      const now = new Date().toISOString();
      const created: ProcedenciaCliente = {
        id: `proc-${Date.now()}`,
        nombre: quickProcName.trim(),
        descripcion: "Creada desde formulario de cliente",
        createdAt: now,
        updatedAt: now
      };
      const procRes = await fetch("/api/procedencias", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(created)
      });
      const procSaved = await procRes.json().catch(() => ({}));
      if (!procRes.ok) throw new Error(procSaved.error || "El servidor no pudo guardar la procedencia.");
      const createdSaved = { ...created, ...(procSaved.id ? procSaved : {}) };
      if (onDirectUpdate) {
        onDirectUpdate("procedencias", createdSaved);
      }
      setClienteForm(prev => ({ ...prev, procedencia: created.nombre }));
      setQuickProcName("");
      setIsQuickProcOpen(false);
      onRefreshData();
    } catch (e: any) {
      setActionFeedback({ type: "error", message: e?.message || "No se pudo guardar la procedencia en la nube" });
      setTimeout(() => setActionFeedback(null), 4000);
    } finally {
      setIsSavingQuickProc(false);
    }
  };

  const handleOpenCreate = (catalog: CatalogType = activeCatalog) => {
    setActiveCatalog(catalog);
    setEditingItem(null);
    setIsQuickProcOpen(false);
    setQuickProcName("");

    if (catalog === "clientes") {
      setClienteForm({
        nombre: "",
        nif: "",
        domicilio: "",
        codigoPostal: "",
        localidad: "",
        provincia: "",
        procedencia: procedencias[0]?.nombre || "",
        fincasIds: [],
        telefono: "",
        email: "",
        contacto: "",
        notas: ""
      });
    } else if (catalog === "procedencias") {
      setProcedenciaForm({
        nombre: "",
        descripcion: ""
      });
    } else if (catalog === "fincas") {
      setFincaForm({
        nombre: "",
        clientesIds: [],
        poligono: "",
        parcela: "",
        superficieHa: 10,
        localidad: "",
        cultivoPrincipalId: cultivos[0]?.id || "",
        notas: ""
      });
    } else if (catalog === "maquinaria") {
      setMaquinariaForm({
        nombre: "",
        tipo: "tractor",
        matricula: "",
        marcaModelo: "",
        estado: "operativo",
        horasUso: 0
      });
    } else if (catalog === "aperos") {
      setAperoForm({
        nombre: "",
        tipo: "atomizador",
        matricula: "",
        marcaModelo: "",
        numeroSerie: "",
        estado: "operativo",
        horasUso: 0,
        notas: ""
      });
    } else if (catalog === "cultivos") {
      setCultivoForm({
        nombre: "",
        variedad: "",
        ciclo: "permanente",
        notas: ""
      });
    } else if (catalog === "labores") {
      setLaborForm({
        nombre: "",
        categoria: "tratamiento",
        unidadHabitual: "hectareas",
        descripcion: "",
        activo: true
      });
    } else if (catalog === "operarios") {
      setOperarioUsernameTouched(false);
      setOperarioForm({
        nombre: "",
        username: "",
        password: "",
        email: "",
        telefono: "",
        specialty: "Operario agrícola",
        licenseFito: false
      });
    }
    setIsNewModalOpen(true);
  };

  const handleOpenEdit = (catalog: CatalogType, item: any) => {
    setActiveCatalog(catalog);
    setEditingItem(item);
    setIsQuickProcOpen(false);
    setQuickProcName("");

    if (catalog === "clientes") {
      const mergedFincaIds: string[] = Array.isArray(item.fincasIds)
        ? Array.from(new Set<string>(item.fincasIds.map(String)))
        : fincas
            .filter(f => f.clienteId === item.id || (Array.isArray(f.clientesIds) && f.clientesIds.includes(item.id)))
            .map(f => f.id);

      setClienteForm({
        nombre: item.nombre || "",
        nif: item.nif || item.cif || "",
        domicilio: item.domicilio || item.direccion || "",
        codigoPostal: item.codigoPostal || "",
        localidad: item.localidad || "",
        provincia: item.provincia || "",
        procedencia: item.procedencia || "",
        fincasIds: mergedFincaIds,
        telefono: item.telefono || "",
        email: item.email || "",
        contacto: item.contacto || "",
        notas: item.notas || ""
      });
    } else if (catalog === "procedencias") {
      setProcedenciaForm({
        nombre: item.nombre || "",
        descripcion: item.descripcion || ""
      });
    } else if (catalog === "fincas") {
      const ownerIdsFromClients = clientes
        .filter(c => Array.isArray(c.fincasIds) && c.fincasIds.includes(item.id))
        .map(c => c.id);
      const ownerIdsFromFinca = [
        ...(Array.isArray(item.clientesIds) ? item.clientesIds : []),
        ...(item.clienteId ? [item.clienteId] : [])
      ];
      const resolvedOwnerIds = ownerIdsFromClients.length > 0
        ? Array.from(new Set(ownerIdsFromClients))
        : Array.from(new Set(ownerIdsFromFinca)).filter(Boolean);

      setFincaForm({
        nombre: item.nombre || "",
        clientesIds: resolvedOwnerIds,
        poligono: item.poligono || "",
        parcela: item.parcela || "",
        superficieHa: item.superficieHa || 0,
        localidad: item.localidad || "",
        cultivoPrincipalId: item.cultivoPrincipalId || "",
        notas: item.notas || ""
      });
    } else if (catalog === "maquinaria") {
      setMaquinariaForm({
        nombre: item.nombre || "",
        tipo: item.tipo || "tractor",
        matricula: item.matricula || "",
        marcaModelo: item.marcaModelo || "",
        estado: item.estado || "operativo",
        horasUso: item.horasUso || 0
      });
    } else if (catalog === "aperos") {
      setAperoForm({
        nombre: item.nombre || "",
        tipo: item.tipo || "atomizador",
        matricula: item.matricula || "",
        marcaModelo: item.marcaModelo || "",
        numeroSerie: item.numeroSerie || "",
        estado: item.estado || "operativo",
        horasUso: item.horasUso || 0,
        notas: item.notas || ""
      });
    } else if (catalog === "cultivos") {
      setCultivoForm({
        nombre: item.nombre || "",
        variedad: item.variedad || "",
        ciclo: item.ciclo || "permanente",
        notas: item.notas || ""
      });
    } else if (catalog === "labores") {
      setLaborForm({
        nombre: item.nombre || "",
        categoria: item.categoria || "tratamiento",
        unidadHabitual: item.unidadHabitual || "hectareas",
        descripcion: item.descripcion || "",
        activo: item.activo !== false
      });
    } else if (catalog === "operarios") {
      setOperarioUsernameTouched(true);
      setOperarioForm({
        nombre: item.name || item.nombre || "",
        username: item.username || "",
        password: "",
        email: item.email || "",
        telefono: item.telefono || item.phone || "",
        specialty: item.specialty || "Operario agrícola",
        licenseFito: !!item.licenseFito
      });
    }
    setIsNewModalOpen(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const catalogKey = activeCatalog === "operarios" ? "users" : activeCatalog;
    const prefixMap: Record<CatalogType, string> = {
      clientes: "cli",
      fincas: "fin",
      procedencias: "proc",
      maquinaria: "maq",
      aperos: "ape",
      cultivos: "cul",
      labores: "lab",
      operarios: "usr"
    };
    const now = new Date().toISOString();
    const docId = editingItem?.id || `${prefixMap[activeCatalog]}-${Date.now()}`;

    try {
      let cleanDoc: any = {};
      let operarioHasNewPassword = false;
      const fincasToSync: Finca[] = [];
      const clientsToSync: Cliente[] = [];

      if (activeCatalog === "clientes") {
        const targetFincasIds = Array.isArray(clienteForm.fincasIds) ? Array.from(new Set(clienteForm.fincasIds)) : [];
        cleanDoc = {
          id: docId,
          nombre: clienteForm.nombre.trim(),
          nif: clienteForm.nif.trim(),
          cif: clienteForm.nif.trim(),
          domicilio: clienteForm.domicilio.trim(),
          direccion: clienteForm.domicilio.trim(),
          codigoPostal: clienteForm.codigoPostal.trim(),
          localidad: clienteForm.localidad.trim(),
          provincia: clienteForm.provincia.trim(),
          procedencia: clienteForm.procedencia.trim(),
          fincasIds: targetFincasIds,
          telefono: clienteForm.telefono.trim(),
          email: clienteForm.email.trim(),
          contacto: clienteForm.contacto.trim(),
          notas: clienteForm.notas.trim(),
          createdAt: editingItem?.createdAt || now,
          updatedAt: now
        };

        const targetFincaSet = new Set(targetFincasIds);
        const clientMap = new Map(clientes.map(c => [c.id, c]));
        clientMap.set(docId, cleanDoc);

        fincas.forEach(f => {
          const prevCoOwners = clientes
            .filter(c => Array.isArray(c.fincasIds) && c.fincasIds.includes(f.id))
            .map(c => c.id);
          const fallbackOwners = [
            ...(Array.isArray(f.clientesIds) ? f.clientesIds : []),
            ...(f.clienteId ? [f.clienteId] : [])
          ];
          const baseOwners = prevCoOwners.length > 0 ? prevCoOwners : fallbackOwners;
          const wasLinkedToThis = baseOwners.includes(docId) || (editingItem?.fincasIds || []).includes(f.id);
          const isNowLinkedToThis = targetFincaSet.has(f.id);

          if (isNowLinkedToThis) {
            const nextOwnerIds = Array.from(new Set([...baseOwners.filter(Boolean), docId]));
            const nextOwnerNames = nextOwnerIds
              .map(cid => clientMap.get(cid)?.nombre || (cid === docId ? cleanDoc.nombre : ""))
              .filter(Boolean);
            fincasToSync.push({
              ...f,
              clientesIds: nextOwnerIds,
              clientesNombres: nextOwnerNames,
              clienteId: f.clienteId && nextOwnerIds.includes(f.clienteId) ? f.clienteId : nextOwnerIds[0] || docId,
              clienteNombre: nextOwnerNames.join(", ") || cleanDoc.nombre,
              updatedAt: now
            });
          } else if (wasLinkedToThis) {
            const nextOwnerIds = baseOwners.filter(cid => cid && cid !== docId);
            const nextOwnerNames = nextOwnerIds
              .map(cid => clientMap.get(cid)?.nombre || "")
              .filter(Boolean);
            fincasToSync.push({
              ...f,
              clientesIds: nextOwnerIds,
              clientesNombres: nextOwnerNames,
              clienteId: nextOwnerIds[0] || "",
              clienteNombre: nextOwnerNames.join(", ") || "Sin cliente",
              updatedAt: now
            });
          }
        });
      } else if (activeCatalog === "fincas") {
        const selectedOwnerIds = Array.from(new Set(fincaForm.clientesIds || [])).filter(Boolean);
        const selectedOwnerClients = clientes.filter(c => selectedOwnerIds.includes(c.id));
        const selectedCultivo = cultivos.find(cu => cu.id === fincaForm.cultivoPrincipalId);

        cleanDoc = {
          id: docId,
          nombre: fincaForm.nombre.trim(),
          poligono: fincaForm.poligono.trim(),
          parcela: fincaForm.parcela.trim(),
          superficieHa: Number(fincaForm.superficieHa) || 0,
          localidad: fincaForm.localidad.trim(),
          cultivoPrincipalId: fincaForm.cultivoPrincipalId || "",
          notas: fincaForm.notas.trim(),
          clientesIds: selectedOwnerClients.map(c => c.id),
          clientesNombres: selectedOwnerClients.map(c => c.nombre),
          clienteId: selectedOwnerClients[0]?.id || "",
          clienteNombre: selectedOwnerClients.map(c => c.nombre).join(", ") || "Sin cliente",
          cultivoPrincipalNombre: selectedCultivo ? selectedCultivo.nombre : (editingItem?.cultivoPrincipalNombre || ""),
          createdAt: editingItem?.createdAt || now,
          updatedAt: now
        };

        const targetOwnerSet = new Set(selectedOwnerIds);
        clientes.forEach(c => {
          const currentFincas = Array.isArray(c.fincasIds) ? c.fincasIds : [];
          const hasThisFinca = currentFincas.includes(docId);
          const shouldHaveFinca = targetOwnerSet.has(c.id);

          if (shouldHaveFinca && !hasThisFinca) {
            clientsToSync.push({
              ...c,
              fincasIds: Array.from(new Set([...currentFincas, docId])),
              updatedAt: now
            });
          } else if (!shouldHaveFinca && hasThisFinca) {
            clientsToSync.push({
              ...c,
              fincasIds: currentFincas.filter(fid => fid !== docId),
              updatedAt: now
            });
          }
        });
      } else if (activeCatalog === "procedencias") {
        cleanDoc = {
          id: docId,
          nombre: procedenciaForm.nombre.trim(),
          descripcion: procedenciaForm.descripcion.trim(),
          createdAt: editingItem?.createdAt || now,
          updatedAt: now
        };
      } else if (activeCatalog === "maquinaria") {
        cleanDoc = {
          id: docId,
          nombre: maquinariaForm.nombre.trim(),
          tipo: maquinariaForm.tipo,
          matricula: maquinariaForm.matricula.trim(),
          marcaModelo: maquinariaForm.marcaModelo.trim(),
          estado: maquinariaForm.estado,
          horasUso: Number(maquinariaForm.horasUso) || 0,
          createdAt: editingItem?.createdAt || now,
          updatedAt: now
        };
      } else if (activeCatalog === "aperos") {
        cleanDoc = {
          id: docId,
          nombre: aperoForm.nombre.trim(),
          tipo: aperoForm.tipo,
          matricula: aperoForm.matricula.trim(),
          marcaModelo: aperoForm.marcaModelo.trim(),
          numeroSerie: aperoForm.numeroSerie.trim(),
          estado: aperoForm.estado,
          horasUso: Number(aperoForm.horasUso) || 0,
          notas: aperoForm.notas.trim(),
          createdAt: editingItem?.createdAt || now,
          updatedAt: now
        };
      } else if (activeCatalog === "cultivos") {
        cleanDoc = {
          id: docId,
          nombre: cultivoForm.nombre.trim(),
          variedad: cultivoForm.variedad.trim(),
          ciclo: cultivoForm.ciclo,
          notas: cultivoForm.notas.trim(),
          ...(editingItem?.createdAt ? { createdAt: editingItem.createdAt } : {}),
          updatedAt: now
        };
      } else if (activeCatalog === "labores") {
        cleanDoc = {
          id: docId,
          nombre: laborForm.nombre.trim(),
          categoria: laborForm.categoria,
          unidadHabitual: laborForm.unidadHabitual,
          descripcion: laborForm.descripcion.trim(),
          activo: laborForm.activo,
          ...(editingItem?.createdAt ? { createdAt: editingItem.createdAt } : {}),
          updatedAt: now
        };
      } else if (activeCatalog === "operarios") {
        const cleanPass = operarioForm.password.trim();
        const cleanUsername = operarioForm.username.trim();
        const cleanNombre = operarioForm.nombre.trim();
        if (!editingItem && !cleanPass) {
          setActionFeedback({ type: "error", message: "Debe asignar una contraseña al nuevo operario." });
          setTimeout(() => setActionFeedback(null), 4000);
          return;
        }
        const duplicateUser = users.find(
          u => u.id !== docId && u.username.toLowerCase() === cleanUsername.toLowerCase()
        );
        if (duplicateUser) {
          setActionFeedback({ type: "error", message: "Ese nombre de usuario ya está en uso." });
          setTimeout(() => setActionFeedback(null), 4000);
          return;
        }

        cleanDoc = {
          id: docId,
          username: cleanUsername,
          name: cleanNombre,
          nombre: cleanNombre,
          role: (editingItem as any)?.role || "operario",
          email: operarioForm.email.trim() || `${cleanUsername}@agrogestion.es`,
          phone: operarioForm.telefono.trim(),
          specialty: operarioForm.specialty.trim() || "Operario agrícola",
          licenseFito: !!operarioForm.licenseFito,
          active: editingItem?.active !== false,
          createdAt: editingItem?.createdAt || now,
          updatedAt: now
        };
        if (editingItem?.lastLogin) {
          cleanDoc.lastLogin = editingItem.lastLogin;
        }
        if (cleanPass.length > 0) {
          operarioHasNewPassword = true;
        }
      }

      const endpoint = `/api/${catalogKey}`;
      const method = editingItem ? "PUT" : "POST";
      const url = editingItem ? `${endpoint}/${docId}` : endpoint;
      const serverPayload =
        activeCatalog === "operarios"
          ? {
              id: cleanDoc.id,
              username: cleanDoc.username,
              name: cleanDoc.name,
              nombre: cleanDoc.nombre,
              email: cleanDoc.email,
              telefono: cleanDoc.phone,
              specialty: cleanDoc.specialty,
              licenseFito: cleanDoc.licenseFito,
              role: "operario",
              ...(operarioForm.password.trim() ? { password: operarioForm.password.trim() } : {})
            }
          : cleanDoc;

      const saveRes = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(serverPayload)
      });
      const savedBody = await saveRes.json().catch(() => ({}));
      if (!saveRes.ok) throw new Error(savedBody.error || "El servidor no pudo guardar el registro.");

      if (onDirectUpdate) {
        const uiDoc = catalogKey === "users" ? stripSensitiveUserFields({ ...cleanDoc, ...savedBody }) : { ...cleanDoc, ...(savedBody && savedBody.id ? savedBody : {}) };
        onDirectUpdate(catalogKey, uiDoc, fincasToSync, clientsToSync);
      }

      setIsNewModalOpen(false);
      setEditingItem(null);
      setActionFeedback({ type: "success", message: "Registro guardado." });
      setTimeout(() => setActionFeedback(null), 3000);
      onRefreshData();
    } catch (err: any) {
      setActionFeedback({ type: "error", message: err?.message || "No se pudo guardar en la nube. Revise su conexión e inténtelo de nuevo." });
      setTimeout(() => setActionFeedback(null), 5000);
    }
  };

  const handleUnlinkClientFromFinca = async (finca: Finca, clientId: string) => {
    const clientObj = clientes.find(c => c.id === clientId);
    const now = new Date().toISOString();
    try {
      const batchItems: Array<{ collection: string; id: string; data: any }> = [];
      const affectedClientes: Cliente[] = [];

      if (clientObj) {
        const nextFincasIds = (clientObj.fincasIds || []).filter(fid => fid !== finca.id);
        const updatedClient: Cliente = { ...clientObj, fincasIds: nextFincasIds, updatedAt: now };
        batchItems.push({ collection: "clientes", id: updatedClient.id, data: updatedClient });
        affectedClientes.push(updatedClient);
      }

      const currentOwners = clientes
        .filter(c => Array.isArray(c.fincasIds) && c.fincasIds.includes(finca.id))
        .map(c => c.id);
      const fallbackOwners = [
        ...(Array.isArray(finca.clientesIds) ? finca.clientesIds : []),
        ...(finca.clienteId ? [finca.clienteId] : [])
      ];
      const baseOwners = currentOwners.length > 0 ? currentOwners : fallbackOwners;
      const remainingOwnerIds = Array.from(new Set(baseOwners.filter(cid => cid && cid !== clientId)));
      const remainingOwnerNames = remainingOwnerIds
        .map(cid => clientes.find(c => c.id === cid)?.nombre || "")
        .filter(Boolean);

      const updatedFinca: Finca = {
        ...finca,
        clientesIds: remainingOwnerIds,
        clientesNombres: remainingOwnerNames,
        clienteId: remainingOwnerIds[0] || "",
        clienteNombre: remainingOwnerNames.join(", ") || "Sin cliente",
        updatedAt: now
      };
      batchItems.push({ collection: "fincas", id: updatedFinca.id, data: updatedFinca });

      const unlinkRes = await fetch(`/api/fincas/${finca.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updatedFinca)
      });
      if (!unlinkRes.ok) throw new Error((await unlinkRes.json().catch(() => ({}))).error || "El servidor no pudo desvincular la finca.");

      if (onDirectUpdate) {
        onDirectUpdate("fincas", updatedFinca, undefined, affectedClientes);
      }
      setActionFeedback({
        type: "success",
        message: `Finca "${finca.nombre}" desvinculada de "${clientObj?.nombre || "cliente"}" correctamente.`
      });
      setTimeout(() => setActionFeedback(null), 3500);
      onRefreshData();
    } catch (err: any) {
      setActionFeedback({ type: "error", message: err?.message || "Error al desvincular la finca en la nube." });
      setTimeout(() => setActionFeedback(null), 4000);
    }
  };

  const getCatalogDisplayName = (cat: CatalogType) => {
    switch (cat) {
      case "clientes": return "Clientes";
      case "fincas": return "Fincas";
      case "procedencias": return "Procedencias";
      case "maquinaria": return "Maquinaria";
      case "aperos": return "Aperos";
      case "cultivos": return "Cultivos";
      case "labores": return "Trabajos Agrícolas";
      case "operarios": return "Operarios";
    }
  };

  const confirmSingleDelete = (id: string, name: string) => {
    setDeleteModalState({
      isOpen: true,
      type: "single",
      id,
      name,
      catalog: activeCatalog
    });
  };

  const confirmBulkDelete = () => {
    if (selectedIds.length === 0) return;
    setDeleteModalState({
      isOpen: true,
      type: "bulk",
      count: selectedIds.length,
      catalog: activeCatalog
    });
  };

  const executeDelete = async (force = false) => {
    if (!deleteModalState) return;
    setIsBulkDeleting(true);

    if (deleteModalState.type === "demo") {
      try {
        const demoRes = await fetch("/api/clientes/clear-demo", { method: "POST" });
        if (!demoRes.ok) throw new Error((await demoRes.json().catch(() => ({}))).error || "El servidor no pudo eliminar los datos de ejemplo.");
        setActionFeedback({ type: "success", message: "Clientes y fincas de ejemplo eliminados de la nube con éxito." });
        setDeleteModalState(null);
        onRefreshData();
      } catch (e: any) {
        setActionFeedback({ type: "error", message: e?.message || "No se pudieron eliminar los datos de ejemplo en la nube" });
        setDeleteModalState(null);
      } finally {
        setIsBulkDeleting(false);
      }
      return;
    }

    const catalogKey = deleteModalState.catalog === "operarios" ? "users" : (deleteModalState.catalog || activeCatalog);
    const now = new Date().toISOString();

    try {
      if (deleteModalState.type === "single" && deleteModalState.id) {
        const id = deleteModalState.id;

        if (!force && catalogKey === "clientes") {
          const linkedFincas = fincas.filter(
            f => f.clienteId === id || (Array.isArray(f.clientesIds) && f.clientesIds.includes(id))
          );
          if (linkedFincas.length > 0) {
            setDeleteModalState(prev => prev ? {
              ...prev,
              forceRequired: true,
              errorMessage: `Este cliente tiene ${linkedFincas.length} finca(s) vinculada(s).`
            } : null);
            setIsBulkDeleting(false);
            return;
          }
        }

        const delRes = await fetch(`/api/${catalogKey}/${id}${force ? "?force=true" : ""}`, { method: "DELETE" });
        if (!delRes.ok) {
          const delBody = await delRes.json().catch(() => ({}));
          if (delRes.status === 409 && !force) {
            setDeleteModalState(prev => prev ? { ...prev, forceRequired: true, errorMessage: delBody.error || "Tiene elementos vinculados." } : null);
            setIsBulkDeleting(false);
            return;
          }
          throw new Error(delBody.error || "El servidor no pudo eliminar el registro.");
        }

        if (onDirectDelete) {
          onDirectDelete(catalogKey, [id]);
        }

        setSelectedIds(prev => prev.filter(item => item !== id));
        setActionFeedback({
          type: "success",
          message: `Registro "${deleteModalState.name || 'seleccionado'}" eliminado de la nube.`
        });
        setDeleteModalState(null);
        onRefreshData();
      } else if (deleteModalState.type === "bulk") {
        const count = selectedIds.length;
        const selectedSet = new Set(selectedIds);

        const bulkRes = await fetch(`/api/bulk-delete/${catalogKey}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: selectedIds })
        });
        if (!bulkRes.ok) throw new Error((await bulkRes.json().catch(() => ({}))).error || "El servidor no pudo eliminar los registros.");

        if (onDirectDelete) {
          onDirectDelete(catalogKey, selectedIds);
        }

        setSelectedIds([]);
        setActionFeedback({
          type: "success",
          message: `Se han eliminado los ${count} registros seleccionados de ${getCatalogDisplayName(activeCatalog)} en la nube.`
        });
        setDeleteModalState(null);
        onRefreshData();
      }
    } catch (err: any) {
      setActionFeedback({ type: "error", message: err?.message || "Error al eliminar los registros en la nube" });
      setDeleteModalState(null);
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleSelectAll = (allIds: string[]) => {
    const isAllSelected = allIds.length > 0 && allIds.every(id => selectedIds.includes(id));
    if (isAllSelected) {
      setSelectedIds(prev => prev.filter(id => !allIds.includes(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...allIds])));
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Catalog Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Altas y Catálogos Agrícolas
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Gestión manual o actualización masiva mediante hoja de cálculo (Excel / CSV)
          </p>
        </div>

        {/* Global Catalog Action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => downloadCatalogTemplate(activeCatalog)}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Descargar plantilla Excel preformateada para rellenar"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            Descargar Plantilla Excel
          </button>
          <button
            onClick={() => {
              setParsedRows([]);
              setImportFile(null);
              setImportFeedback(null);
              setIsImportModalOpen(true);
            }}
            className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
            title="Cargar archivo Excel o CSV con nuevos datos"
          >
            <Upload className="w-4 h-4" />
            Importar Excel / CSV
          </button>
          <button
            onClick={() => handleOpenCreate(activeCatalog)}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nuevo Registro Manual
          </button>
        </div>
      </div>

      {/* Catalog Selector Tabs */}
      <div className="bg-white p-2 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex space-x-1 overflow-x-auto scrollbar-none">
          {[
            { id: "clientes", label: "Clientes", icon: Building2, count: clientes.length },
            { id: "fincas", label: "Fincas", icon: MapPin, count: fincas.length },
            { id: "procedencias", label: "Procedencias", icon: Bookmark, count: (procedencias || []).length },
            { id: "maquinaria", label: "Maquinaria", icon: Tractor, count: maquinaria.length },
            { id: "aperos", label: "Aperos", icon: Layers, count: (aperos || []).length },
            { id: "cultivos", label: "Cultivos", icon: Wheat, count: cultivos.length },
            { id: "labores", label: "Trabajos Agrícolas", icon: Wrench, count: labores.length },
            { id: "operarios", label: "Operarios", icon: Users, count: users.filter(u => u.role !== "admin").length }
          ].map((cat) => {
            const Icon = cat.icon;
            const isActive = activeCatalog === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  setActiveCatalog(cat.id as CatalogType);
                  setSearchTerm("");
                  setSelectedIds([]);
                }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{cat.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
                    isActive ? "bg-emerald-700 text-white" : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Demo clients cleanup banner */}
      {activeCatalog === "clientes" && hasDemoClients && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-amber-900 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-amber-100 rounded-xl text-amber-700 shrink-0 mt-0.5">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-amber-950">Clientes de Ejemplo Detectados</h4>
              <p className="text-xs text-amber-900/80 mt-0.5 leading-relaxed">
                El sistema tiene 4 clientes de prueba precargados (Agropecuaria El Olivar, Hacienda San Isidro, etc.). Puede eliminarlos todos a la vez con un solo clic para dejar el catálogo limpio para sus propios clientes.
              </p>
            </div>
          </div>
          <button
            onClick={handleClearDemoClients}
            disabled={isClearingDemo}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold shrink-0 shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            {isClearingDemo ? "Eliminando..." : "Borrar Clientes de Ejemplo"}
          </button>
        </div>
      )}

      {/* Toast Feedback Notification */}
      {actionFeedback && (
        <div
          className={`p-3.5 px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 shadow-xs border transition-all ${
            actionFeedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {actionFeedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{actionFeedback.message}</span>
          </div>
          <button
            onClick={() => setActionFeedback(null)}
            className="p-1 hover:bg-black/5 rounded cursor-pointer text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search Input & Bulk Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative max-w-md w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={`Buscar en ${getCatalogDisplayName(activeCatalog)}...`}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20"
          />
        </div>

        {/* Bulk Action Controls */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 bg-red-50 border border-red-200 p-2 px-3.5 rounded-xl text-xs sm:text-sm">
            <span className="font-bold text-red-900">
              {selectedIds.length} {selectedIds.length === 1 ? "seleccionado" : "seleccionados"} en {getCatalogDisplayName(activeCatalog)}
            </span>
            <span className="text-red-300">|</span>
            <button
              onClick={confirmBulkDelete}
              disabled={isBulkDeleting}
              className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isBulkDeleting ? "Eliminando..." : "Eliminar Seleccionados"}
            </button>
            <button
              onClick={() => setSelectedIds([])}
              className="px-2 py-1 text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        )}
      </div>

      {/* Tables based on catalog */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          {activeCatalog === "clientes" && (() => {
            const visibleClientes = clientes.filter(c => {
              if (!searchTerm) return true;
              const term = searchTerm.toLowerCase();
              return (
                c.nombre.toLowerCase().includes(term) ||
                (c.nif && c.nif.toLowerCase().includes(term)) ||
                (c.cif && c.cif.toLowerCase().includes(term)) ||
                (c.localidad && c.localidad.toLowerCase().includes(term)) ||
                (c.provincia && c.provincia.toLowerCase().includes(term)) ||
                (c.procedencia && c.procedencia.toLowerCase().includes(term))
              );
            });
            const visibleIds = visibleClientes.map(c => c.id);
            const isAllSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));

            return (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-bold">
                  <tr>
                    <th className="py-3.5 px-4 w-12 text-center">
                      <button
                        type="button"
                        onClick={() => handleSelectAll(visibleIds)}
                        className="p-1 text-slate-600 hover:text-emerald-700 cursor-pointer rounded transition-colors"
                        title={isAllSelected ? "Deseleccionar todos" : "Seleccionar todos"}
                      >
                        {isAllSelected ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </th>
                    <th className="py-3.5 px-4">Cliente / Razón Social</th>
                    <th className="py-3.5 px-4">NIF</th>
                    <th className="py-3.5 px-4">Domicilio y Localización</th>
                    <th className="py-3.5 px-4">Procedencia</th>
                    <th className="py-3.5 px-4">Fincas de su Propiedad</th>
                    <th className="py-3.5 px-4">Contacto & Teléfono</th>
                    <th className="py-3.5 px-4 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleClientes.map((c) => {
                    const clientFincas = fincas.filter(
                      f => f.clienteId === c.id || (Array.isArray(c.fincasIds) && c.fincasIds.includes(f.id))
                    );
                    const isSelected = selectedIds.includes(c.id);
                    return (
                      <tr key={c.id} className={`hover:bg-slate-50/70 transition-colors ${isSelected ? "bg-emerald-50/40" : ""}`}>
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(c.id)}
                            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{c.nombre}</div>
                          {c.email && <div className="text-[11px] text-slate-400">{c.email}</div>}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-700 font-semibold">{c.nif || c.cif || "-"}</td>
                        <td className="py-3 px-4">
                          <span className="text-slate-800 font-medium block">
                            {c.domicilio || c.direccion || "-"}
                          </span>
                          {(c.localidad || c.provincia || c.codigoPostal) && (
                            <span className="text-xs text-slate-500 block">
                              {[c.codigoPostal, c.localidad, c.provincia].filter(Boolean).join(" - ")}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {c.procedencia ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200">
                              <Bookmark className="w-3 h-3 text-amber-600" />
                              {c.procedencia}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-xs italic">No especificada</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div>
                            <span className="font-bold text-slate-800 text-xs">
                              {clientFincas.length} {clientFincas.length === 1 ? "finca" : "fincas"}
                            </span>
                            {clientFincas.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1 max-w-[220px]">
                                {clientFincas.slice(0, 3).map(f => (
                                  <span
                                    key={f.id}
                                    className="text-[10px] bg-emerald-50 text-emerald-800 font-medium px-1.5 py-0.5 rounded border border-emerald-200 truncate max-w-[120px]"
                                    title={`${f.nombre} (${f.superficieHa} Ha)`}
                                  >
                                    {f.nombre}
                                  </span>
                                ))}
                                {clientFincas.length > 3 && (
                                  <span className="text-[10px] bg-slate-100 text-slate-600 font-bold px-1.5 py-0.5 rounded">
                                    +{clientFincas.length - 3}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700">
                          {c.contacto && <span className="block font-medium">{c.contacto}</span>}
                          {c.telefono ? <span className="text-xs text-slate-600">{c.telefono}</span> : <span className="text-slate-400 text-xs">-</span>}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit("clientes", c)}
                              className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-lg hover:bg-emerald-50 cursor-pointer"
                              title="Editar cliente"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmSingleDelete(c.id, c.nombre)}
                              className="p-1.5 text-red-500 hover:text-red-700 rounded-lg hover:bg-red-50 cursor-pointer transition-colors"
                              title="Eliminar cliente"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleClientes.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No hay clientes registrados en el catálogo.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            );
          })()}

          {activeCatalog === "fincas" && (() => {
            const visibleFincas = fincas.filter(f => {
              if (!searchTerm) return true;
              const q = searchTerm.toLowerCase();
              const ownersText = Array.isArray(f.clientesNombres) ? f.clientesNombres.join(" ") : (f.clienteNombre || "");
              return f.nombre.toLowerCase().includes(q) || ownersText.toLowerCase().includes(q);
            });
            const visibleIds = visibleFincas.map(f => f.id);
            const isAllSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));

            return (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-bold">
                  <tr>
                    <th className="py-3.5 px-4 w-12 text-center">
                      <button
                        type="button"
                        onClick={() => handleSelectAll(visibleIds)}
                        className="p-1 text-slate-600 hover:text-emerald-700 cursor-pointer rounded transition-colors"
                        title={isAllSelected ? "Deseleccionar todas" : "Seleccionar todas"}
                      >
                        {isAllSelected ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </th>
                    <th className="py-3.5 px-4">Nombre Finca</th>
                    <th className="py-3.5 px-4">Clientes Asignados</th>
                    <th className="py-3.5 px-4">Polígono / Parcela</th>
                    <th className="py-3.5 px-4 text-right">Superficie (Ha)</th>
                    <th className="py-3.5 px-4">Localidad</th>
                    <th className="py-3.5 px-4">Cultivo Principal</th>
                    <th className="py-3.5 px-4 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleFincas.map((f) => {
                    const isSelected = selectedIds.includes(f.id);
                    const owners = clientes.filter(
                      c =>
                        (Array.isArray(c.fincasIds) && c.fincasIds.includes(f.id)) ||
                        (Array.isArray(f.clientesIds) && f.clientesIds.includes(c.id)) ||
                        (f.clienteId === c.id && !Array.isArray(c.fincasIds))
                    );
                    return (
                      <tr key={f.id} className={`hover:bg-slate-50/70 transition-colors ${isSelected ? "bg-emerald-50/40" : ""}`}>
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(f.id)}
                            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">{f.nombre}</td>
                        <td className="py-3 px-4">
                          {owners.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5 max-w-[260px]">
                              {owners.map(owner => (
                                <span
                                  key={owner.id}
                                  className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200"
                                >
                                  <Building2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                  <span className="truncate max-w-[160px]">{owner.nombre}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleUnlinkClientFromFinca(f, owner.id)}
                                    title={`Quitar asignación de ${owner.nombre}`}
                                    className="p-0.5 rounded-full hover:bg-red-100 text-emerald-700 hover:text-red-700 cursor-pointer transition-colors"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400 text-xs italic">Sin cliente</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-mono">Pol {f.poligono || "-"} / Parc {f.parcela || "-"}</td>
                        <td className="py-3 px-4 font-bold text-right text-slate-900">{f.superficieHa} Ha</td>
                        <td className="py-3 px-4 text-slate-600">{f.localidad || "-"}</td>
                        <td className="py-3 px-4 text-slate-700">{f.cultivoPrincipalNombre || "-"}</td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit("fincas", f)}
                              className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-lg hover:bg-emerald-50 cursor-pointer"
                              title="Editar finca"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmSingleDelete(f.id, f.nombre)}
                              className="p-1.5 text-red-500 hover:text-red-700 rounded-lg hover:bg-red-50 cursor-pointer transition-colors"
                              title="Eliminar finca"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleFincas.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No hay fincas registradas en el catálogo.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            );
          })()}

          {activeCatalog === "procedencias" && (() => {
            const visibleProcedencias = (procedencias || []).filter(
              p => !searchTerm || p.nombre.toLowerCase().includes(searchTerm.toLowerCase()) || (p.descripcion && p.descripcion.toLowerCase().includes(searchTerm.toLowerCase()))
            );
            const visibleIds = visibleProcedencias.map(p => p.id);
            const isAllSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));

            return (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-bold">
                  <tr>
                    <th className="py-3.5 px-4 w-12 text-center">
                      <button
                        type="button"
                        onClick={() => handleSelectAll(visibleIds)}
                        className="p-1 text-slate-600 hover:text-emerald-700 cursor-pointer rounded transition-colors"
                        title={isAllSelected ? "Deseleccionar todas" : "Seleccionar todas"}
                      >
                        {isAllSelected ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </th>
                    <th className="py-3.5 px-4">Procedencia / Origen del Cliente</th>
                    <th className="py-3.5 px-4">Descripción / Observaciones</th>
                    <th className="py-3.5 px-4 text-center">Clientes Asociados</th>
                    <th className="py-3.5 px-4 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleProcedencias.map((p) => {
                    const countClientes = clientes.filter(c => (c.procedencia || "").trim().toLowerCase() === p.nombre.trim().toLowerCase()).length;
                    const isSelected = selectedIds.includes(p.id);
                    return (
                      <tr key={p.id} className={`hover:bg-slate-50/70 transition-colors ${isSelected ? "bg-emerald-50/40" : ""}`}>
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(p.id)}
                            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">
                          <div className="flex items-center gap-2">
                            <span className="p-1.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                              <Bookmark className="w-4 h-4" />
                            </span>
                            <span>{p.nombre}</span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{p.descripcion || "-"}</td>
                        <td className="py-3 px-4 text-center">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {countClientes} {countClientes === 1 ? "cliente" : "clientes"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit("procedencias", p)}
                              className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-lg hover:bg-emerald-50 cursor-pointer"
                              title="Editar procedencia"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmSingleDelete(p.id, p.nombre)}
                              className="p-1.5 text-red-500 hover:text-red-700 rounded-lg hover:bg-red-50 cursor-pointer transition-colors"
                              title="Eliminar procedencia"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleProcedencias.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500 text-xs">
                        No hay procedencias registradas aún. Haga clic en "Nuevo Registro Manual" para añadir orígenes (ej: "Cooperativa", "Recomendación", "Feria Agrícola").
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            );
          })()}

          {activeCatalog === "maquinaria" && (() => {
            const visibleMaquinaria = maquinaria.filter(
              m => !searchTerm || m.nombre.toLowerCase().includes(searchTerm.toLowerCase()) || m.matricula.toLowerCase().includes(searchTerm.toLowerCase())
            );
            const visibleIds = visibleMaquinaria.map(m => m.id);
            const isAllSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));

            return (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-bold">
                  <tr>
                    <th className="py-3.5 px-4 w-12 text-center">
                      <button
                        type="button"
                        onClick={() => handleSelectAll(visibleIds)}
                        className="p-1 text-slate-600 hover:text-emerald-700 cursor-pointer rounded transition-colors"
                        title={isAllSelected ? "Deseleccionar todas" : "Seleccionar todas"}
                      >
                        {isAllSelected ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </th>
                    <th className="py-3.5 px-4">Máquina / Equipo</th>
                    <th className="py-3.5 px-4">Tipo</th>
                    <th className="py-3.5 px-4">Matrícula</th>
                    <th className="py-3.5 px-4">Marca y Modelo</th>
                    <th className="py-3.5 px-4">Estado</th>
                    <th className="py-3.5 px-4 text-right">Horas de Uso</th>
                    <th className="py-3.5 px-4 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleMaquinaria.map((m) => {
                    const isSelected = selectedIds.includes(m.id);
                    return (
                      <tr key={m.id} className={`hover:bg-slate-50/70 transition-colors ${isSelected ? "bg-emerald-50/40" : ""}`}>
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(m.id)}
                            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">{m.nombre}</td>
                        <td className="py-3 px-4 capitalize text-slate-600">{m.tipo}</td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-800">{m.matricula || "S/M"}</td>
                        <td className="py-3 px-4 text-slate-600">{m.marcaModelo}</td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            m.estado === "operativo" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                          }`}>
                            {m.estado}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-800">{m.horasUso || 0} h</td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit("maquinaria", m)}
                              className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-lg hover:bg-emerald-50 cursor-pointer"
                              title="Editar maquinaria"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmSingleDelete(m.id, m.nombre)}
                              className="p-1.5 text-red-500 hover:text-red-700 rounded-lg hover:bg-red-50 cursor-pointer transition-colors"
                              title="Eliminar maquinaria"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleMaquinaria.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No hay maquinaria registrada en el catálogo.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            );
          })()}

          {activeCatalog === "aperos" && (() => {
            const visibleAperos = (aperos || []).filter(
              a => !searchTerm || a.nombre.toLowerCase().includes(searchTerm.toLowerCase()) || (a.matricula && a.matricula.toLowerCase().includes(searchTerm.toLowerCase())) || (a.tipo && a.tipo.toLowerCase().includes(searchTerm.toLowerCase()))
            );
            const visibleIds = visibleAperos.map(a => a.id);
            const isAllSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));

            return (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-bold">
                  <tr>
                    <th className="py-3.5 px-4 w-12 text-center">
                      <button
                        type="button"
                        onClick={() => handleSelectAll(visibleIds)}
                        className="p-1 text-slate-600 hover:text-emerald-700 cursor-pointer rounded transition-colors"
                        title={isAllSelected ? "Deseleccionar todos" : "Seleccionar todos"}
                      >
                        {isAllSelected ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </th>
                    <th className="py-3.5 px-4">Apero / Equipo</th>
                    <th className="py-3.5 px-4">Tipo</th>
                    <th className="py-3.5 px-4">Marca y Modelo</th>
                    <th className="py-3.5 px-4">Matrícula / Identif.</th>
                    <th className="py-3.5 px-4">Nº Serie</th>
                    <th className="py-3.5 px-4">Estado</th>
                    <th className="py-3.5 px-4 text-right">Horas / Ha</th>
                    <th className="py-3.5 px-4 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleAperos.map((a) => {
                    const isSelected = selectedIds.includes(a.id);
                    return (
                      <tr key={a.id} className={`hover:bg-slate-50/70 transition-colors ${isSelected ? "bg-emerald-50/40" : ""}`}>
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(a.id)}
                            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-slate-900 block">{a.nombre}</span>
                          {a.notas && <span className="text-[11px] text-slate-500 truncate block max-w-xs">{a.notas}</span>}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-sky-100 text-sky-800 uppercase">
                            {a.tipo || "Apero"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-medium">{a.marcaModelo || "-"}</td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-800">{a.matricula || "S/M"}</td>
                        <td className="py-3 px-4 font-mono text-slate-500 text-xs">{a.numeroSerie || "-"}</td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            a.estado === "operativo" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                          }`}>
                            {a.estado || "operativo"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-slate-800">{a.horasUso || 0}</td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit("aperos", a)}
                              className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-lg hover:bg-emerald-50 cursor-pointer"
                              title="Editar apero"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmSingleDelete(a.id, a.nombre)}
                              className="p-1.5 text-red-500 hover:text-red-700 rounded-lg hover:bg-red-50 cursor-pointer transition-colors"
                              title="Eliminar apero"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleAperos.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-400">
                        No hay aperos registrados aún. Haga clic en "Nuevo Registro Manual" para añadir aperos (ej: atomizadores, gradas, sembradoras, etc.).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            );
          })()}

          {activeCatalog === "cultivos" && (() => {
            const visibleCultivos = cultivos.filter(c => !searchTerm || c.nombre.toLowerCase().includes(searchTerm.toLowerCase()));
            const visibleIds = visibleCultivos.map(c => c.id);
            const isAllSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));

            return (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-bold">
                  <tr>
                    <th className="py-3.5 px-4 w-12 text-center">
                      <button
                        type="button"
                        onClick={() => handleSelectAll(visibleIds)}
                        className="p-1 text-slate-600 hover:text-emerald-700 cursor-pointer rounded transition-colors"
                        title={isAllSelected ? "Deseleccionar todos" : "Seleccionar todos"}
                      >
                        {isAllSelected ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </th>
                    <th className="py-3.5 px-4">Cultivo</th>
                    <th className="py-3.5 px-4">Variedad</th>
                    <th className="py-3.5 px-4">Ciclo</th>
                    <th className="py-3.5 px-4">Notas / Marco</th>
                    <th className="py-3.5 px-4 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleCultivos.map((c) => {
                    const isSelected = selectedIds.includes(c.id);
                    return (
                      <tr key={c.id} className={`hover:bg-slate-50/70 transition-colors ${isSelected ? "bg-emerald-50/40" : ""}`}>
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(c.id)}
                            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">{c.nombre}</td>
                        <td className="py-3 px-4 text-slate-700">{c.variedad || "-"}</td>
                        <td className="py-3 px-4 capitalize text-slate-600">{c.ciclo}</td>
                        <td className="py-3 px-4 text-slate-500">{c.notas || "-"}</td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit("cultivos", c)}
                              className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-lg hover:bg-emerald-50 cursor-pointer"
                              title="Editar cultivo"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmSingleDelete(c.id, c.nombre)}
                              className="p-1.5 text-red-500 hover:text-red-700 rounded-lg hover:bg-red-50 cursor-pointer transition-colors"
                              title="Eliminar cultivo"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleCultivos.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No hay cultivos registrados en el sistema.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            );
          })()}

          {activeCatalog === "labores" && (() => {
            const visibleLabores = labores.filter(l => !searchTerm || l.nombre.toLowerCase().includes(searchTerm.toLowerCase()));
            const visibleIds = visibleLabores.map(l => l.id);
            const isAllSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));

            return (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-bold">
                  <tr>
                    <th className="py-3.5 px-4 w-12 text-center">
                      <button
                        type="button"
                        onClick={() => handleSelectAll(visibleIds)}
                        className="p-1 text-slate-600 hover:text-emerald-700 cursor-pointer rounded transition-colors"
                        title={isAllSelected ? "Deseleccionar todas" : "Seleccionar todas"}
                      >
                        {isAllSelected ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </th>
                    <th className="py-3.5 px-4">Labor Agrícola</th>
                    <th className="py-3.5 px-4">Categoría</th>
                    <th className="py-3.5 px-4">Unidad Habitual</th>
                    <th className="py-3.5 px-4">Descripción de la Tarea</th>
                    <th className="py-3.5 px-4 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleLabores.map((l) => {
                    const isSelected = selectedIds.includes(l.id);
                    return (
                      <tr key={l.id} className={`hover:bg-slate-50/70 transition-colors ${isSelected ? "bg-emerald-50/40" : ""}`}>
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelect(l.id)}
                            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">{l.nombre}</td>
                        <td className="py-3 px-4 capitalize text-slate-600">{l.categoria}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                            {l.unidadHabitual}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-500 max-w-xs truncate">{l.descripcion || "-"}</td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit("labores", l)}
                              className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-lg hover:bg-emerald-50 cursor-pointer"
                              title="Editar labor"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmSingleDelete(l.id, l.nombre)}
                              className="p-1.5 text-red-500 hover:text-red-700 rounded-lg hover:bg-red-50 cursor-pointer transition-colors"
                              title="Eliminar labor"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleLabores.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No hay labores o trabajos agrícolas registrados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            );
          })()}

          {activeCatalog === "operarios" && (() => {
            const visibleUsers = users
              .filter(u => u.role !== "admin")
              .filter(u => !searchTerm || u.name.toLowerCase().includes(searchTerm.toLowerCase()) || u.username.toLowerCase().includes(searchTerm.toLowerCase()));
            const visibleIds = visibleUsers.filter(u => u.id !== "usr-admin").map(u => u.id);
            const isAllSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));

            return (
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-bold">
                  <tr>
                    <th className="py-3.5 px-4 w-12 text-center">
                      <button
                        type="button"
                        onClick={() => handleSelectAll(visibleIds)}
                        className="p-1 text-slate-600 hover:text-emerald-700 cursor-pointer rounded transition-colors"
                        title={isAllSelected ? "Deseleccionar todos" : "Seleccionar todos"}
                      >
                        {isAllSelected ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </th>
                    <th className="py-3.5 px-4">Nombre Completo</th>
                    <th className="py-3.5 px-4">Usuario Asignado</th>
                    <th className="py-3.5 px-4">Contraseña</th>
                    <th className="py-3.5 px-4">Especialidad</th>
                    <th className="py-3.5 px-4">Carnet Fito</th>
                    <th className="py-3.5 px-4 text-center">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleUsers.map((u) => {
                    const isSelected = selectedIds.includes(u.id);
                    return (
                      <tr key={u.id} className={`hover:bg-slate-50/70 transition-colors ${isSelected ? "bg-emerald-50/40" : ""}`}>
                        <td className="py-3 px-4 text-center">
                          <input
                            type="checkbox"
                            disabled={u.id === "usr-admin"}
                            checked={isSelected}
                            onChange={() => handleToggleSelect(u.id)}
                            className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer disabled:opacity-30"
                          />
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900">{u.name}</td>
                        <td className="py-3 px-4 font-mono font-semibold text-emerald-800">{u.username}</td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            (u.passwordHash || u.password) ? "bg-slate-100 text-slate-700" : "bg-amber-50 text-amber-800"
                          }`}>
                            {(u.passwordHash || u.password) ? "Configurada (oculta)" : "Sin asignar"}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{u.specialty}</td>
                        <td className="py-3 px-4">
                          {u.licenseFito ? (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">
                              Sí habilitado
                            </span>
                          ) : (
                            <span className="text-slate-400 text-xs">No</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEdit("operarios", u)}
                              className="p-1.5 text-slate-500 hover:text-emerald-700 rounded-lg hover:bg-emerald-50 cursor-pointer"
                              title="Editar operario"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            {u.id !== "usr-admin" && (
                              <button
                                type="button"
                                onClick={() => confirmSingleDelete(u.id, u.name)}
                                className="p-1.5 text-red-500 hover:text-red-700 rounded-lg hover:bg-red-50 cursor-pointer transition-colors"
                                title="Eliminar operario"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleUsers.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No hay operarios registrados en el sistema.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            );
          })()}
        </div>
      </div>

      {/* Modal: Import from Excel / CSV */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Importar {activeCatalog.toUpperCase()} desde Hoja de Cálculo
                </h3>
              </div>
              <button
                onClick={() => setIsImportModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-4">
              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-emerald-300 hover:border-emerald-500 bg-emerald-50/40 rounded-xl p-6 text-center cursor-pointer transition-colors"
              >
                <Upload className="w-8 h-8 text-emerald-600 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-800">
                  {importFile ? importFile.name : "Haga clic o arrastre un archivo Excel (.xlsx, .csv)"}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Formatos compatibles: Microsoft Excel (.xlsx, .xls) o CSV delimitado por comas
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              {parsedRows.length > 0 && (
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-700 mb-1">
                    <span>Filas detectadas con éxito:</span>
                    <span className="text-emerald-700 font-bold">{parsedRows.length} registros</span>
                  </div>
                  <p className="text-slate-500 text-[11px]">
                    Primer registro de muestra: {JSON.stringify(parsedRows[0]).slice(0, 100)}...
                  </p>
                </div>
              )}

              <div className="flex items-center gap-4 text-xs font-medium text-slate-700">
                <span>Modo de carga:</span>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="mode"
                    checked={importMode === "append"}
                    onChange={() => setImportMode("append")}
                  />
                  Añadir a los existentes
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="mode"
                    checked={importMode === "replace"}
                    onChange={() => setImportMode("replace")}
                  />
                  Reemplazar catálogo
                </label>
              </div>

              {importFeedback && (
                <div className={`p-3 rounded-xl flex items-center gap-2 text-xs font-semibold ${
                  importFeedback.type === "success" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"
                }`}>
                  {importFeedback.type === "success" ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertCircle className="w-4 h-4 text-red-600" />}
                  <span>{importFeedback.message}</span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setIsImportModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={executeImport}
                disabled={parsedRows.length === 0 || isImporting}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
              >
                {isImporting ? "Procesando importación..." : `Importar ${parsedRows.length} filas`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Manual Creation / Editing */}
      {isNewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editingItem ? `Editar Registro en ${activeCatalog.toUpperCase()}` : `Alta Manual en ${activeCatalog.toUpperCase()}`}
              </h3>
              <button
                onClick={() => setIsNewModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveManual} className="py-4 space-y-4 text-xs sm:text-sm">
              {activeCatalog === "clientes" && (
                <div className="space-y-4">
                  {/* Identificación y NIF */}
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                      Datos Identificativos
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nombre / Razón Social *
                        </label>
                        <input
                          type="text"
                          required
                          value={clienteForm.nombre}
                          onChange={(e) => setClienteForm({ ...clienteForm, nombre: e.target.value })}
                          placeholder="Ej: Agropecuaria Los Llanos S.L."
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          NIF / CIF *
                        </label>
                        <input
                          type="text"
                          value={clienteForm.nif}
                          onChange={(e) => setClienteForm({ ...clienteForm, nif: e.target.value })}
                          placeholder="Ej: B14123456 / 12345678Z"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Domicilio, Código Postal, Localidad y Provincia */}
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                      Domicilio y Localización
                    </h4>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Domicilio / Dirección
                      </label>
                      <input
                        type="text"
                        value={clienteForm.domicilio}
                        onChange={(e) => setClienteForm({ ...clienteForm, domicilio: e.target.value })}
                        placeholder="Ej: Ctra. de Jaén Km 14 o Calle Mayor 12"
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Código Postal
                        </label>
                        <input
                          type="text"
                          value={clienteForm.codigoPostal}
                          onChange={(e) => setClienteForm({ ...clienteForm, codigoPostal: e.target.value })}
                          placeholder="Ej: 14010"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Localidad
                        </label>
                        <input
                          type="text"
                          value={clienteForm.localidad}
                          onChange={(e) => setClienteForm({ ...clienteForm, localidad: e.target.value })}
                          placeholder="Ej: Córdoba"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Provincia
                        </label>
                        <input
                          type="text"
                          value={clienteForm.provincia}
                          onChange={(e) => setClienteForm({ ...clienteForm, provincia: e.target.value })}
                          placeholder="Ej: Córdoba"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Procedencia del Cliente */}
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <Bookmark className="w-3.5 h-3.5 text-amber-600" />
                        Procedencia del Cliente
                      </h4>
                      <button
                        type="button"
                        onClick={() => setIsQuickProcOpen(!isQuickProcOpen)}
                        className="text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {isQuickProcOpen ? "Cerrar" : "Nueva Procedencia"}
                      </button>
                    </div>

                    {isQuickProcOpen && (
                      <div className="p-2.5 bg-amber-50 rounded-xl border border-amber-200 flex items-center gap-2">
                        <input
                          type="text"
                          value={quickProcName}
                          onChange={(e) => setQuickProcName(e.target.value)}
                          placeholder="Nombre de procedencia (ej: Cooperativa, Feria...)"
                          className="flex-1 h-9 px-2.5 rounded-lg border border-amber-300 bg-white text-xs"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleQuickCreateProcedencia();
                            }
                          }}
                        />
                        <button
                          type="button"
                          disabled={isSavingQuickProc || !quickProcName.trim()}
                          onClick={handleQuickCreateProcedencia}
                          className="px-3 h-9 bg-amber-700 hover:bg-amber-800 disabled:opacity-50 text-white rounded-lg text-xs font-bold cursor-pointer transition-colors"
                        >
                          {isSavingQuickProc ? "Guardando..." : "Añadir"}
                        </button>
                      </div>
                    )}

                    <div>
                      <select
                        value={clienteForm.procedencia}
                        onChange={(e) => setClienteForm({ ...clienteForm, procedencia: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="">-- Sin procedencia / Seleccionar de la lista --</option>
                        {(procedencias || []).map((p) => (
                          <option key={p.id} value={p.nombre}>
                            {p.nombre} {p.descripcion ? `(${p.descripcion})` : ""}
                          </option>
                        ))}
                      </select>
                      <span className="text-[11px] text-slate-500 mt-1 block">
                        Canal u origen por el que se captó o llegó el cliente (editable también en la pestaña "Procedencias").
                      </span>
                    </div>
                  </div>

                  {/* Asignación de Fincas de su Propiedad */}
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                        Fincas de su Propiedad (Asignación)
                      </h4>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        {clienteForm.fincasIds.length} {clienteForm.fincasIds.length === 1 ? "finca asignada" : "fincas asignadas"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Marque las fincas de las cuales es propietario o titular este cliente. Un cliente puede tener múltiples fincas.
                    </p>

                    {fincas.length > 0 ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-end gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setClienteForm({ ...clienteForm, fincasIds: fincas.map(f => f.id) })}
                            className="text-emerald-700 hover:underline cursor-pointer font-medium"
                          >
                            Seleccionar todas
                          </button>
                          <span className="text-slate-300">•</span>
                          <button
                            type="button"
                            onClick={() => setClienteForm({ ...clienteForm, fincasIds: [] })}
                            className="text-slate-500 hover:underline cursor-pointer font-medium"
                          >
                            Deseleccionar todas
                          </button>
                        </div>

                        <div className="max-h-48 overflow-y-auto space-y-1.5 p-2 bg-white rounded-xl border border-slate-200">
                          {fincas.map((f) => {
                            const isChecked = clienteForm.fincasIds.includes(f.id);
                            const isAssignedToOther = f.clienteId && editingItem && f.clienteId !== editingItem.id && f.clienteNombre && !isChecked;
                            return (
                              <label
                                key={f.id}
                                className={`flex items-start gap-2.5 p-2 rounded-lg cursor-pointer transition-colors text-xs ${
                                  isChecked
                                    ? "bg-emerald-50/80 border border-emerald-200 text-emerald-950 font-medium"
                                    : "hover:bg-slate-50 text-slate-700 border border-transparent"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setClienteForm({
                                        ...clienteForm,
                                        fincasIds: [...clienteForm.fincasIds, f.id]
                                      });
                                    } else {
                                      setClienteForm({
                                        ...clienteForm,
                                        fincasIds: clienteForm.fincasIds.filter(id => id !== f.id)
                                      });
                                    }
                                  }}
                                  className="mt-0.5 h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between">
                                    <span className="font-bold text-slate-900 truncate">{f.nombre}</span>
                                    <span className="text-[11px] font-mono text-slate-600 font-semibold">{f.superficieHa} Ha</span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 flex items-center gap-2">
                                    <span>{f.localidad || "Sin localidad"}</span>
                                    {(f.poligono || f.parcela) && (
                                      <span>Pol {f.poligono || "-"} / Parc {f.parcela || "-"}</span>
                                    )}
                                    {isAssignedToOther && (
                                      <span className="text-amber-700 font-semibold">(Asignada a: {f.clienteNombre})</span>
                                    )}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800">
                        No hay fincas registradas aún. Podrá añadirlas en la pestaña "Fincas" y asignarlas a este cliente.
                      </div>
                    )}
                  </div>

                  {/* Datos de Contacto y Facturación */}
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-3">
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Contacto y Facturación (Opcional)
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Teléfono</label>
                        <input
                          type="text"
                          value={clienteForm.telefono}
                          onChange={(e) => setClienteForm({ ...clienteForm, telefono: e.target.value })}
                          placeholder="600123456"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Correo Electrónico</label>
                        <input
                          type="email"
                          value={clienteForm.email}
                          onChange={(e) => setClienteForm({ ...clienteForm, email: e.target.value })}
                          placeholder="administracion@cliente.com"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Persona de Contacto</label>
                        <input
                          type="text"
                          value={clienteForm.contacto}
                          onChange={(e) => setClienteForm({ ...clienteForm, contacto: e.target.value })}
                          placeholder="Juan Martínez (Gerente)"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Notas / Observaciones</label>
                        <input
                          type="text"
                          value={clienteForm.notas}
                          onChange={(e) => setClienteForm({ ...clienteForm, notas: e.target.value })}
                          placeholder="Observaciones de facturación o trato comercial"
                          className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeCatalog === "fincas" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre de la Finca *</label>
                    <input
                      type="text"
                      required
                      value={fincaForm.nombre}
                      onChange={(e) => setFincaForm({ ...fincaForm, nombre: e.target.value })}
                      placeholder="Ej: Finca Las Viñas - Parcela 4"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-emerald-600" />
                        Clientes Propietarios / Titulares
                      </label>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        {fincaForm.clientesIds.length} {fincaForm.clientesIds.length === 1 ? "titular" : "titulares"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Una finca puede pertenecer a uno o varios clientes a la vez. Marque o desmarque sus titulares sin afectar a los demás.
                    </p>
                    {clientes.length > 0 ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-end gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setFincaForm({ ...fincaForm, clientesIds: clientes.map(c => c.id) })}
                            className="text-emerald-700 hover:underline cursor-pointer font-medium"
                          >
                            Seleccionar todos
                          </button>
                          <span className="text-slate-300">•</span>
                          <button
                            type="button"
                            onClick={() => setFincaForm({ ...fincaForm, clientesIds: [] })}
                            className="text-slate-500 hover:underline cursor-pointer font-medium"
                          >
                            Quitar todos
                          </button>
                        </div>
                        <div className="max-h-44 overflow-y-auto space-y-1 p-2 bg-white rounded-xl border border-slate-200">
                          {clientes.map(c => {
                            const checked = fincaForm.clientesIds.includes(c.id);
                            return (
                              <label
                                key={c.id}
                                className={`flex items-center gap-2.5 p-2 rounded-lg cursor-pointer text-xs transition-colors ${
                                  checked ? "bg-emerald-50/80 border border-emerald-200 text-emerald-950 font-semibold" : "hover:bg-slate-50 text-slate-700 border border-transparent"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setFincaForm({ ...fincaForm, clientesIds: Array.from(new Set([...fincaForm.clientesIds, c.id])) });
                                    } else {
                                      setFincaForm({ ...fincaForm, clientesIds: fincaForm.clientesIds.filter(id => id !== c.id) });
                                    }
                                  }}
                                  className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                                />
                                <span className="truncate flex-1">{c.nombre}</span>
                                {c.localidad && <span className="text-[11px] text-slate-400 shrink-0">{c.localidad}</span>}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 italic">No hay clientes registrados aún.</p>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Polígono</label>
                      <input
                        type="text"
                        value={fincaForm.poligono}
                        onChange={(e) => setFincaForm({ ...fincaForm, poligono: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Parcela</label>
                      <input
                        type="text"
                        value={fincaForm.parcela}
                        onChange={(e) => setFincaForm({ ...fincaForm, parcela: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Superficie (Ha)</label>
                      <input
                        type="number"
                        step="0.1"
                        value={fincaForm.superficieHa}
                        onChange={(e) => setFincaForm({ ...fincaForm, superficieHa: Number(e.target.value) })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>
                </>
              )}

              {activeCatalog === "maquinaria" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre / Denominación *</label>
                    <input
                      type="text"
                      required
                      value={maquinariaForm.nombre}
                      onChange={(e) => setMaquinariaForm({ ...maquinariaForm, nombre: e.target.value })}
                      placeholder="Ej: Tractor John Deere 6155M"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de Maquinaria</label>
                      <select
                        value={maquinariaForm.tipo}
                        onChange={(e) => setMaquinariaForm({ ...maquinariaForm, tipo: e.target.value as any })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      >
                        <option value="tractor">Tractor</option>
                        <option value="cosechadora">Cosechadora</option>
                        <option value="atomizador">Atomizador / Cuba</option>
                        <option value="aperos">Aperos / Discos</option>
                        <option value="remolque">Remolque</option>
                        <option value="otro">Otro</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Matrícula</label>
                      <input
                        type="text"
                        value={maquinariaForm.matricula}
                        onChange={(e) => setMaquinariaForm({ ...maquinariaForm, matricula: e.target.value })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Marca y Modelo</label>
                    <input
                      type="text"
                      value={maquinariaForm.marcaModelo}
                      onChange={(e) => setMaquinariaForm({ ...maquinariaForm, marcaModelo: e.target.value })}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300"
                    />
                  </div>
                </>
              )}

              {activeCatalog === "aperos" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre / Denominación del Apero *</label>
                    <input
                      type="text"
                      required
                      value={aperoForm.nombre}
                      onChange={(e) => setAperoForm({ ...aperoForm, nombre: e.target.value })}
                      placeholder="Ej: Atomizador Fede Qi 3000L / Grada de Discos Ovlac"
                      className="w-full h-10 px-3 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de Apero</label>
                      <select
                        value={aperoForm.tipo}
                        onChange={(e) => setAperoForm({ ...aperoForm, tipo: e.target.value as any })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="atomizador">Atomizador / Cuba</option>
                        <option value="grada">Grada de discos</option>
                        <option value="sembradora">Sembradora</option>
                        <option value="arado">Arado / Vertedera</option>
                        <option value="cultivador">Cultivador / Chisel</option>
                        <option value="trituradora">Trituradora / Desbrozadora</option>
                        <option value="remolque">Remolque / Bañera</option>
                        <option value="rulo">Rulo / Rodillo</option>
                        <option value="pulverizador">Pulverizador / Barra</option>
                        <option value="otro">Otro apero</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Marca y Modelo</label>
                      <input
                        type="text"
                        value={aperoForm.marcaModelo}
                        onChange={(e) => setAperoForm({ ...aperoForm, marcaModelo: e.target.value })}
                        placeholder="Ej: Fede Qi 3000 / Ovlac Minidisc"
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Matrícula / Identif.</label>
                      <input
                        type="text"
                        value={aperoForm.matricula}
                        onChange={(e) => setAperoForm({ ...aperoForm, matricula: e.target.value })}
                        placeholder="Ej: R-1234-BBB o Apero S/M"
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Número de Serie</label>
                      <input
                        type="text"
                        value={aperoForm.numeroSerie}
                        onChange={(e) => setAperoForm({ ...aperoForm, numeroSerie: e.target.value })}
                        placeholder="Nº de chasis o serie"
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Estado</label>
                      <select
                        value={aperoForm.estado}
                        onChange={(e) => setAperoForm({ ...aperoForm, estado: e.target.value as any })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                      >
                        <option value="operativo">Operativo</option>
                        <option value="mantenimiento">En Mantenimiento</option>
                        <option value="baja">De Baja</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Horas / Hectáreas acumuladas</label>
                      <input
                        type="number"
                        min="0"
                        value={aperoForm.horasUso}
                        onChange={(e) => setAperoForm({ ...aperoForm, horasUso: Number(e.target.value) })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Notas / Observaciones</label>
                    <input
                      type="text"
                      value={aperoForm.notas}
                      onChange={(e) => setAperoForm({ ...aperoForm, notas: e.target.value })}
                      placeholder="Ej: Boquillas cerámicas, ancho de trabajo 4m..."
                      className="w-full h-10 px-3 rounded-xl border border-slate-300"
                    />
                  </div>
                </>
              )}

              {activeCatalog === "cultivos" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre del Cultivo *</label>
                    <input
                      type="text"
                      required
                      value={cultivoForm.nombre}
                      onChange={(e) => setCultivoForm({ ...cultivoForm, nombre: e.target.value })}
                      placeholder="Ej: Olivar, Almendro, Cebada..."
                      className="w-full h-10 px-3 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Variedad</label>
                    <input
                      type="text"
                      value={cultivoForm.variedad}
                      onChange={(e) => setCultivoForm({ ...cultivoForm, variedad: e.target.value })}
                      placeholder="Ej: Picual, Arbequina, Kerman..."
                      className="w-full h-10 px-3 rounded-xl border border-slate-300"
                    />
                  </div>
                </>
              )}

              {activeCatalog === "labores" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre del Trabajo Agrícola *</label>
                    <input
                      type="text"
                      required
                      value={laborForm.nombre}
                      onChange={(e) => setLaborForm({ ...laborForm, nombre: e.target.value })}
                      placeholder="Ej: Tratamiento Fitosanitario, Poda..."
                      className="w-full h-10 px-3 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Categoría</label>
                      <select
                        value={laborForm.categoria}
                        onChange={(e) => setLaborForm({ ...laborForm, categoria: e.target.value as any })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      >
                        <option value="tratamiento">Tratamiento</option>
                        <option value="poda">Poda</option>
                        <option value="preparacion">Preparación de suelo</option>
                        <option value="siembra">Siembra</option>
                        <option value="riego">Riego</option>
                        <option value="cosecha">Cosecha</option>
                        <option value="otro">Otro</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Unidad Predilecta</label>
                      <select
                        value={laborForm.unidadHabitual}
                        onChange={(e) => setLaborForm({ ...laborForm, unidadHabitual: e.target.value as any })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      >
                        <option value="hectareas">Hectáreas (Ha)</option>
                        <option value="horas">Horas (h)</option>
                        <option value="ambas">Ambas</option>
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={laborForm.activo}
                      onChange={(e) => setLaborForm({ ...laborForm, activo: e.target.checked })}
                    />
                    Labor activa (si se desactiva, los operarios ya no la ven, pero se conserva en los partes antiguos)
                  </label>
                </>
              )}

              {activeCatalog === "operarios" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre Completo *</label>
                    <input
                      type="text"
                      required
                      value={operarioForm.nombre}
                      onChange={(e) => {
                        const name = e.target.value;
                        const userGuess = name
                          .toLowerCase()
                          .normalize("NFD")
                          .replace(/[\u0300-\u036f]/g, "")
                          .trim()
                          .replace(/\s+/g, ".")
                          .replace(/[^a-z0-9._-]/g, "");
                        setOperarioForm({
                          ...operarioForm,
                          nombre: name,
                          username: operarioUsernameTouched ? operarioForm.username : userGuess
                        });
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Usuario de Acceso *</label>
                      <input
                        type="text"
                        required
                        value={operarioForm.username}
                        onChange={(e) => {
                          setOperarioUsernameTouched(true);
                          setOperarioForm({ ...operarioForm, username: e.target.value });
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {editingItem ? "Nueva Contraseña (opcional)" : "Contraseña Asignada *"}
                      </label>
                      <input
                        type="password"
                        required={!editingItem}
                        value={operarioForm.password}
                        onChange={(e) => setOperarioForm({ ...operarioForm, password: e.target.value })}
                        placeholder={editingItem ? "Dejar en blanco para mantener" : "Clave personal de acceso"}
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono"
                      />
                    </div>
                  </div>
                </>
              )}

              {activeCatalog === "procedencias" && (
                <div className="space-y-4">
                  <div className="bg-amber-50/60 p-3.5 rounded-xl border border-amber-200 space-y-3">
                    <h4 className="text-xs font-bold text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                      <Bookmark className="w-3.5 h-3.5 text-amber-600" />
                      Canal o Procedencia de Clientes
                    </h4>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nombre de la Procedencia / Origen *
                      </label>
                      <input
                        type="text"
                        required
                        value={procedenciaForm.nombre}
                        onChange={(e) => setProcedenciaForm({ ...procedenciaForm, nombre: e.target.value })}
                        placeholder="Ej: Cooperativa, Recomendación, Feria Agrícola, Web..."
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Descripción u Observaciones (Opcional)
                      </label>
                      <input
                        type="text"
                        value={procedenciaForm.descripcion}
                        onChange={(e) => setProcedenciaForm({ ...procedenciaForm, descripcion: e.target.value })}
                        placeholder="Ej: Contactos captados durante la feria del olivar"
                        className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                >
                  {editingItem ? "Guardar Cambios" : "Guardar en Catálogo"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-App Delete Confirmation Modal (never blocked by iframe sandbox) */}
      {deleteModalState && deleteModalState.isOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-red-100 text-red-700 rounded-xl shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {deleteModalState.type === "bulk"
                    ? "Confirmar Eliminación en Bloque"
                    : deleteModalState.type === "demo"
                    ? "Eliminar Clientes de Ejemplo"
                    : "Confirmar Eliminación"}
                </h3>
                <p className="text-xs text-slate-500">
                  {deleteModalState.type === "demo"
                    ? "Limpieza inicial del sistema"
                    : `Catálogo de ${getCatalogDisplayName(deleteModalState.catalog || activeCatalog)}`}
                </p>
              </div>
            </div>

            {deleteModalState.type === "demo" ? (
              <p className="text-sm text-slate-700 mb-4 leading-relaxed">
                ¿Desea eliminar los 4 clientes de demostración y sus fincas de prueba para empezar con sus clientes reales?
              </p>
            ) : deleteModalState.forceRequired ? (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs mb-4">
                <p className="font-bold mb-1">Aviso de dependencias:</p>
                <p>{deleteModalState.errorMessage}</p>
                <p className="mt-2 font-medium">¿Desea forzar la eliminación desvinculando automáticamente los datos asociados?</p>
              </div>
            ) : (
              <div className="text-sm text-slate-700 mb-4 leading-relaxed">
                {deleteModalState.type === "bulk" ? (
                  <p>
                    ¿Está seguro de que desea eliminar permanentemente los{" "}
                    <strong className="text-red-700 font-bold">{deleteModalState.count}</strong> registros seleccionados en{" "}
                    <strong>{getCatalogDisplayName(deleteModalState.catalog || activeCatalog)}</strong>?
                  </p>
                ) : (
                  <p>
                    ¿Está seguro de que desea eliminar permanentemente{" "}
                    <strong className="text-slate-900 font-bold">"{deleteModalState.name}"</strong> del catálogo de{" "}
                    <strong>{getCatalogDisplayName(deleteModalState.catalog || activeCatalog)}</strong>?
                  </p>
                )}
                <span className="block text-xs text-slate-500 mt-2">
                  Esta acción se guardará automáticamente en el sistema y no se puede deshacer.
                </span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                disabled={isBulkDeleting}
                onClick={() => setDeleteModalState(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isBulkDeleting}
                onClick={() => executeDelete(deleteModalState.forceRequired)}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                {isBulkDeleting
                  ? "Eliminando..."
                  : deleteModalState.forceRequired
                  ? "Forzar Eliminación"
                  : deleteModalState.type === "bulk"
                  ? `Sí, Eliminar ${deleteModalState.count} Registros`
                  : deleteModalState.type === "demo"
                  ? "Sí, Borrar Ejemplos"
                  : "Sí, Eliminar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
