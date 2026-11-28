import React from "react";
import { 
  Tractor, 
  LayoutDashboard, 
  ClipboardList, 
  Users, 
  Database, 
  FileText, 
  ShieldCheck, 
  LogOut, 
  PlusCircle,
  Clock,
  Sparkles,
  Cloud,
  CheckCircle2,
  Smartphone,
  Share2,
  Flame,
  Home
} from "lucide-react";
import type { User } from "../types";

interface NavbarProps {
  currentUser: User;
  currentTab: string;
  onTabChange: (tab: string) => void;
  onLogout: () => void;
  lastBackupTime?: string;
  onOpenShareWorkers?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  currentTab,
  onTabChange,
  onLogout,
  lastBackupTime,
  onOpenShareWorkers
}) => {
  const isAdmin = currentUser.role === "admin";

  return (
    <header className="bg-slate-900 text-white sticky top-0 z-40 shadow-md border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand Logo & Name */}
          <div className="flex items-center space-x-3 cursor-pointer" onClick={() => onTabChange(isAdmin ? "dashboard" : "operario-inicio")}>
            <div className="h-10 w-10 rounded-lg bg-emerald-600 flex items-center justify-center text-white shadow-md shadow-emerald-900/30">
              <Tractor className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-lg tracking-tight text-white">Gestión Agrícola Pro</span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  v2.6
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">Control de Labores, Operarios y Fincas</p>
            </div>
          </div>

          {/* User profile & Actions */}
          <div className="flex items-center space-x-3">
            {/* Firebase Blaze Badge & Share Mobile URL for Workers (Admin only) */}
            {isAdmin && onOpenShareWorkers && (
              <button
                onClick={onOpenShareWorkers}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition-all shadow-xs cursor-pointer border border-amber-300"
                title="Ver y compartir enlace web para que los operarios metan los partes desde el móvil"
              >
                <Flame className="w-3.5 h-3.5 fill-current text-amber-950" />
                <span className="hidden sm:inline">Enlace Operarios</span>
                <span className="sm:hidden">Enlace</span>
              </button>
            )}

            <button
              onClick={() => isAdmin && onTabChange("seguridad")}
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-950/80 text-emerald-300 text-xs border border-emerald-500/50 hover:bg-emerald-900/80 transition-colors cursor-pointer"
              title="Google Firebase Firestore activado con plan Blaze: Multi-operario simultáneo en tiempo real."
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <Cloud className="h-3.5 w-3.5 text-emerald-400" />
              <span>Blaze Cloud Activo</span>
            </button>

            {/* Current user pill */}
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700">
              <div className="h-7 w-7 rounded-full bg-emerald-700 flex items-center justify-center font-bold text-xs text-emerald-100 uppercase">
                {currentUser.name.slice(0, 2)}
              </div>
              <div className="text-left">
                <p className="text-xs font-semibold leading-tight text-slate-200">{currentUser.name}</p>
                <p className="text-[10px] text-emerald-400 font-medium capitalize">
                  {currentUser.role === "admin" ? "Administrador General" : currentUser.role === "operario_maquinaria" ? "Operario de Maquinaria" : "Operario de Campo"}
                </p>
              </div>
            </div>

            <button
              onClick={onLogout}
              className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-colors"
              title="Cerrar sesión"
            >
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex space-x-1 overflow-x-auto py-2 border-t border-slate-800/80 scrollbar-none">
          {isAdmin ? (
            <>
              <button
                onClick={() => onTabChange("dashboard")}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "dashboard"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <LayoutDashboard className="h-4 w-4" />
                Panel de Control
              </button>

              <button
                onClick={() => onTabChange("supervision")}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "supervision"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <ClipboardList className="h-4 w-4" />
                Partes de Trabajo
              </button>

              <button
                onClick={() => onTabChange("fichajes-admin")}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "fichajes-admin"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Clock className="h-4 w-4 text-emerald-400" />
                Control de Fichajes
              </button>

              <button
                onClick={() => onTabChange("nuevo-parte")}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "nuevo-parte"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <PlusCircle className="h-4 w-4 text-emerald-400" />
                Nuevo Parte (Móvil)
              </button>

              <button
                onClick={() => onTabChange("correcciones")}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "correcciones"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                Correcciones
              </button>

              <button
                onClick={() => onTabChange("usuarios")}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "usuarios"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Users className="h-4 w-4" />
                Operarios y Accesos
              </button>

              <button
                onClick={() => onTabChange("catalogos")}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "catalogos"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Database className="h-4 w-4" />
                Altas y Catálogos (Excel)
              </button>

              <button
                onClick={() => onTabChange("informes")}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "informes"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <FileText className="h-4 w-4" />
                Informes y Envío Email
              </button>

              <button
                onClick={() => onTabChange("seguridad")}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "seguridad"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                Seguridad y Backups
              </button>

              <button
                onClick={() => onTabChange("auditoria")}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "auditoria"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                Auditoría
              </button>

            </>
          ) : (
            // Worker tabs
            <>
              <button
                onClick={() => onTabChange("operario-inicio")}
                className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold whitespace-nowrap transition-colors ${
                  currentTab === "operario-inicio"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Home className="h-4 w-4" />
                Inicio
              </button>

              <button
                onClick={() => onTabChange("fichaje")}
                className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold whitespace-nowrap transition-colors ${
                  currentTab === "fichaje"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Clock className="h-4 w-4 text-emerald-300" />
                Fichar
              </button>

              <button
                onClick={() => onTabChange("nuevo-parte")}
                className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-semibold whitespace-nowrap transition-colors ${
                  currentTab === "nuevo-parte"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <PlusCircle className="h-4 w-4 text-emerald-300" />
                Parte de Trabajo
              </button>

              <button
                onClick={() => onTabChange("mis-partes")}
                className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "mis-partes"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <ClipboardList className="h-4 w-4" />
                Mis Partes
              </button>

              <button
                onClick={() => onTabChange("correcciones")}
                className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "correcciones"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                Correcciones
              </button>


              <button
                onClick={() => onTabChange("mi-rendimiento")}
                className={`flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium whitespace-nowrap transition-colors ${
                  currentTab === "mi-rendimiento"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Clock className="h-4 w-4" />
                Mi Resumen
              </button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
};
