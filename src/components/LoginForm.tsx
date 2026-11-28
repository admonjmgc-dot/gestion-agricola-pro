import React, { useState } from "react";
import { 
  Tractor, 
  Lock, 
  User as UserIcon, 
  Eye, 
  EyeOff, 
  ShieldCheck, 
  AlertCircle,
  LogIn,
  Cloud,
  ChevronDown,
  ChevronUp
} from "lucide-react";
import type { User } from "../types";
import { loginWithGoogleFirebase } from "../lib/firebase";
import { verifyPassword, stripSensitiveUserFields } from "../lib/passwordUtils";
import bgOlivar from "../assets/images/olivar_tractor_fondo_1789711541958.jpg";

interface LoginFormProps {
  onLoginSuccess: (user: User, token: string) => void;
  users?: User[];
}

export const LoginForm: React.FC<LoginFormProps> = ({ onLoginSuccess, users = [] }) => {
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState<boolean>(false);

  // Optional: Auto-populate username if present in URL (?user= or ?operario=), but ALWAYS require password
  React.useEffect(() => {
    try {
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const opParam = params.get("operario") || params.get("user") || params.get("usuario");
        if (opParam) {
          const lower = opParam.toLowerCase().trim();
          const matched = (users || []).find(u => 
            (u.username && u.username.toLowerCase() === lower) ||
            (u.dni && u.dni.toLowerCase() === lower) ||
            (u.name && u.name.toLowerCase().includes(lower)) ||
            u.id === opParam
          );
          if (matched && matched.active) {
            setUsername(matched.username);
          } else {
            setUsername(opParam);
          }
        }
      }
    } catch (e) {}
  }, [users]);

  // Standard username & password login verified against live Firestore users (NO wildcards)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const cleanUser = username.trim();
    const rawPass = password;
    const cleanPass = rawPass.trim();

    if (!cleanUser || !cleanPass) {
      setError("Por favor, introduzca su usuario y contraseña asignadas.");
      return;
    }

    setError(null);
    setLoading(true);

    try {
      // El servidor comprueba usuario y contraseña y devuelve una sesión firmada. El navegador no decide nada.
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: cleanUser, password: rawPass })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Usuario o contraseña incorrectos. Verifique sus datos de acceso.");
        return;
      }
      onLoginSuccess(stripSensitiveUserFields(data.user) as User, data.token);
    } catch (err: any) {
      setError(err.message || "Error al verificar las credenciales. Compruebe su conexión.");
    } finally {
      setLoading(false);
    }
  };

  // Google Login specifically for the Administrator (verified against Firestore)
  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);

    try {
      const result = await loginWithGoogleFirebase();
      const idToken = await result.user.getIdToken();
      // El servidor verifica la firma del token de Google; no se fía de un correo escrito por el navegador
      const res = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken, name: result.user.displayName || "" })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "No se pudo iniciar sesión con Google.");
      onLoginSuccess(stripSensitiveUserFields(data.user) as User, data.token);
    } catch (err: any) {
      console.warn("[Google Auth] Error:", err);
      if (err?.code === "auth/popup-blocked" || err?.message?.includes("popup")) {
        setError("El navegador ha bloqueado la ventana emergente. Puede iniciar sesión con usuario y contraseña a continuación.");
      } else {
        setError(err.message || "Error al conectar con Google.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen relative flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8 overflow-hidden">
      {/* Scenic Background Image of Olive Grove with Tractor */}
      <img
        src={bgOlivar}
        alt="Olivar con tractor al atardecer"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center"
      />
      {/* Dark tint overlay for high contrast and readability */}
      <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-[1px]" />

      <div className="sm:mx-auto sm:w-full sm:max-w-md relative z-10">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex h-16 w-16 rounded-2xl bg-gradient-to-tr from-emerald-600 to-emerald-400 items-center justify-center text-white shadow-2xl shadow-emerald-950/70 mb-3 ring-4 ring-emerald-500/30">
            <Tractor className="h-9 w-9" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight drop-shadow-md">
            Gestión Agrícola Pro
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-emerald-200/90 font-medium">
            Acceso al Sistema de Partes y Labores de Campo
          </p>
        </div>

        {/* Credentials Card */}
        <div className="bg-white/95 backdrop-blur-md py-6 px-6 sm:px-8 shadow-2xl rounded-3xl border border-slate-200/90 space-y-4">
          <div className="border-b border-slate-100 pb-3 text-center">
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Iniciar Sesión
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Introduzca su usuario y contraseña asignados para acceder a sus funciones
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs font-semibold text-red-800 leading-snug">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Direct credentials access required for all staff and managers */}

          {/* Unified Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Usuario, DNI o Correo
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <UserIcon className="h-4 w-4" />
                </div>
                <input
                  type="text"
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej. 12345678A, usuario o admin"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition-all placeholder:text-slate-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Introduce tu contraseña"
                  className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium text-xs sm:text-sm focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 transition-all placeholder:text-slate-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                  title={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-md shadow-emerald-700/20 flex items-center justify-center gap-2 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer pt-0.5"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>Entrar al Sistema</span>
                </>
              )}
            </button>
          </form>

          {/* Separator for Google Admin option */}
          <div className="pt-2">
            <div className="relative flex py-2 items-center">
              <div className="flex-grow border-t border-slate-200"></div>
              <span className="flex-shrink mx-3 text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                O como administrador
              </span>
              <div className="flex-grow border-t border-slate-200"></div>
            </div>

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full h-10 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold text-xs border border-slate-300 flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
              </svg>
              <span>Acceder con Cuenta de Google</span>
            </button>
          </div>

          {/* User helper for remembering credentials */}
          <div className="pt-2 border-t border-slate-100 text-center">
            <button
              type="button"
              onClick={() => setShowHelp(!showHelp)}
              className="text-[11px] text-slate-500 hover:text-emerald-700 inline-flex items-center gap-1 font-medium cursor-pointer"
            >
              <span>Ayuda con usuarios y permisos</span>
              {showHelp ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>

            {showHelp && (
              <div className="mt-2 p-3 bg-slate-50 rounded-xl border border-slate-200 text-left text-[11px] text-slate-600 space-y-2 animate-fade-in">
                <div className="p-2 bg-white rounded-lg border border-slate-200">
                  <span className="font-bold text-slate-800 block text-xs">Operarios de Campo:</span>
                  <span className="text-slate-600">
                    Solo tienen acceso a registrar partes de labor y consultar su historial. Inician sesión con el usuario y la contraseña personal asignada por el administrador.
                  </span>
                </div>

                <div className="p-2 bg-white rounded-lg border border-slate-200">
                  <span className="font-bold text-slate-800 block text-xs">Administradores:</span>
                  <span className="text-slate-600">
                    Acceso total a supervisión, catálogos, fincas, clientes y usuarios mediante sus credenciales personales o cuenta de Google autorizada.
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Security & Cloud Multi-device status */}
        <div className="mt-4 text-center">
          <p className="text-xs text-emerald-200/90 flex items-center justify-center gap-1.5 font-medium drop-shadow-sm">
            <Cloud className="w-4 h-4 text-emerald-400" />
            Google Firebase Cloud • Plan Blaze Activo y Sincronizado
          </p>
        </div>
      </div>
    </div>
  );
};
