import React, { useState, useEffect, useRef } from "react";
import { 
  ShieldCheck, 
  Database, 
  Download, 
  Upload, 
  RefreshCw, 
  Clock, 
  AlertTriangle, 
  CheckCircle2, 
  HardDrive, 
  FileJson,
  Lock,
  Archive,
  Cloud,
  Smartphone,
  Users,
  Flame,
  Copy,
  Check,
  MessageSquare,
  QrCode
} from "lucide-react";
import type { BackupSnapshot, User } from "../types";
import { getPublicAppUrl } from "../lib/appUrl";
import { downloadDatabaseJsonBackup } from "../lib/offlineSync";
import { stripSensitiveUserFields } from "../lib/passwordUtils";

interface BackupsAndSecurityViewProps {
  onDatabaseRestored: () => void;
  onOpenShareWorkers?: () => void;
}

export const BackupsAndSecurityView: React.FC<BackupsAndSecurityViewProps> = ({
  onDatabaseRestored,
  onOpenShareWorkers
}) => {
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [lastBackup, setLastBackup] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [creating, setCreating] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  const currentUrl = getPublicAppUrl();

  // Restore confirm modal
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadBackups = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/backups/list");
      if (res.ok) {
        const data = await res.json();
        setBackups(data.backups);
        setLastBackup(data.lastBackup);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBackups();
  }, []);

  const handleCreateSnapshot = async () => {
    setCreating(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/backups/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      const data = await res.json();
      if (res.ok) {
        setFeedback({ type: "success", message: "¡Copia de seguridad generada y archivada con éxito!" });
        loadBackups();
      } else {
        throw new Error(data.error);
      }
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message || "Error al generar copia de seguridad" });
    } finally {
      setCreating(false);
    }
  };

  const handleRestoreConfirm = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/backups/restore/${restoreTarget}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error);
      }
      setFeedback({ type: "success", message: `${data.message}` });
      setRestoreTarget(null);
      onDatabaseRestored();
      loadBackups();
    } catch (err: any) {
      setFeedback({ type: "error", message: err.message || "Error al restaurar" });
    } finally {
      setRestoring(false);
    }
  };

  const handleExportLiveJson = async () => {
    setExporting(true);
    setFeedback(null);
    try {
      const expRes = await fetch("/api/backups/export");
      if (!expRes.ok) throw new Error((await expRes.json().catch(() => ({}))).error || "No se pudo exportar.");
      const dump = await expRes.json();
      downloadDatabaseJsonBackup({
        ...dump,
        users: (dump.users || []).map(stripSensitiveUserFields) as User[]
      });
      setFeedback({ type: "success", message: "Copia completa descargada en formato JSON." });
    } catch (err: any) {
      setFeedback({ type: "error", message: err?.message || "No se pudo exportar la base de datos desde la nube." });
    } finally {
      setExporting(false);
    }
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return;
    const file = e.target.files[0];
    const reader = new FileReader();

    reader.onload = async (event) => {
      try {
        const content = event.target?.result as string;
        const databaseJson = JSON.parse(content);

        const dataCols = ["clientes", "fincas", "partes", "fichajes", "maquinaria", "aperos", "cultivos", "labores", "procedencias"];
        const hasAnyCol = dataCols.some((c) => Array.isArray(databaseJson[c])) || Array.isArray(databaseJson.users);
        if (!hasAnyCol) {
          throw new Error("El archivo no contiene un volcado JSON válido de Gestión Agrícola Pro.");
        }

        const impRes = await fetch("/api/backups/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ databaseJson })
        });
        if (!impRes.ok) throw new Error((await impRes.json().catch(() => ({}))).error || "El servidor no pudo restaurar la copia.");

        setFeedback({ type: "success", message: "Base de datos externa restaurada y guardada en la nube correctamente." });
        onDatabaseRestored();
        loadBackups();
      } catch (err: any) {
        setFeedback({ type: "error", message: err?.message || "El archivo no contiene un volcado JSON válido de Gestión Agrícola Pro." });
      }
    };

    reader.readAsText(file);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Seguridad y Copias de Seguridad Periódicas
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Protección contra pérdida accidental de datos, snapshots automáticos y recuperación
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleCreateSnapshot}
            disabled={creating}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${creating ? "animate-spin" : ""}`} />
            {creating ? "Generando copia..." : "Crear Copia Manual Ahora"}
          </button>
          <button
            type="button"
            onClick={handleExportLiveJson}
            disabled={exporting}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exporting ? "Exportando nube..." : "Descargar Base de Datos (JSON)"}
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`p-4 rounded-xl flex items-center gap-3 border ${
          feedback.type === "success" ? "bg-emerald-50 border-emerald-200 text-emerald-800" : "bg-red-50 border-red-200 text-red-800"
        }`}>
          {feedback.type === "success" ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <AlertTriangle className="w-5 h-5 text-red-600" />}
          <span className="text-xs sm:text-sm font-semibold">{feedback.message}</span>
        </div>
      )}

      {/* Clarification on Data Storage & Zero Server Fees */}
      <div className="bg-slate-900 text-white p-6 rounded-2xl shadow-sm border border-slate-800 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
            <Flame className="w-6 h-6 fill-current text-amber-400" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                Google Firebase Cloud • Plan Blaze Activo &amp; Alta Disponibilidad
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-400 text-slate-950">
                <Flame className="w-3 h-3 fill-current text-slate-950" />
                Blaze Suscrito
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                Sincronización en Vivo
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
              La base de datos está vinculada a <strong>Google Firebase Firestore</strong> con plan Blaze (Proyecto: <code className="text-amber-300">regal-gateway-bggh3</code>). Esto garantiza que no existan cortes de cuota diaria ni bloqueos: los partes y datos agrícolas están permanentemente asegurados en la nube de Google.
            </p>
          </div>
        </div>

        {/* URL Box for Workers directly in Security tab */}
        <div className="bg-slate-800/80 p-4 rounded-xl border border-slate-700 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Smartphone className="w-4 h-4" />
                Enlace Común Oficial para los Trabajadores
              </span>
              <p className="text-xs text-slate-300 mt-0.5">
                Pase este único enlace a todos los operarios: al entrar introducirán su usuario y contraseña asignados.
              </p>
            </div>
            {onOpenShareWorkers && (
              <button
                type="button"
                onClick={onOpenShareWorkers}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 self-start sm:self-auto shrink-0"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Ver QR e Instrucciones</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 font-mono text-xs sm:text-sm text-emerald-300 select-all truncate">
              {currentUrl}
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  if (navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(currentUrl);
                  }
                  setCopiedUrl(true);
                  setTimeout(() => setCopiedUrl(false), 2500);
                } catch (e) {}
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0 ${
                copiedUrl
                  ? "bg-emerald-600 text-white"
                  : "bg-amber-400 hover:bg-amber-300 text-slate-950"
              }`}
            >
              {copiedUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                  <span>¡Copiada!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar URL</span>
                </>
              )}
            </button>
            <a
              href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                `Hola, aquí tienes el enlace de Gestión Agrícola Pro para rellenar los partes de trabajo:\n${currentUrl}`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-700 hover:bg-emerald-600 text-white transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">WhatsApp</span>
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-800">
          <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700/60">
            <div className="text-xs font-bold text-emerald-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" /> 1. Operarios Simultáneos en Campo
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Cada tractorista u operario abre la app desde el navegador de su teléfono móvil. No hay colisiones ni sobreescrituras: cada parte se sincroniza en vivo en milisegundos.
            </p>
          </div>

          <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700/60">
            <div className="text-xs font-bold text-sky-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5" /> 2. Modo Offline en Zonas Rurales
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Si un operario trabaja en una parcela sin cobertura móvil, el parte se almacena en la caché de su teléfono y se envía automáticamente a Firebase al recuperar la señal.
            </p>
          </div>

          <div className="bg-slate-800/60 p-4 rounded-xl border border-slate-700/60">
            <div className="text-xs font-bold text-amber-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" /> 3. Almacenamiento Permanente Seguro
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              La base de datos Firestore reside en Google Cloud con plan Blaze. Sus datos no caducan, no se borran al reiniciar el contenedor y admiten miles de partes simultáneos.
            </p>
          </div>
        </div>
      </div>

      {/* Security Architecture Highlights */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="h-10 w-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center mb-3">
            <Clock className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-bold text-slate-900 mb-1">Copias en Nube y Disco Temporal</h2>
          <p className="text-xs text-slate-500 leading-relaxed mb-3">
            Los datos activos residen permanentemente en Firebase Firestore. Las instantáneas del disco del servidor se reinician al redesplegar, por lo que recomendamos descargar copias JSON periódicamente.
          </p>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" /> Persistencia en nube activa
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="h-10 w-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center mb-3">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-bold text-slate-900 mb-1">Protección Anti-Borrado Accidental</h2>
          <p className="text-xs text-slate-500 leading-relaxed mb-3">
            Validación de integridad referencial: no es posible borrar clientes con fincas registradas ni operarios con historial de partes sin confirmación forzada.
          </p>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-700 bg-sky-50 px-2 py-0.5 rounded-full border border-sky-200">
            <ShieldCheck className="w-3 h-3" /> Salvaguarda estricta
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
          <div className="h-10 w-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center mb-3">
            <HardDrive className="w-5 h-5" />
          </div>
          <h2 className="text-sm font-bold text-slate-900 mb-1">Exportación & Restauración Externa</h2>
          <p className="text-xs text-slate-500 leading-relaxed mb-3">
            Descargue el volcado JSON directamente desde Firestore en cualquier momento a su ordenador local o restaure un archivo previo en la nube.
          </p>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="text-xs font-bold text-purple-700 hover:text-purple-900 flex items-center gap-1 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Restaurar desde archivo local
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleImportJsonFile}
            className="hidden"
          />
        </div>
      </div>

      {/* Snapshots Archive Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Historial de Instantáneas y Puntos de Restauración ({backups.length})
            </h2>
          </div>
          {lastBackup && (
            <span className="text-xs text-slate-500">
              Último backup: {new Date(lastBackup).toLocaleString("es-ES")}
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-100/70 text-slate-600 uppercase text-[11px] font-bold">
              <tr>
                <th className="py-3 px-4">Archivo / Identificador</th>
                <th className="py-3 px-4">Tipo</th>
                <th className="py-3 px-4">Fecha de Generación</th>
                <th className="py-3 px-4 text-right">Tamaño</th>
                <th className="py-3 px-4 text-center">Acción de Recuperación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {backups.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                    <span className="flex items-center gap-2">
                      <FileJson className="w-4 h-4 text-slate-400" />
                      {b.filename}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <span className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${
                      b.type === "manual" ? "bg-purple-100 text-purple-800" : "bg-emerald-100 text-emerald-800"
                    }`}>
                      {b.type}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    {new Date(b.timestamp).toLocaleString("es-ES")}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-slate-600">{b.sizeKb} KB</td>
                  <td className="py-3 px-4 text-center">
                    <button
                      onClick={() => setRestoreTarget(b.filename)}
                      className="px-3 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                    >
                      Restaurar Este Punto
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal before Restore */}
      {restoreTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-amber-200">
            <div className="flex items-center gap-3 text-amber-600 mb-3">
              <div className="h-10 w-10 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">¿Restaurar copia de seguridad?</h3>
                <span className="text-xs font-mono text-slate-500 truncate block max-w-xs">{restoreTarget}</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Esta operación reemplazará los datos actuales por los contenidos en la instantánea seleccionada. Para su tranquilidad, <b>se creará automáticamente una copia previa de seguridad</b> del estado actual antes de aplicar los cambios.
            </p>

            <div className="flex justify-end gap-2.5">
              <button
                onClick={() => setRestoreTarget(null)}
                disabled={restoring}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleRestoreConfirm}
                disabled={restoring}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
              >
                {restoring ? "Restaurando..." : "Confirmar Restauración"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
