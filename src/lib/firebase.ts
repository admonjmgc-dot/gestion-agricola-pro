import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup } from "firebase/auth";

// El navegador YA NO lee ni escribe en Firestore. Todos los datos pasan por el servidor (con sesión y permisos
// por rol), que es el único que guarda en la nube. Aquí solo queda lo necesario para "Entrar con Google"
// (el administrador): el servidor comprueba el token de Google antes de dar acceso.
export const firebaseConfig = {
  projectId: "regal-gateway-bggh3",
  appId: "1:551270705302:web:d3905c00d269b9b3b93ab7",
  apiKey: "AIzaSyAKkdzivJSznPJ1G4Ee_sn-ByyVLCbGxGY",
  authDomain: "regal-gateway-bggh3.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-gestinagrcolapro-a715ff2d-aafe-4f46-84f0-39861413b156",
  storageBucket: "regal-gateway-bggh3.firebasestorage.app",
  messagingSenderId: "551270705302"
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);

export async function loginWithGoogleFirebase() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return await signInWithPopup(auth, provider);
}

// ---------------------------------------------------------------------------
// Funciones antiguas que escribían/leían Firestore desde el navegador: ahora no hacen nada.
// (Se dejan para no romper pantallas antiguas; el guardado real lo hace el servidor.)
// ---------------------------------------------------------------------------
export function initFirebaseAuth(_onAuth?: unknown) { return () => {}; }
export async function testFirestoreConnection(): Promise<boolean> { return true; }
export function subscribeToCollection<T>(_name: string, _cb: (items: T[]) => void) { return () => {}; }
export async function saveDocumentToFirestore(..._args: any[]): Promise<void> {}
export async function batchSaveDocumentsToFirestore(..._args: any[]): Promise<void> {}
export async function deleteDocumentFromFirestore(..._args: any[]): Promise<void> {}
export async function getCollectionFromFirestore<T>(_name: string): Promise<T[]> { return []; }
export async function isFirestoreSeeded(): Promise<boolean> { return true; }
export async function syncInitialDataToFirestore(_dataset?: unknown): Promise<void> {}
export async function purgeDemoDataFromFirestore(): Promise<void> {}
export async function batchSaveToFirestore(..._args: any[]): Promise<void> {}
export async function batchDeleteFromFirestore(..._args: any[]): Promise<void> {}
