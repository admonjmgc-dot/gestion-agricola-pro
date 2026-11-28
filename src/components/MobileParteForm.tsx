import React, { useState, useEffect, useRef } from "react";
import { 
  Calendar, 
  MapPin, 
  Tractor, 
  Clock, 
  Maximize2, 
  FileText, 
  CheckCircle2, 
  Send, 
  Sparkles, 
  AlertCircle,
  Wheat,
  User as UserIcon,
  ChevronDown,
  Info,
  Check,
  Search,
  X,
  Fuel,
  Layers,
  Users,
  UserCheck,
  UserPlus,
  ChevronRight,
  Star,
  RotateCcw,
  ArrowLeft
} from "lucide-react";
import type { User, Cliente, Finca, Maquinaria, Apero, Cultivo, TrabajoAgricola, ParteTrabajo } from "../types";

interface MobileParteFormProps {
  currentUser: User;
  clientes?: Cliente[];
  fincas?: Finca[];
  maquinariaList?: Maquinaria[];
  maquinaria?: Maquinaria[];
  aperosList?: Apero[];
  aperos?: Apero[];
  cultivos?: Cultivo[];
  labores?: TrabajoAgricola[];
  users?: User[];
  onParteCreated: (parte: ParteTrabajo) => Promise<void> | void;
  onBackHome?: () => void;
}

