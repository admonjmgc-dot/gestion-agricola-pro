import React, { useState } from "react";
import { 
  Users, 
  UserPlus, 
  Key, 
  Shield, 
  CheckCircle2, 
  XCircle, 
  Trash2, 
  Clock, 
  Tractor, 
  Eye, 
  EyeOff,
  AlertCircle,
  X,
  Award
} from "lucide-react";
import type { User, ParteTrabajo } from "../types";
import { BulkUsersImport } from "./BulkUsersImport";

interface UsersManagementProps {
  users: User[];
  partes: ParteTrabajo[];
  onRefreshUsers: () => void;
  onDirectUpdate?: (catalogKey: string, item: any) => void;
  onDirectDelete?: (catalogKey: string, ids: string[]) => void;
}

export const UsersManagement: React.FC<UsersManagementProps> = ({
  users,
  partes,
  onRefreshUsers,
  onDirectUpdate,
  onDirectDelete
}) => {
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [showPassword, setShowPassword] = useState<boolean>(true);

  // Form State
  const [name, setName] = useState<string>("");
  const [username, setUsername] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [role, setRole] = useState<"operario" | "operario_maquinaria" | "admin">("operario");
  const [bulkOpen, setBulkOpen] = useState<boolean>(false);
  const [specialty, setSpecialty] = useState<string>("Tractorista y Maquinaria");
  const [licenseFito, setLicenseFito] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Deletion modal state without window.confirm/window.alert
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [deleteLoading, setDeleteLoading] = useState<boolean>(false);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const handleOpenNew = () => {
    setEditingUser(null);
    setName("");
    setUsername("");
    setPassword("");
    setEmail("");
    setPhone("");
    setRole("operario");
    setSpecialty("Tractorista y Maquinaria");
    setLicenseFito(false);
    setError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (user: User) => {
    setEditingUser(user);
    setName(user.name);
    setUsername(user.username);
    setPassword("");
    setEmail(user.email || "");
    setPhone(user.phone || "");
    setRole(user.role);
    setSpecialty(user.specialty || "");
    setLicenseFito(!!user.licenseFito);
    setError(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = name.trim();
    const cleanUsername = username.trim();
    const cleanPass = password.trim();

    if (!cleanName || !cleanUsername) {
      setError("El nombre y el usuario de acceso son obligatorios.");
      return;
    }

    if (!editingUser && !cleanPass) {
      setError("Debe asignar una contraseña inicial para el nuevo usuario.");
      return;
    }

    const duplicate = users.find(
      (u) => u.id !== editingUser?.id && u.username.toLowerCase() === cleanUsername.toLowerCase()
    );
    if (duplicate) {
      setError("Ese nombre de usuario ya está en uso. Elija otro.");
      return;
    }

    setSubmitting(true);

    try {
      const now = new Date().toISOString();
      const userId = editingUser ? editingUser.id : `usr-${Date.now()}`;

      // Strict whitelisted user fields matching firestore.rules
      const userDoc: Record<string, any> = {
        id: userId,
        name: cleanName,
        nombre: cleanName,
        username: cleanUsername,
        email: email.trim() || `${cleanUsername}@agrogestion.es`,
        phone: phone.trim(),
        role,
        specialty: specialty.trim() || "Operario de campo",
        licenseFito,
        active: editingUser ? editingUser.active : true,
        createdAt: editingUser?.createdAt || now,
        updatedAt: now
      };
      if (editingUser?.lastLogin) {
        userDoc.lastLogin = editingUser.lastLogin;
      }

      const url = editingUser ? `/api/users/${editingUser.id}` : "/api/users";
      const res = await fetch(url, {
        method: editingUser ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          username: cleanUsername,
          ...(cleanPass ? { password: cleanPass } : {}),
          email: userDoc.email,
          phone: userDoc.phone,
          role,
          specialty: userDoc.specialty,
          licenseFito
        })
      });
      const saved = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(saved.error || "El servidor no pudo guardar el usuario.");
      if (onDirectUpdate) onDirectUpdate("users", { ...userDoc, ...saved });

      setIsModalOpen(false);
      setFeedbackBanner({
        type: "success",
        message: editingUser
          ? `Usuario "${cleanName}" actualizado y guardado en la nube.`
          : `Usuario "${cleanName}" creado y guardado en la nube.`
      });
      setTimeout(() => setFeedbackBanner(null), 3500);
      onRefreshUsers();
    } catch (err: any) {
      setError(err.message || "Error al guardar el usuario en la nube. Compruebe su conexión.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (user: User) => {
    if (user.id === "usr-admin") {
      setFeedbackBanner({ type: "error", message: "El administrador principal no puede ser desactivado." });
      setTimeout(() => setFeedbackBanner(null), 3500);
      return;
    }

    try {
      const nextActive = !user.active;
      const now = new Date().toISOString();
      const res = await fetch(`/api/users/${user.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: nextActive })
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "No se pudo cambiar el estado.");
      if (onDirectUpdate) onDirectUpdate("users", { ...user, active: nextActive, updatedAt: now });

      setFeedbackBanner({
        type: "success",
        message: user.active ? `Usuario "${user.name}" desactivado.` : `Usuario "${user.name}" activado correctamente.`
      });
      setTimeout(() => setFeedbackBanner(null), 3000);
      onRefreshUsers();
    } catch (e: any) {
      console.error(e);
      setFeedbackBanner({ type: "error", message: e?.message || "Error al actualizar estado del usuario." });
      setTimeout(() => setFeedbackBanner(null), 3500);
    }
  };

  const handleRequestDelete = (user: User) => {
    if (user.id === "usr-admin") {
      setFeedbackBanner({ type: "error", message: "No se puede eliminar al administrador principal del sistema." });
      setTimeout(() => setFeedbackBanner(null), 3500);
      return;
    }
    setDeleteErrorMessage(null);
    setUserToDelete(user);
  };

  const handleConfirmDelete = async () => {
    if (!userToDelete) return;
    setDeleteLoading(true);
    setDeleteErrorMessage(null);
    const deletedId = userToDelete.id;
    const deletedName = userToDelete.name;

    try {
      const res = await fetch(`/api/users/${deletedId}?force=true`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "El servidor no pudo eliminar el usuario.");
      if (onDirectDelete) onDirectDelete("users", [deletedId]);

      setUserToDelete(null);
      setFeedbackBanner({ type: "success", message: `Usuario "${deletedName}" eliminado correctamente de la nube.` });
      setTimeout(() => setFeedbackBanner(null), 3500);
      onRefreshUsers();
    } catch (err: any) {
      setDeleteErrorMessage(err.message || "Error al eliminar el usuario en la nube.");
    } finally {
      setDeleteLoading(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold transition-all ${
            feedbackBanner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackBanner.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
            )}
            <span>{feedbackBanner.message}</span>
          </div>
          <button
            onClick={() => setFeedbackBanner(null)}
            className="p-1 rounded text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Gestión de Operarios, Usuarios y Accesos
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Control de contraseñas asignadas, permisos y seguimiento de actividad en campo
          </p>
        </div>

        <div className="flex flex-wrap gap-2 self-start sm:self-auto">
        <button
          onClick={() => setBulkOpen(true)}
          className="px-4 py-2.5 bg-white border border-emerald-600 text-emerald-700 hover:bg-emerald-50 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 cursor-pointer transition-colors"
        >
          Alta masiva (Excel)
        </button>
        <button
          onClick={handleOpenNew}
          className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs sm:text-sm font-semibold shadow-xs flex items-center gap-2 cursor-pointer transition-colors self-start sm:self-auto"
        >
          <UserPlus className="w-4 h-4" />
          Dar de Alta Usuario y Contraseña
        </button>
        </div>
      </div>
      {bulkOpen && <BulkUsersImport onClose={() => setBulkOpen(false)} onDone={onRefreshUsers} />}

      {/* Users Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {users.map((u) => {
          const userPartes = partes.filter((p) => p.operarioId === u.id);
          const totalHoras = userPartes.reduce((acc, p) => acc + (p.horasTrabajadas || 0), 0);
          const totalHa = userPartes.reduce((acc, p) => acc + (p.hectareasTrabajadas || 0), 0);
          const lastParte = userPartes[0];

          return (
            <div
              key={u.id}
              className={`bg-white rounded-2xl border transition-all p-5 flex flex-col justify-between shadow-xs ${
                u.active ? "border-slate-200 hover:border-emerald-500" : "border-red-200 bg-slate-50/70 opacity-75"
              }`}
            >
              <div>
                {/* Header card */}
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`h-11 w-11 rounded-xl flex items-center justify-center font-bold text-sm ${
                        u.role === "admin"
                          ? "bg-slate-900 text-white shadow-sm"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {u.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 leading-snug">{u.name}</h3>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.2 rounded-full ${
                            u.role === "admin"
                              ? "bg-purple-100 text-purple-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {u.role === "admin" ? "Administrador" : "Operario de Campo"}
                        </span>
                        {!u.active && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded-full bg-red-100 text-red-800">
                            Inactivo
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Credentials & Contact info */}
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-1.5 text-xs mb-3">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Usuario de acceso:</span>
                    <span className="font-mono font-bold text-slate-800">{u.username}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Contraseña:</span>
                    <span className="font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 font-semibold text-[11px]">
                      {u.passwordHash || u.password ? "Configurada (oculta)" : "Sin asignar"}
                    </span>
                  </div>
                  {u.specialty && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Especialidad:</span>
                      <span className="text-slate-700 truncate max-w-[170px]">{u.specialty}</span>
                    </div>
                  )}
                  {u.licenseFito && (
                    <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-medium pt-1">
                      <Award className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>Carnet Fitosanitario Habilitado</span>
                    </div>
                  )}
                </div>

                {/* Worker Activity Stats */}
                <div className="grid grid-cols-3 gap-2 py-2 border-y border-slate-100 text-center mb-3">
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 font-semibold block">Partes</span>
                    <span className="text-sm font-bold text-slate-900">{userPartes.length}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 font-semibold block">Horas</span>
                    <span className="text-sm font-bold text-emerald-700">{totalHoras.toFixed(1)}h</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 font-semibold block">Hectáreas</span>
                    <span className="text-sm font-bold text-sky-700">{totalHa.toFixed(1)} Ha</span>
                  </div>
                </div>

                {lastParte ? (
                  <p className="text-[11px] text-slate-500 mb-3 truncate">
                    Último trabajo: <b>{lastParte.fecha}</b> ({lastParte.laborNombre || "Labor sin especificar"})
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-400 mb-3 italic">
                    Sin partes de trabajo registrados aún.
                  </p>
                )}
              </div>

              {/* Actions Footer */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => handleToggleActive(u)}
                  className={`text-xs font-semibold px-2 py-1 rounded-md transition-colors cursor-pointer ${
                    u.active
                      ? "text-slate-600 hover:text-amber-700 hover:bg-amber-50"
                      : "text-emerald-700 hover:bg-emerald-50"
                  }`}
                >
                  {u.active ? "Desactivar" : "Activar Acceso"}
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(u)}
                    className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                    title="Editar datos y contraseña"
                  >
                    <Key className="w-4 h-4" />
                  </button>
                  {u.id !== "usr-admin" && (
                    <button
                      type="button"
                      onClick={() => handleRequestDelete(u)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      title="Eliminar usuario"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal: Create or Edit User */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-bold text-slate-900">
                  {editingUser ? "Modificar Usuario y Contraseña" : "Alta de Nuevo Trabajador"}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-xl flex items-center gap-2 text-xs text-red-800 font-semibold">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="py-4 space-y-3.5 text-xs sm:text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre y Apellidos *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!editingUser) {
                      setUsername(e.target.value.toLowerCase().trim().replace(/\s+/g, "."));
                    }
                  }}
                  placeholder="Ej: Miguel Hernández Torres"
                  className="w-full h-10 px-3 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Usuario de Acceso *</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="miguel.hernandez"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 font-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {editingUser ? "Nueva Contraseña (opcional)" : "Contraseña Asignada *"}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      required={!editingUser}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={editingUser ? "Dejar en blanco para mantener" : "Contraseña"}
                      className="w-full h-10 px-3 pr-8 rounded-xl border border-slate-300 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Teléfono</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="600 000 000"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Rol en Sistema</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as any)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 font-medium"
                  >
                    <option value="operario">Operario (fichaje y parte sencillo)</option>
                    <option value="operario_maquinaria">Operario de maquinaria (parte completo)</option>
                    {(editingUser?.role === "admin") && <option value="admin">Administrador (Control total)</option>}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Especialidad / Puesto</label>
                <input
                  type="text"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="Ej: Tractorista, Tratamientos, Poda..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-300"
                />
              </div>

              <div className="pt-1">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={licenseFito}
                    onChange={(e) => setLicenseFito(e.target.checked)}
                    className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                  />
                  <span>Dispone de Carnet de Aplicador Fitosanitario (Cualificado / Básico)</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {submitting ? "Guardando..." : "Guardar Usuario y Contraseña"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Delete User */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="p-3 bg-red-100 text-red-700 rounded-2xl shrink-0">
                <Trash2 className="w-6 h-6 text-red-600" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  ¿Eliminar a {userToDelete.name}?
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Usuario: <span className="font-mono font-bold text-slate-700">{userToDelete.username}</span> ({userToDelete.role === "admin" ? "Administrador" : "Operario"})
                </p>
              </div>
            </div>

            {(() => {
              const countPartes = partes.filter(p => p.operarioId === userToDelete.id).length;
              return countPartes > 0 ? (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-1">
                  <p className="font-bold flex items-center gap-1.5 text-amber-800">
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                    Este trabajador tiene {countPartes} partes de trabajo registrados
                  </p>
                  <p className="text-[11px] text-amber-700 leading-relaxed">
                    Si lo elimina, sus partes de labor se conservarán intactos en el historial de partes con su nombre, pero este operario ya no podrá acceder a la aplicación.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200">
                  Esta acción eliminará de forma definitiva el acceso y la contraseña de este usuario tanto en la base de datos local como en Firebase Cloud.
                </p>
              );
            })()}

            {deleteErrorMessage && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
                {deleteErrorMessage}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={deleteLoading}
                onClick={() => {
                  setUserToDelete(null);
                  setDeleteErrorMessage(null);
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleteLoading}
                onClick={handleConfirmDelete}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer flex items-center gap-2 disabled:opacity-50"
              >
                {deleteLoading ? (
                  <>
                    <span className="animate-spin w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full" />
                    <span>Eliminando...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Sí, Eliminar Usuario</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
