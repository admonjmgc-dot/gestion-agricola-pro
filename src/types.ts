export type UserRole = 'admin' | 'operario' | 'operario_maquinaria';

export interface User {
  id: string;
  username: string;
  dni?: string;
  password?: string;
  passwordHash?: string;
  name: string;
  nombre?: string;
  email: string;
  role: UserRole;
  phone?: string;
  active: boolean;
  specialty?: string;
  licenseFito?: boolean;
  createdAt: string;
  updatedAt?: string;
  lastLogin?: string;
}

export interface ProcedenciaCliente {
  id: string;
  nombre: string;
  descripcion?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Cliente {
  id: string;
  nombre: string;
  nif: string;
  cif?: string;
  domicilio: string;
  direccion?: string;
  codigoPostal: string;
  localidad: string;
  provincia: string;
  telefono?: string;
  email?: string;
  contacto?: string;
  procedencia?: string; // Nombre o ID de la procedencia
  fincasIds?: string[]; // IDs de fincas propiedad de este cliente
  notas?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Finca {
  id: string;
  nombre: string;
  clienteId: string;
  clienteNombre?: string;
  clientesIds?: string[];
  clientesNombres?: string[];
  poligono: string;
  parcela: string;
  superficieHa: number;
  localidad: string;
  cultivoPrincipalId?: string;
  cultivoPrincipalNombre?: string;
  notas?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Maquinaria {
  id: string;
  nombre: string;
  tipo: 'tractor' | 'cosechadora' | 'vehiculo' | 'telescopica' | 'otro';
  matricula: string;
  marcaModelo: string;
  estado: 'operativo' | 'mantenimiento' | 'baja';
  horasUso?: number;
  createdAt: string;
}

export interface Apero {
  id: string;
  nombre: string;
  tipo: 'grada' | 'arado' | 'atomizador' | 'sembradora' | 'trituradora' | 'subsolador' | 'remolque' | 'cultivador' | 'otro';
  marcaModelo?: string;
  matricula?: string;
  numeroSerie?: string;
  estado: 'operativo' | 'mantenimiento' | 'baja';
  horasUso?: number;
  notas?: string;
  createdAt: string;
}

export interface Cultivo {
  id: string;
  nombre: string;
  variedad?: string;
  ciclo: 'anual' | 'permanente';
  notas?: string;
}

export interface TrabajoAgricola {
  id: string;
  nombre: string;
  categoria: 'preparacion' | 'siembra' | 'tratamiento' | 'poda' | 'riego' | 'cosecha' | 'otro';
  unidadHabitual: 'hectareas' | 'horas' | 'ambas';
  descripcion?: string;
  activo?: boolean; // false = desactivada: no se ofrece a los operarios, pero se conserva en el historial
}

export interface ParteTrabajo {
  id: string;
  numeroParte: string;
  fecha: string; // YYYY-MM-DD
  operarioId: string;
  operarioNombre: string;
  clienteId: string;
  clienteNombre: string;
  fincaId: string;
  fincaNombre: string;
  cultivoId?: string;
  cultivoNombre?: string;
  laborId?: string;
  laborNombre: string; // predictive / custom
  horasTrabajadas: number;
  hectareasTrabajadas: number;
  jornadasPersonal?: number | null; // Jornadas de personal asignadas o consumidas
  litrosGasoil?: number | null; // Litros de gasoil consumidos (opcional según labor)
  maquinariaIds: string[];
  maquinariaNombres: string[];
  aperosIds?: string[];
  aperosNombres?: string[];
  descripcion: string;
  estado: 'completado' | 'en_progreso' | 'revisado';
  facturado?: boolean; // Indicador de si el parte ha sido facturado en programa externo
  fechaFacturacion?: string | null; // Fecha y hora en que se marcó como facturado
  createdAt: string;
  updatedAt: string;
}

export interface Fichaje {
  id: string;
  operarioId: string;
  operarioNombre: string;
  operarioDni?: string;
  fecha: string; // YYYY-MM-DD
  fechaSalida?: string | null; // YYYY-MM-DD
  horaEntrada?: string | null; // HH:mm
  entradaTimestamp?: string | null;
  entradaLat?: number | null;
  entradaLng?: number | null;
  entradaPrecisionM?: number | null;
  entradaGpsEstado?: string;
  horaSalida?: string | null; // HH:mm
  salidaTimestamp?: string | null;
  salidaLat?: number | null;
  salidaLng?: number | null;
  salidaPrecisionM?: number | null;
  salidaGpsEstado?: string;
  minutosTrabajados: number;
  horasCalculadas: number;
  estado: 'abierto' | 'cerrado' | 'corregido' | 'pendiente_revision';
  editadoPorAdmin?: boolean;
  observaciones?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BackupSnapshot {
  id: string;
  filename: string;
  timestamp: string;
  sizeKb: number;
  totalRecords: number;
  type: 'automatico' | 'manual';
}

export interface EmailDispatchLog {
  id: string;
  fecha: string;
  destinatario: string;
  clienteNombre: string;
  asunto: string;
  formato: 'PDF' | 'Excel' | 'Ambos';
  mensaje: string;
  estado: 'enviado' | 'pendiente';
}

export interface DashboardStats {
  totalHorasMes: number;
  totalHaMes: number;
  totalPartesMes: number;
  partesHoy: number;
  operariosActivos: number;
  clientesActivos: number;
  rendimientoPorOperario: {
    operarioId: string;
    nombre: string;
    totalHoras: number;
    totalHa: number;
    partesCount: number;
  }[];
  evolucionSemanal: {
    dia: string;
    fecha: string;
    horas: number;
    hectareas: number;
  }[];
  distribucionLabores: {
    name: string;
    value: number;
  }[];
}