export const MobileParteForm: React.FC<MobileParteFormProps> = ({
  currentUser,
  clientes = [],
  fincas = [],
  maquinariaList,
  maquinaria = [],
  aperosList,
  aperos = [],
  cultivos = [],
  labores = [],
  users = [],
  onParteCreated,
  onBackHome
}) => {
  const activeMaquinariaList = maquinariaList || maquinaria || [];
  const activeAperosList = aperosList || aperos || [];
  const todayStr = new Date().toISOString().split("T")[0];

  // Form State
  const [fecha, setFecha] = useState<string>(todayStr);
  const [selectedOperarioId, setSelectedOperarioId] = useState<string>(currentUser.id);
  
  // Finca Predictive States
  const [fincaInput, setFincaInput] = useState<string>("");
  const [selectedFincaId, setSelectedFincaId] = useState<string>("");
  const [isSuggestingFinca, setIsSuggestingFinca] = useState<boolean>(false);
  const [filteredFincas, setFilteredFincas] = useState<Finca[]>([]);
  const fincaSuggestionRef = useRef<HTMLDivElement>(null);

  // Cliente Predictive States & Assignment
  const [clienteInput, setClienteInput] = useState<string>("");
  const [selectedClienteId, setSelectedClienteId] = useState<string>("");
  const [isSuggestingCliente, setIsSuggestingCliente] = useState<boolean>(false);
  const [filteredClientes, setFilteredClientes] = useState<Cliente[]>([]);
  const clienteSuggestionRef = useRef<HTMLDivElement>(null);

  // Cultivo Predictive States
  const [cultivoInput, setCultivoInput] = useState<string>("");
  const [selectedCultivoId, setSelectedCultivoId] = useState<string>("");
  const [isSuggestingCultivo, setIsSuggestingCultivo] = useState<boolean>(false);
  const [filteredCultivos, setFilteredCultivos] = useState<Cultivo[]>([]);
  const cultivoSuggestionRef = useRef<HTMLDivElement>(null);

  // Labor Predictive States
  const [laborInput, setLaborInput] = useState<string>("");
  const [selectedLaborId, setSelectedLaborId] = useState<string>("");
  const [isSuggestingLabor, setIsSuggestingLabor] = useState<boolean>(false);
  const [filteredLabores, setFilteredLabores] = useState<TrabajoAgricola[]>([]);
  const laborSuggestionRef = useRef<HTMLDivElement>(null);

  // Hours, Hectares, Jornadas Personal & Gasoil (empty defaults so user enters actual values)
  const [horasTrabajadas, setHorasTrabajadas] = useState<string>("");
  const [hectareasTrabajadas, setHectareasTrabajadas] = useState<string>("");
  const [jornadasPersonal, setJornadasPersonal] = useState<string>("");
  const [litrosGasoil, setLitrosGasoil] = useState<string>("");
  
  // Maquinaria State & Predictive Filter
  const [selectedMaquinariaIds, setSelectedMaquinariaIds] = useState<string[]>([]);
  const [maquinariaSearchInput, setMaquinariaSearchInput] = useState<string>("");
  const [isSuggestingMaquinaria, setIsSuggestingMaquinaria] = useState<boolean>(false);
  const [filteredMaquinaria, setFilteredMaquinaria] = useState<Maquinaria[]>([]);
  const maquinariaSuggestionRef = useRef<HTMLDivElement>(null);

  // Aperos State & Predictive Filter
  const [selectedAperosIds, setSelectedAperosIds] = useState<string[]>([]);
  const [aperoSearchInput, setAperoSearchInput] = useState<string>("");
  const [isSuggestingApero, setIsSuggestingApero] = useState<boolean>(false);
  const [filteredAperos, setFilteredAperos] = useState<Apero[]>([]);
  const aperoSuggestionRef = useRef<HTMLDivElement>(null);

  const [descripcion, setDescripcion] = useState<string>("");

  // Status & UI
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isAdmin = currentUser.role === "admin";
  const [selectionMode, setSelectionMode] = useState<"cliente-primero" | "finca-directa">("cliente-primero");

  // Find all clients assigned to the currently selected finca (or matching finca name)
  const assignedClientsForFinca = React.useMemo(() => {
    if (!fincaInput.trim() && !selectedFincaId) return [];

    const activeFinca = fincas.find(
      (f) => (selectedFincaId && f.id === selectedFincaId) ||
             (fincaInput.trim() && f.nombre.toLowerCase() === fincaInput.trim().toLowerCase())
    );

    const matches: Cliente[] = [];
    const seenIds = new Set<string>();

    clientes.forEach((c) => {
      let isMatch = false;
      // 1. In client's fincasIds array
      if (activeFinca && Array.isArray(c.fincasIds) && c.fincasIds.includes(activeFinca.id)) {
        isMatch = true;
      }
      // 2. Finca's clientesIds / clienteId points to this client
      if (
        activeFinca &&
        ((Array.isArray(activeFinca.clientesIds) && activeFinca.clientesIds.includes(c.id)) ||
          (activeFinca.clienteId && activeFinca.clienteId === c.id))
      ) {
        isMatch = true;
      }
      // 3. Finca's clienteNombre matches client's name (only when finca has no explicit array)
      if (
        activeFinca &&
        !Array.isArray(c.fincasIds) &&
        activeFinca.clienteNombre &&
        activeFinca.clienteNombre.trim().toLowerCase() === c.nombre.trim().toLowerCase()
      ) {
        isMatch = true;
      }
      // 4. Client has a finca with the same name in fincasIds
      if (!activeFinca && fincaInput.trim() && Array.isArray(c.fincasIds)) {
        const hasFincaName = fincas.some(
          f => c.fincasIds?.includes(f.id) && f.nombre.toLowerCase() === fincaInput.trim().toLowerCase()
        );
        if (hasFincaName) isMatch = true;
      }

      if (isMatch && !seenIds.has(c.id)) {
        seenIds.add(c.id);
        matches.push(c);
      }
    });

    return matches;
  }, [clientes, fincas, selectedFincaId, fincaInput]);

  // Find all fincas assigned to the currently selected client
  const assignedFincasForSelectedClient = React.useMemo(() => {
    if (!selectedClienteId && !clienteInput.trim()) return [];

    const activeCliente = clientes.find(
      (c) => (selectedClienteId && c.id === selectedClienteId) ||
             (clienteInput.trim() && c.nombre.toLowerCase() === clienteInput.trim().toLowerCase())
    );

    if (!activeCliente) return [];

    const fIdSet = new Set(Array.isArray(activeCliente.fincasIds) ? activeCliente.fincasIds : []);

    const matches: Finca[] = [];
    const seenIds = new Set<string>();

    fincas.forEach((f) => {
      let isMatch = false;
      if (fIdSet.has(f.id)) isMatch = true;
      if (f.clienteId && f.clienteId === activeCliente.id) isMatch = true;
      if (f.clienteNombre && f.clienteNombre.trim().toLowerCase() === activeCliente.nombre.trim().toLowerCase()) {
        isMatch = true;
      }
      if (isMatch && !seenIds.has(f.id)) {
        seenIds.add(f.id);
        matches.push(f);
      }
    });

    return matches;
  }, [clientes, fincas, selectedClienteId, clienteInput]);

  // Pre-calculate clients that have assigned fincas, sorted by finca count descending
  const clientsWithAssignedFincas = React.useMemo(() => {
    return (clientes || [])
      .map((c) => {
        const clientFincas = fincas.filter(
          (f) =>
            f.clienteId === c.id ||
            (Array.isArray(c.fincasIds) && c.fincasIds.includes(f.id)) ||
            (f.clienteNombre && f.clienteNombre.trim().toLowerCase() === c.nombre.trim().toLowerCase())
        );
        return {
          cliente: c,
          count: clientFincas.length,
          fincas: clientFincas
        };
      })
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [clientes, fincas]);

  // Start form clean: Operario chooses finca using autofilter or typing

  // Handle predictive suggestions for Finca
  useEffect(() => {
    if (!fincaInput.trim()) {
      if (assignedFincasForSelectedClient.length > 0) {
        setFilteredFincas(assignedFincasForSelectedClient);
      } else {
        setFilteredFincas(fincas.slice(0, 15));
      }
      return;
    }

    const query = fincaInput.toLowerCase();
    const matches = fincas.filter((f) => {
      const ownersLabel = Array.isArray(f.clientesNombres) ? f.clientesNombres.join(" ") : (f.clienteNombre || "");
      return (
        f.nombre.toLowerCase().includes(query) ||
        ownersLabel.toLowerCase().includes(query) ||
        (f.localidad && f.localidad.toLowerCase().includes(query)) ||
        (f.poligono && f.poligono.toLowerCase().includes(query)) ||
        (f.parcela && f.parcela.toLowerCase().includes(query))
      );
    });

    // If client is selected, sort that client's fincas to the very top
    if (selectedClienteId) {
      matches.sort((a, b) => {
        const aBelongs = (Array.isArray(a.clientesIds) && a.clientesIds.includes(selectedClienteId)) || a.clienteId === selectedClienteId ? -1 : 1;
        const bBelongs = (Array.isArray(b.clientesIds) && b.clientesIds.includes(selectedClienteId)) || b.clienteId === selectedClienteId ? -1 : 1;
        return aBelongs - bBelongs;
      });
    }

    setFilteredFincas(matches);
  }, [fincaInput, fincas, assignedFincasForSelectedClient, selectedClienteId]);

  // Handle predictive suggestions for Cultivo
  useEffect(() => {
    if (!cultivoInput.trim()) {
      setFilteredCultivos(cultivos.slice(0, 8));
      return;
    }

    const query = cultivoInput.toLowerCase();
    const matches = cultivos.filter((c) =>
      c.nombre.toLowerCase().includes(query) ||
      (c.variedad && c.variedad.toLowerCase().includes(query))
    );

    setFilteredCultivos(matches);
  }, [cultivoInput, cultivos]);

  // Handle predictive suggestions for Labor
  useEffect(() => {
    if (!laborInput.trim()) {
      setFilteredLabores(labores.slice(0, 8));
      return;
    }

    const query = laborInput.toLowerCase();
    const matches = labores.filter((l) =>
      l.nombre.toLowerCase().includes(query) ||
      (l.descripcion && l.descripcion.toLowerCase().includes(query))
    );

    setFilteredLabores(matches);
  }, [laborInput, labores]);

  // Handle predictive suggestions for Maquinaria
  useEffect(() => {
    if (!maquinariaSearchInput.trim()) {
      setFilteredMaquinaria(activeMaquinariaList.slice(0, 10));
      return;
    }

    const query = maquinariaSearchInput.toLowerCase();
    const matches = activeMaquinariaList.filter((m) =>
      m.nombre.toLowerCase().includes(query) ||
      (m.marcaModelo && m.marcaModelo.toLowerCase().includes(query)) ||
      (m.matricula && m.matricula.toLowerCase().includes(query)) ||
      (m.tipo && m.tipo.toLowerCase().includes(query))
    );

    setFilteredMaquinaria(matches);
  }, [maquinariaSearchInput, activeMaquinariaList]);

  // Handle predictive suggestions for Aperos
  useEffect(() => {
    if (!aperoSearchInput.trim()) {
      setFilteredAperos(activeAperosList.slice(0, 10));
      return;
    }

    const query = aperoSearchInput.toLowerCase();
    const matches = activeAperosList.filter((a) =>
      a.nombre.toLowerCase().includes(query) ||
      (a.marcaModelo && a.marcaModelo.toLowerCase().includes(query)) ||
      (a.matricula && a.matricula.toLowerCase().includes(query)) ||
      (a.numeroSerie && a.numeroSerie.toLowerCase().includes(query)) ||
      (a.tipo && a.tipo.toLowerCase().includes(query)) ||
      (a.notas && a.notas.toLowerCase().includes(query))
    );

    setFilteredAperos(matches);
  }, [aperoSearchInput, activeAperosList]);

  // Handle predictive suggestions for Cliente
  useEffect(() => {
    if (!clienteInput.trim()) {
      setFilteredClientes(clientes.slice(0, 10));
      return;
    }

    const query = clienteInput.toLowerCase();
    const matches = clientes.filter((c) =>
      c.nombre.toLowerCase().includes(query) ||
      (c.nif && c.nif.toLowerCase().includes(query)) ||
      (c.cif && c.cif.toLowerCase().includes(query)) ||
      (c.localidad && c.localidad.toLowerCase().includes(query)) ||
      (c.procedencia && c.procedencia.toLowerCase().includes(query)) ||
      (c.telefono && c.telefono.toLowerCase().includes(query))
    );

    setFilteredClientes(matches);
  }, [clienteInput, clientes]);

  // Close suggestions when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (fincaSuggestionRef.current && !fincaSuggestionRef.current.contains(target)) {
        setIsSuggestingFinca(false);
      }
      if (clienteSuggestionRef.current && !clienteSuggestionRef.current.contains(target)) {
        setIsSuggestingCliente(false);
      }
      if (cultivoSuggestionRef.current && !cultivoSuggestionRef.current.contains(target)) {
        setIsSuggestingCultivo(false);
      }
      if (laborSuggestionRef.current && !laborSuggestionRef.current.contains(target)) {
        setIsSuggestingLabor(false);
      }
      if (maquinariaSuggestionRef.current && !maquinariaSuggestionRef.current.contains(target)) {
        setIsSuggestingMaquinaria(false);
      }
      if (aperoSuggestionRef.current && !aperoSuggestionRef.current.contains(target)) {
        setIsSuggestingApero(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelectFincaSuggestion = (finca: Finca) => {
    setFincaInput(finca.nombre);
    setSelectedFincaId(finca.id);
    setIsSuggestingFinca(false);

    // Auto update cultivo if finca has one
    if (finca.cultivoPrincipalNombre) {
      setCultivoInput(finca.cultivoPrincipalNombre);
      if (finca.cultivoPrincipalId) {
        setSelectedCultivoId(finca.cultivoPrincipalId);
      }
    } else if (finca.cultivoPrincipalId) {
      const c = cultivos.find(cu => cu.id === finca.cultivoPrincipalId);
      if (c) {
        setCultivoInput(c.nombre + (c.variedad ? ` (${c.variedad})` : ""));
        setSelectedCultivoId(c.id);
      }
    }

    // Resolve assigned clients for this finca
    const assigned = clientes.filter(c =>
      (Array.isArray(c.fincasIds) && c.fincasIds.includes(finca.id)) ||
      (Array.isArray(finca.clientesIds) && finca.clientesIds.includes(c.id)) ||
      c.id === finca.clienteId ||
      (!Array.isArray(c.fincasIds) && finca.clienteNombre && c.nombre.trim().toLowerCase() === finca.clienteNombre.trim().toLowerCase())
    );

    if (assigned.length === 1) {
      // Exactly 1 client assigned: preselect it
      setSelectedClienteId(assigned[0].id);
      setClienteInput(assigned[0].nombre);
    } else if (assigned.length > 1) {
      // Multiple clients assigned! If currently selected client is one of them, keep it;
      // otherwise, default to the first one, but the user has the box right below to switch
      if (!assigned.some(c => c.id === selectedClienteId)) {
        setSelectedClienteId(assigned[0].id);
        setClienteInput(assigned[0].nombre);
      }
    } else {
      // No client assigned yet in catalog
      if (finca.clienteNombre && finca.clienteNombre !== "Sin cliente") {
        setClienteInput(finca.clienteNombre);
        const match = clientes.find(c => c.nombre.trim().toLowerCase() === finca.clienteNombre?.trim().toLowerCase());
        if (match) setSelectedClienteId(match.id);
      } else {
        setSelectedClienteId("");
        setClienteInput("");
      }
    }
  };

  const handleSelectClienteSuggestion = (c: Cliente) => {
    setClienteInput(c.nombre);
    setSelectedClienteId(c.id);
    setIsSuggestingCliente(false);
  };

  const handleSelectCultivoSuggestion = (cultivo: Cultivo) => {
    setCultivoInput(cultivo.nombre + (cultivo.variedad ? ` (${cultivo.variedad})` : ""));
    setSelectedCultivoId(cultivo.id);
    setIsSuggestingCultivo(false);
  };

  const handleSelectLaborSuggestion = (labor: TrabajoAgricola) => {
    setLaborInput(labor.nombre);
    setSelectedLaborId(labor.id);
    setIsSuggestingLabor(false);
  };

  const toggleMaquinaria = (maqId: string) => {
    setSelectedMaquinariaIds((prev) =>
      prev.includes(maqId) ? prev.filter((id) => id !== maqId) : [...prev, maqId]
    );
  };

  const addMaquinaria = (maqId: string) => {
    if (!selectedMaquinariaIds.includes(maqId)) {
      setSelectedMaquinariaIds((prev) => [...prev, maqId]);
    }
    setMaquinariaSearchInput("");
    setIsSuggestingMaquinaria(false);
  };

  const removeMaquinaria = (maqId: string) => {
    setSelectedMaquinariaIds((prev) => prev.filter((id) => id !== maqId));
  };

  const toggleApero = (aperoId: string) => {
    setSelectedAperosIds((prev) =>
      prev.includes(aperoId) ? prev.filter((id) => id !== aperoId) : [...prev, aperoId]
    );
  };

  const addApero = (aperoId: string) => {
    if (!selectedAperosIds.includes(aperoId)) {
      setSelectedAperosIds((prev) => [...prev, aperoId]);
    }
    setAperoSearchInput("");
    setIsSuggestingApero(false);
  };

  const removeApero = (aperoId: string) => {
    setSelectedAperosIds((prev) => prev.filter((id) => id !== aperoId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const effectiveFecha = fecha || todayStr;
    const cleanFincaName = fincaInput.trim();
    const cleanClienteName = clienteInput.trim();
    const cleanCultivoName = cultivoInput.trim();
    const cleanLaborName = laborInput.trim();
    const cleanDescripcion = descripcion.trim();

    const horasNum = horasTrabajadas.trim() ? Math.max(0, Number(horasTrabajadas) || 0) : 0;
    const haNum = hectareasTrabajadas.trim() ? Math.max(0, Number(hectareasTrabajadas) || 0) : 0;
    const jornNum = jornadasPersonal.trim() ? Math.max(0, Number(jornadasPersonal) || 0) : null;
    const gasoilNum = litrosGasoil.trim() ? Math.max(0, Number(litrosGasoil) || 0) : null;

    const hasAnyData =
      cleanFincaName.length > 0 ||
      cleanClienteName.length > 0 ||
      cleanCultivoName.length > 0 ||
      cleanLaborName.length > 0 ||
      horasNum > 0 ||
      haNum > 0 ||
      (jornNum !== null && jornNum > 0) ||
      (gasoilNum !== null && gasoilNum > 0) ||
      selectedMaquinariaIds.length > 0 ||
      selectedAperosIds.length > 0 ||
      cleanDescripcion.length > 0;

    if (!hasAnyData) {
      setErrorMessage(
        "Introduzca al menos algún dato del trabajo (finca, cliente, labor, horas, hectáreas, maquinaria, gasoil o notas) para guardar el parte."
      );
      return;
    }

    setSubmitting(true);

    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        throw new Error("Sin conexión a internet. No se ha guardado el parte todavía; sus datos siguen aquí para que reintente al recuperar cobertura.");
      }

      const now = Date.now();
      const isoNow = new Date(now).toISOString();
      const opObj = (users || []).find(u => u.id === selectedOperarioId) || currentUser;
      const opName = opObj ? opObj.name : currentUser.name || "Operario";
      const allMaq = maquinaria || maquinariaList || [];
      const allApe = aperos || aperosList || [];
      const maqNombres = allMaq.filter(m => selectedMaquinariaIds.includes(m.id)).map(m => m.nombre);
      const apeNombres = allApe.filter(a => selectedAperosIds.includes(a.id)).map(a => a.nombre);

      const resolvedFincaId =
        selectedFincaId ||
        fincas.find((f) => f.nombre.trim().toLowerCase() === cleanFincaName.toLowerCase())?.id ||
        "";
      const resolvedClienteId =
        selectedClienteId ||
        clientes.find((c) => c.nombre.trim().toLowerCase() === cleanClienteName.toLowerCase())?.id ||
        "";
      const resolvedCultivoId =
        selectedCultivoId ||
        cultivos.find((cu) => {
          const fullLabel = cu.variedad ? `${cu.nombre} (${cu.variedad})` : cu.nombre;
          return (
            cu.nombre.trim().toLowerCase() === cleanCultivoName.toLowerCase() ||
            fullLabel.trim().toLowerCase() === cleanCultivoName.toLowerCase()
          );
        })?.id ||
        "";
      const resolvedLaborId =
        selectedLaborId ||
        labores.find((l) => l.nombre.trim().toLowerCase() === cleanLaborName.toLowerCase())?.id ||
        "";

      const savedParte: ParteTrabajo = {
        id: `pt-${now}`,
        numeroParte: `PT-${new Date(now).getFullYear()}-${String(now).slice(-4)}`,
        fecha: effectiveFecha,
        operarioId: selectedOperarioId,
        operarioNombre: opName,
        clienteId: resolvedClienteId,
        clienteNombre: cleanClienteName,
        fincaId: resolvedFincaId,
        fincaNombre: cleanFincaName,
        cultivoId: resolvedCultivoId,
        cultivoNombre: cleanCultivoName,
        laborNombre: cleanLaborName,
        laborId: resolvedLaborId,
        horasTrabajadas: horasNum,
        hectareasTrabajadas: haNum,
        jornadasPersonal: jornNum,
        litrosGasoil: gasoilNum,
        maquinariaIds: selectedMaquinariaIds,
        maquinariaNombres: maqNombres,
        aperosIds: selectedAperosIds,
        aperosNombres: apeNombres,
        descripcion: cleanDescripcion,
        facturado: false,
        estado: "completado",
        createdAt: isoNow,
        updatedAt: isoNow
      };

      // Await authoritative cloud persistence & finca/client sync in App.tsx (do not reset form if this fails)
      await onParteCreated(savedParte);

      setSuccessMessage(`¡Parte ${savedParte.numeroParte} guardado y confirmado en la nube!`);

      // Reset fields ONLY after confirmed save
      setLaborInput("");
      setSelectedLaborId("");
      setLitrosGasoil("");
      setDescripcion("");
      setSelectedMaquinariaIds([]);
      setSelectedAperosIds([]);
      setMaquinariaSearchInput("");
      setAperoSearchInput("");
      setHorasTrabajadas("");
      setHectareasTrabajadas("");
      setJornadasPersonal("");

      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          "No se pudo guardar el parte en la nube. Revise su conexión e inténtelo de nuevo (sus datos se han conservado)."
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  };

  const selectedFinca = fincas.find(
    (f) => f.id === selectedFincaId || f.nombre.toLowerCase() === fincaInput.trim().toLowerCase()
  );

  return (
    <div className="max-w-2xl mx-auto pb-16">
      {/* Back to Operario Home Button */}
      {onBackHome && (
        <div className="mb-3">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver al Inicio</span>
          </button>
        </div>
      )}

      {/* Top Banner / Mobile Header */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden mb-5">
        <div className="bg-gradient-to-r from-emerald-800 to-emerald-950 p-5 text-white">
          <div className="flex items-center justify-between">
            <div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-700/80 text-emerald-100 border border-emerald-600/50 mb-1">
                <Sparkles className="w-3 h-3" /> Formulario Rápido Móvil
              </span>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Registro de Jornada y Labores
              </h1>
              <p className="text-xs sm:text-sm text-emerald-200 mt-0.5">
                Introducción predictiva de fincas, cultivos y labores
              </p>
            </div>
            <div className="h-12 w-12 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center text-white border border-white/20">
              <Tractor className="w-6 h-6" />
            </div>
          </div>
        </div>

        {/* Notifications */}
        {successMessage && (
          <div className="p-4 bg-emerald-50 border-b border-emerald-200 flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h4 className="text-sm font-bold text-emerald-900">{successMessage}</h4>
              <p className="text-xs text-emerald-700 mt-0.5">
                El informe se ha sincronizado en tiempo real y el administrador ya puede supervisarlo.
              </p>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="p-4 bg-red-50 border-b border-red-200 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h4 className="text-sm font-bold text-red-900">Revise los campos</h4>
              <p className="text-xs text-red-700 mt-0.5">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Main Form */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-7 space-y-6">
          {/* Row 1: Fecha y Operario */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Fecha */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
                <Calendar className="w-4 h-4 text-emerald-600" />
                Fecha del Trabajo
              </label>
              <input
                type="date"
                required
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="w-full h-12 px-3.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-sm focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition-all"
              />
            </div>

            {/* Operario */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
                <UserIcon className="w-4 h-4 text-emerald-600" />
                Operario que realiza la labor
              </label>
              {isAdmin ? (
                <div className="relative">
                  <select
                    value={selectedOperarioId}
                    onChange={(e) => setSelectedOperarioId(e.target.value)}
                    className="w-full h-12 px-3.5 pr-10 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-sm appearance-none focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition-all"
                  >
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.role === "admin" ? "Administrador" : u.specialty || "Operario"})
                      </option>
                    ))}
                  </select>
                  <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                    <ChevronDown className="w-5 h-5" />
                  </div>
                </div>
              ) : (
                <div className="w-full h-12 px-3.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-800 font-medium text-sm flex items-center">
                  {currentUser.name}
                </div>
              )}
            </div>
          </div>

          {/* Sección Unificada: Finca con Autofiltro Inteligente y Titular */}
          <div className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-xs shrink-0">
                  <MapPin className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight">
                    Finca y Parcela de la Jornada
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Escriba el nombre de la finca en el buscador para seleccionarla con el autofiltro
                  </p>
                </div>
              </div>
            </div>

            {/* Finca seleccionada (Tarjeta limpia de confirmación) */}
            {selectedFinca ? (
              <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-700 to-teal-800 text-white shadow-md flex items-center justify-between gap-3 animate-fade-in">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-white text-emerald-700 flex items-center justify-center font-bold shrink-0 shadow-xs">
                    <Check className="w-5 h-5 stroke-[3]" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200 block">
                      Finca asignada al parte
                    </span>
                    <p className="text-sm sm:text-base font-extrabold truncate text-white">
                      {selectedFinca.nombre} ({selectedFinca.superficieHa} Ha)
                    </p>
                    <p className="text-[11px] text-emerald-100/90 truncate">
                      {clienteInput ? `Titular: ${clienteInput} • ` : ""}Pol. {selectedFinca.poligono || "-"} Parc. {selectedFinca.parcela || "-"} • {selectedFinca.localidad || "Sin localidad"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFincaId("");
                    setFincaInput("");
                    setIsSuggestingFinca(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-bold transition-all cursor-pointer shrink-0"
                >
                  Cambiar finca
                </button>
              </div>
            ) : (
              /* Campo Finca con Autofiltro Predictivo en tiempo real */
              <div className="relative" ref={fincaSuggestionRef}>
                <label className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                    Finca / Explotación
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    Autofiltro inteligente
                  </span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={fincaInput}
                    onChange={(e) => {
                      setFincaInput(e.target.value);
                      setSelectedFincaId("");
                      setIsSuggestingFinca(true);
                    }}
                    onFocus={() => setIsSuggestingFinca(true)}
                    placeholder="Escriba aquí el nombre de la finca si la conoce (opcional)"
                    autoComplete="off"
                    className="w-full h-12 px-4 pr-10 rounded-xl border-2 border-emerald-500/40 bg-white text-slate-900 font-medium text-sm focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition-all placeholder:text-slate-400"
                  />
                  {fincaInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setFincaInput("");
                        setSelectedFincaId("");
                        setIsSuggestingFinca(true);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 cursor-pointer p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Desplegable predictivo: aparece conforme van metiendo los datos */}
                {isSuggestingFinca && (
                  <div className="absolute z-30 left-0 right-0 mt-1 bg-white rounded-2xl shadow-xl border border-slate-200 divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    <div className="p-2.5 bg-slate-50 text-[11px] font-medium text-slate-500 flex justify-between items-center">
                      <span>{fincaInput.trim() ? "Fincas coincidentes:" : "Fincas disponibles (escriba para filtrar):"}</span>
                      <span className="font-semibold text-emerald-700">{filteredFincas.length} resultados</span>
                    </div>
                    {filteredFincas.length > 0 ? (
                      filteredFincas.map((f) => (
                        <button
                          type="button"
                          key={f.id}
                          onClick={() => handleSelectFincaSuggestion(f)}
                          className="w-full text-left px-4 py-3 hover:bg-emerald-50/80 transition-colors flex items-center justify-between group cursor-pointer"
                        >
                          <div className="min-w-0 flex-1 pr-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-bold text-slate-900 group-hover:text-emerald-800">
                                {f.nombre}
                              </p>
                              {f.clienteNombre && (
                                <span className="text-[10px] bg-emerald-100 text-emerald-900 px-2 py-0.5 rounded font-bold border border-emerald-200">
                                  {f.clienteNombre}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {f.superficieHa} Ha • Polígono {f.poligono || "-"} Parcela {f.parcela || "-"} • {f.localidad || "Sin localidad"}
                            </p>
                          </div>
                          <span className="text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 group-hover:bg-emerald-600 group-hover:text-white transition-colors shrink-0">
                            Elegir 👉
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="p-4 text-center text-xs text-slate-500">
                        No hay fincas que coincidan con "{fincaInput}". Se guardará con este nombre personalizado.
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Bloque del Cliente / Titular: se auto-rellena con la finca o se busca con autofiltro */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700">
                  <Users className="w-3.5 h-3.5 text-emerald-600" />
                  Cliente / Titular del Trabajo
                </label>
                {clienteInput ? (
                  <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-100/90 px-2.5 py-0.5 rounded-full border border-emerald-300 flex items-center gap-1">
                    <Check className="w-3 h-3 text-emerald-600" />
                    Titular asignado
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                    Se auto-rellena al elegir finca
                  </span>
                )}
              </div>

              {/* Si la finca seleccionada tiene múltiples titulares asociados, permitir elegir cuál */}
              {assignedClientsForFinca.length > 1 && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700">
                    Esta finca tiene varios titulares asociados. Seleccione el correspondiente a esta labor:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {assignedClientsForFinca.map((c) => {
                      const isSelected = selectedClienteId === c.id || clienteInput.trim().toLowerCase() === c.nombre.trim().toLowerCase();
                      return (
                        <button
                          type="button"
                          key={c.id}
                          onClick={() => {
                            setSelectedClienteId(c.id);
                            setClienteInput(c.nombre);
                            setIsSuggestingCliente(false);
                          }}
                          className={`text-left p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center justify-between ${
                            isSelected ? "bg-emerald-50 border-emerald-600 text-emerald-950 ring-2 ring-emerald-500/25" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <span className="truncate">{c.nombre}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Cuadro de Autocompletado Predictivo para Cliente (solo si desea buscar o modificarlo) */}
              <div className="relative" ref={clienteSuggestionRef}>
                <div className="relative">
                  <input
                    type="text"
                    value={clienteInput}
                    onChange={(e) => {
                      setClienteInput(e.target.value);
                      setSelectedClienteId("");
                      setIsSuggestingCliente(true);
                    }}
                    onFocus={() => setIsSuggestingCliente(true)}
                    placeholder="Titular del trabajo (opcional: se asigna automáticamente a la finca al guardar)"
                    autoComplete="off"
                    className="w-full h-11 px-3.5 pr-10 rounded-xl border border-slate-300 bg-white text-slate-900 font-medium text-sm focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition-all placeholder:text-slate-400"
                  />
                  {clienteInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setClienteInput("");
                        setSelectedClienteId("");
                        setIsSuggestingCliente(true);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500 cursor-pointer p-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Menú desplegable predictivo para Clientes: solo cuando el usuario escribe */}
                {isSuggestingCliente && (clienteInput.trim().length > 0) && (
                  <div className="absolute z-30 left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 divide-y divide-slate-100 max-h-60 overflow-y-auto">
                    <div className="p-2.5 bg-slate-50 text-[11px] font-medium text-slate-500 flex justify-between items-center">
                      <span>Clientes coincidentes:</span>
                      <span className="font-semibold text-emerald-700">{filteredClientes.length} opciones</span>
                    </div>

                    {filteredClientes.length > 0 ? (
                      filteredClientes.map((c) => (
                        <button
                          type="button"
                          key={c.id}
                          onClick={() => handleSelectClienteSuggestion(c)}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50/80 transition-colors flex items-center justify-between group cursor-pointer"
                        >
                          <div>
                            <p className="text-sm font-semibold text-slate-800 group-hover:text-emerald-800">
                              {c.nombre}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {c.nif ? `NIF: ${c.nif} • ` : ""}{c.localidad || "Sin localidad"}
                            </p>
                          </div>
                          <span className="text-[10px] font-semibold px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                            Seleccionar
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="p-3 text-center text-xs text-slate-500">
                        No se encontraron clientes que coincidan con "{clienteInput}".
                      </div>
                    )}

                    {/* Opción para registrar cliente nuevo con asignación automática */}
                    {clienteInput.trim() && !clientes.some(c => c.nombre.toLowerCase() === clienteInput.trim().toLowerCase()) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedClienteId("");
                          setIsSuggestingCliente(false);
                        }}
                        className="w-full text-left p-3 bg-emerald-50/60 hover:bg-emerald-100/80 text-emerald-950 transition-colors flex items-center justify-between cursor-pointer border-t border-emerald-100"
                      >
                        <div className="flex items-center gap-2.5">
                          <UserPlus className="w-4 h-4 text-emerald-700 shrink-0" />
                          <div>
                            <p className="text-xs font-bold text-emerald-900">
                              Registrar "{clienteInput.trim()}" como nuevo cliente
                            </p>
                            <p className="text-[11px] text-emerald-700">
                              Se creará en el catálogo y se le vinculará la finca "{fincaInput || 'actual'}" automáticamente al guardar.
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2.5 py-1 rounded-md bg-emerald-600 text-white shrink-0">
                          Usar nuevo
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Row 3: Cultivo (búsqueda e introducción predictiva) */}
          <div className="relative" ref={cultivoSuggestionRef}>
            <div className="flex items-center justify-between mb-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
                <Wheat className="w-4 h-4 text-emerald-600" />
                Cultivo (Lista predictiva)
              </label>
              <span className="text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                Sugerencias instantáneas
              </span>
            </div>

            <div className="relative">
              <input
                type="text"
                value={cultivoInput}
                onChange={(e) => {
                  setCultivoInput(e.target.value);
                  setSelectedCultivoId("");
                  setIsSuggestingCultivo(true);
                }}
                onFocus={() => setIsSuggestingCultivo(true)}
                placeholder="Escriba o elija cultivo (ej: Olivar Picual, Viña, Almendro, Cereal...)"
                autoComplete="off"
                className="w-full h-12 px-4 pr-24 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-sm focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition-all placeholder:text-slate-400"
              />
              <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none text-xs flex items-center gap-1.5">
                {isSuggestingCultivo ? "Filtrando..." : "Autocompletado"}
              </div>
            </div>

            {/* Predictive Dropdown Suggestions for Cultivo */}
            {isSuggestingCultivo && (
              <div className="absolute z-30 left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 divide-y divide-slate-100 max-h-60 overflow-y-auto">
                <div className="p-2.5 bg-slate-50 text-[11px] font-medium text-slate-500 flex justify-between items-center">
                  <span>Cultivos registrados en el catálogo:</span>
                  <span className="font-semibold text-emerald-700">{filteredCultivos.length} opciones</span>
                </div>
                {filteredCultivos.length > 0 ? (
                  filteredCultivos.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => handleSelectCultivoSuggestion(c)}
                      className="w-full text-left px-4 py-2.5 hover:bg-emerald-50/80 transition-colors flex items-center justify-between group cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-800 group-hover:text-emerald-800">
                          {c.nombre} {c.variedad ? `(${c.variedad})` : ""}
                        </p>
                        {c.notas && (
                          <p className="text-xs text-slate-500 line-clamp-1">{c.notas}</p>
                        )}
                      </div>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 group-hover:bg-emerald-100 group-hover:text-emerald-700 capitalize">
                        {c.ciclo}
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="p-3 text-center text-xs text-slate-500">
                    No hay cultivos registrados con ese término. Se guardará como cultivo personalizado.
                  </div>
                )}
              </div>
            )}

            {/* Quick-pill popular suggestions for Cultivo */}
            {cultivos.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5 items-center">
                <span className="text-[11px] text-slate-500 self-center mr-1">Rápidas:</span>
                {cultivos.slice(0, 5).map((c) => {
                  const label = `${c.nombre}${c.variedad ? ` (${c.variedad})` : ""}`;
                  return (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => handleSelectCultivoSuggestion(c)}
                      className={`text-xs px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                        cultivoInput.toLowerCase().includes(c.nombre.toLowerCase())
                          ? "bg-emerald-600 text-white border-emerald-600 font-medium shadow-xs"
                          : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Row 4: Labor realizada con lista predictiva sugerida */}
          <div className="relative" ref={laborSuggestionRef}>
            <label className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                Labor Agrícola Realizada (Lista predictiva)
              </span>
              <span className="text-[11px] font-normal text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                Sugerencias instantáneas
              </span>
            </label>

            <div className="relative">
              <input
                type="text"
                value={laborInput}
                onChange={(e) => {
                  setLaborInput(e.target.value);
                  setSelectedLaborId("");
                  setIsSuggestingLabor(true);
                }}
                onFocus={() => setIsSuggestingLabor(true)}
                placeholder="Escriba o elija labor si aplica (opcional)"
                autoComplete="off"
                className="w-full h-12 px-4 pr-24 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-sm focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition-all placeholder:text-slate-400"
              />
              <div className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none text-xs flex items-center gap-1.5">
                {isSuggestingLabor ? "Filtrando..." : "Autocompletado"}
              </div>
            </div>

            {/* Predictive Dropdown Suggestions for Labor */}
            {isSuggestingLabor && (
              <div className="absolute z-30 left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 divide-y divide-slate-100 max-h-60 overflow-y-auto">
                <div className="p-2.5 bg-slate-50 text-[11px] font-medium text-slate-500 flex justify-between items-center">
                  <span>Sugerencias del catálogo agrícola:</span>
                  <span className="font-semibold text-emerald-700">{filteredLabores.length} opciones</span>
                </div>
                {filteredLabores.length > 0 ? (
                  filteredLabores.map((labor) => (
                    <button
                      type="button"
                      key={labor.id}
                      onClick={() => handleSelectLaborSuggestion(labor)}
                      className="w-full text-left px-4 py-2.5 hover:bg-emerald-50/80 transition-colors flex items-center justify-between group cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-800 group-hover:text-emerald-800">
                          {labor.nombre}
                        </p>
                        {labor.descripcion && (
                          <p className="text-xs text-slate-500 line-clamp-1">{labor.descripcion}</p>
                        )}
                      </div>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 group-hover:bg-emerald-100 group-hover:text-emerald-700">
                        {labor.unidadHabitual === "ambas" ? "Ha / Horas" : labor.unidadHabitual}
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="p-3 text-center text-xs text-slate-500">
                    No hay labores registradas con ese término. Se guardará como tarea personalizada.
                  </div>
                )}
              </div>
            )}

            {/* Quick-pill popular suggestions for Labor */}
            <div className="mt-2 flex flex-wrap gap-1.5 items-center">
              <span className="text-[11px] text-slate-500 self-center mr-1">Rápidas:</span>
              {labores.slice(0, 4).map((l) => (
                <button
                  type="button"
                  key={l.id}
                  onClick={() => handleSelectLaborSuggestion(l)}
                  className={`text-xs px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                    laborInput === l.nombre
                      ? "bg-emerald-600 text-white border-emerald-600 font-medium shadow-xs"
                      : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
                  }`}
                >
                  {l.nombre.split("(")[0].trim()}
                </button>
              ))}
            </div>
          </div>

          {/* Row 5: Rendimiento de la jornada (Horas, Superficie y Jornadas Personal) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 bg-slate-50 p-4 rounded-xl border border-slate-200/80">
            {/* Horas Trabajadas */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
                <Clock className="w-4 h-4 text-emerald-600" />
                Horas Trabajadas (H)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="24"
                  placeholder="Ej: 8"
                  value={horasTrabajadas}
                  onChange={(e) => setHorasTrabajadas(e.target.value)}
                  className="w-full h-12 px-3.5 pr-16 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-base focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 placeholder:text-slate-400 placeholder:font-normal placeholder:text-sm"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                  HORAS
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Tiempo total invertido en la tarea</p>
            </div>

            {/* Superficie Cubierta */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
                <Maximize2 className="w-4 h-4 text-emerald-600" />
                Superficie Cubierta (Ha)
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="Ej: 3.5"
                  value={hectareasTrabajadas}
                  onChange={(e) => setHectareasTrabajadas(e.target.value)}
                  className="w-full h-12 px-3.5 pr-20 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-base focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 placeholder:text-slate-400 placeholder:font-normal placeholder:text-sm"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                  HECTÁREAS
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Superficie tratada o cosechada</p>
            </div>

            {/* Jornadas Personal */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
                <Users className="w-4 h-4 text-emerald-600" />
                Jornadas Personal
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  placeholder="Ej: 1, 2, 3..."
                  value={jornadasPersonal}
                  onChange={(e) => setJornadasPersonal(e.target.value)}
                  className="w-full h-12 px-3.5 pr-22 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-base focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 placeholder:text-slate-400 placeholder:font-normal placeholder:text-sm"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                  JORNADAS
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Peonadas o jornales de personal</p>
            </div>
          </div>

          {/* Row 6: Campo 1 - Maquinaria (Tractores y Vehículos) */}
          <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-800">
                <Tractor className="w-4 h-4 text-emerald-600" />
                Maquinaria (Tractor / Cosechadora / Vehículo)
              </label>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                {selectedMaquinariaIds.length} {selectedMaquinariaIds.length === 1 ? "máquina" : "máquinas"}
              </span>
            </div>

            {/* Predictive Filter Input for Maquinaria */}
            <div className="relative" ref={maquinariaSuggestionRef}>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Escriba para buscar o filtrar maquinaria (ej: John Deere, New Holland...)"
                  value={maquinariaSearchInput}
                  onFocus={() => setIsSuggestingMaquinaria(true)}
                  onChange={(e) => {
                    setMaquinariaSearchInput(e.target.value);
                    setIsSuggestingMaquinaria(true);
                  }}
                  className="w-full h-11 pl-10 pr-9 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20"
                />
                {maquinariaSearchInput && (
                  <button
                    type="button"
                    onClick={() => setMaquinariaSearchInput("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Predictive Dropdown for Maquinaria */}
              {isSuggestingMaquinaria && (
                <div className="absolute z-30 left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {filteredMaquinaria.length > 0 ? (
                    filteredMaquinaria.map((maq) => {
                      const isSelected = selectedMaquinariaIds.includes(maq.id);
                      return (
                        <div
                          key={maq.id}
                          onClick={() => toggleMaquinaria(maq.id)}
                          className={`p-2.5 flex items-center justify-between cursor-pointer transition-colors ${
                            isSelected ? "bg-emerald-50 text-emerald-900" : "hover:bg-slate-50 text-slate-800"
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <p className="text-xs font-bold truncate">{maq.nombre}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {maq.marcaModelo} {maq.matricula ? `• Mat: ${maq.matricula}` : ""}
                            </p>
                          </div>
                          <div
                            className={`w-5 h-5 rounded flex items-center justify-center shrink-0 border transition-all ${
                              isSelected ? "bg-emerald-600 border-emerald-600 text-white" : "border-slate-300 bg-white"
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5" />}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-3 text-center text-xs text-slate-500">
                      No se encontró maquinaria con ese criterio de búsqueda.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Selected Maquinaria Chips */}
            {selectedMaquinariaIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {selectedMaquinariaIds.map((id) => {
                  const maq = activeMaquinariaList.find((m) => m.id === id);
                  if (!maq) return null;
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-medium"
                    >
                      <Tractor className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate max-w-[200px]">{maq.nombre}</span>
                      {maq.matricula && (
                        <span className="text-[10px] font-mono text-emerald-700">({maq.matricula})</span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeMaquinaria(id)}
                        className="text-emerald-700 hover:text-emerald-950 hover:bg-emerald-200/60 rounded p-0.5 cursor-pointer ml-0.5"
                        title="Quitar"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Quick Grid Selector for Maquinaria */}
            <div className="pt-1">
              <span className="text-[11px] font-medium text-slate-500 block mb-1.5">
                Selección directa de parque de maquinaria:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto p-1">
                {activeMaquinariaList.map((maq) => {
                  const isSelected = selectedMaquinariaIds.includes(maq.id);
                  return (
                    <button
                      type="button"
                      key={maq.id}
                      onClick={() => toggleMaquinaria(maq.id)}
                      className={`flex items-center justify-between p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? "bg-emerald-50 border-emerald-500 shadow-xs ring-1 ring-emerald-500"
                          : "bg-white hover:bg-slate-100 border-slate-200"
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <p className={`text-xs font-bold truncate ${isSelected ? "text-emerald-950" : "text-slate-800"}`}>
                          {maq.nombre}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {maq.marcaModelo} {maq.matricula ? `(${maq.matricula})` : ""}
                        </p>
                      </div>
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-all ${
                          isSelected
                            ? "bg-emerald-600 border-emerald-600 text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Row 6.5: Campo 2 - Aperos de Trabajo */}
          <div className="bg-sky-50/50 border border-sky-200/80 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-800">
                <Layers className="w-4 h-4 text-sky-600" />
                Aperos de Trabajo (Atomizador / Grada / Sembradora / Remolque...)
              </label>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                {selectedAperosIds.length} {selectedAperosIds.length === 1 ? "apero" : "aperos"}
              </span>
            </div>

            {/* Predictive Filter Input for Aperos */}
            <div className="relative" ref={aperoSuggestionRef}>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Escriba para buscar o filtrar aperos (ej: Atomizador, Grada, Solà, Ovlac...)"
                  value={aperoSearchInput}
                  onFocus={() => setIsSuggestingApero(true)}
                  onChange={(e) => {
                    setAperoSearchInput(e.target.value);
                    setIsSuggestingApero(true);
                  }}
                  className="w-full h-11 pl-10 pr-9 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:ring-2 focus:ring-sky-500/20"
                />
                {aperoSearchInput && (
                  <button
                    type="button"
                    onClick={() => setAperoSearchInput("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Predictive Dropdown for Aperos */}
              {isSuggestingApero && (
                <div className="absolute z-30 left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 max-h-56 overflow-y-auto divide-y divide-slate-100">
                  {filteredAperos.length > 0 ? (
                    filteredAperos.map((apero) => {
                      const isSelected = selectedAperosIds.includes(apero.id);
                      return (
                        <div
                          key={apero.id}
                          onClick={() => toggleApero(apero.id)}
                          className={`p-2.5 flex items-center justify-between cursor-pointer transition-colors ${
                            isSelected ? "bg-sky-50 text-sky-950" : "hover:bg-slate-50 text-slate-800"
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <p className="text-xs font-bold truncate">{apero.nombre}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {apero.tipo ? `${apero.tipo.toUpperCase()} • ` : ""}
                              {apero.marcaModelo} {apero.matricula ? `• Mat: ${apero.matricula}` : ""}
                            </p>
                          </div>
                          <div
                            className={`w-5 h-5 rounded flex items-center justify-center shrink-0 border transition-all ${
                              isSelected ? "bg-sky-600 border-sky-600 text-white" : "border-slate-300 bg-white"
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5" />}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-3 text-center text-xs text-slate-500">
                      No se encontraron aperos con ese criterio de búsqueda.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Selected Aperos Chips */}
            {selectedAperosIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {selectedAperosIds.map((id) => {
                  const apero = activeAperosList.find((a) => a.id === id);
                  if (!apero) return null;
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-100/80 border border-sky-300 text-sky-900 text-xs font-medium"
                    >
                      <Layers className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                      <span className="truncate max-w-[200px]">{apero.nombre}</span>
                      {apero.matricula && apero.matricula !== "Apero S/M" && (
                        <span className="text-[10px] font-mono text-sky-700">({apero.matricula})</span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeApero(id)}
                        className="text-sky-700 hover:text-sky-950 hover:bg-sky-200/60 rounded p-0.5 cursor-pointer ml-0.5"
                        title="Quitar"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Quick Grid Selector for Aperos */}
            <div className="pt-1">
              <span className="text-[11px] font-medium text-slate-500 block mb-1.5">
                Selección directa de catálogo de aperos:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto p-1">
                {activeAperosList.map((apero) => {
                  const isSelected = selectedAperosIds.includes(apero.id);
                  return (
                    <button
                      type="button"
                      key={apero.id}
                      onClick={() => toggleApero(apero.id)}
                      className={`flex items-center justify-between p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? "bg-sky-50 border-sky-500 shadow-xs ring-1 ring-sky-500"
                          : "bg-white hover:bg-slate-100 border-slate-200"
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <p className={`text-xs font-bold truncate ${isSelected ? "text-sky-950" : "text-slate-800"}`}>
                          {apero.nombre}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {apero.tipo ? `${apero.tipo} • ` : ""}
                          {apero.marcaModelo}
                        </p>
                      </div>
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-all ${
                          isSelected
                            ? "bg-sky-600 border-sky-600 text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Row 7: Litros de Gasoil Consumidos (Opcional según labor) */}
          <div className="bg-amber-50/50 border border-amber-200/70 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-800">
                <Fuel className="w-4 h-4 text-amber-600" />
                Litros de Gasoil Consumidos
              </label>
              <span className="text-[11px] font-medium text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-md">
                Opcional según labor
              </span>
            </div>
            <div className="relative">
              <input
                type="number"
                step="1"
                min="0"
                value={litrosGasoil}
                onChange={(e) => setLitrosGasoil(e.target.value)}
                placeholder="Ej: 35 (dejar vacío si no aplica a la labor)"
                className="w-full h-12 px-3.5 pr-20 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-base focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20 transition-all placeholder:text-slate-400 placeholder:font-normal placeholder:text-sm"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-700">
                LITROS
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">
              Rellene con el combustible repostado o estimado durante la jornada, o déjelo en blanco si la tarea no consumió gasoil.
            </p>
          </div>

          {/* Row 8: Observaciones o Incidencias de campo */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700 mb-1.5">
              <FileText className="w-4 h-4 text-emerald-600" />
              Observaciones / Incidencias de Campo
            </label>
            <textarea
              rows={3}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Dosis de producto, anomalías en la parcela, condiciones climatológicas o averías de maquinaria..."
              className="w-full p-3.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 text-sm focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full h-14 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base shadow-lg shadow-emerald-700/20 flex items-center justify-center gap-2 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Guardando en base de datos...</span>
                </>
              ) : (
                <>
                  <Send className="w-5 h-5" />
                  <span>Guardar y Enviar Parte de Trabajo</span>
                </>
              )}
            </button>
            <p className="text-center text-xs text-slate-400 mt-2.5 flex items-center justify-center gap-1">
              <Info className="w-3.5 h-3.5" />
              Los datos se guardan inmediatamente en la base de datos centralizada con copia de seguridad.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
};
