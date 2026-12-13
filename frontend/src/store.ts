import { create } from "zustand";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth } from "./lib/firebase";

// Editing is gated by Firebase Auth. The real check happens in the Realtime
// Database rules (database.rules.json), which only accept writes from the
// owner's uid. VITE_ADMIN_UID (a public, non-secret id) only decides whether
// the edit buttons are shown.
const ADMIN_UID = import.meta.env.VITE_ADMIN_UID as string | undefined;

interface AdminState {
  isAdmin: boolean;
  user: User | null;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
}

function isAdminUser(user: User | null): boolean {
  if (!user) return false;
  return !ADMIN_UID || user.uid === ADMIN_UID;
}

export const useAdmin = create<AdminState>(() => ({
  isAdmin: false,
  user: null,
  signIn: async () => {
    await signInWithPopup(auth, new GoogleAuthProvider());
  },
  logout: async () => {
    await signOut(auth);
  },
}));

onAuthStateChanged(auth, (user) => {
  useAdmin.setState({ user, isAdmin: isAdminUser(user) });
});

// Lets code outside the map (the Jev input bar) ask it to open the branch a
// node was added to and pan to the new node.
interface RevealState {
  request: { nodeId: number; parentId: number } | null;
  reveal: (nodeId: number, parentId: number) => void;
  clear: () => void;
}

export const useNodeReveal = create<RevealState>((set) => ({
  request: null,
  reveal: (nodeId, parentId) => set({ request: { nodeId, parentId } }),
  clear: () => set({ request: null }),
}));

// TypeSafe API key for Jev. Kept in this device's localStorage only so it
// never ends up in the public bundle.
const JEV_KEY_STORAGE = "mindmap.jev.apiKey";

function readJevKey(): string {
  try {
    return localStorage.getItem(JEV_KEY_STORAGE) ?? "";
  } catch {
    return "";
  }
}

interface JevKeyState {
  apiKey: string;
  setApiKey: (key: string) => void;
}

export const useJevKey = create<JevKeyState>((set) => ({
  apiKey: readJevKey(),
  setApiKey: (apiKey) => {
    try {
      if (apiKey) localStorage.setItem(JEV_KEY_STORAGE, apiKey);
      else localStorage.removeItem(JEV_KEY_STORAGE);
    } catch {
      // Storage blocked: keep the key for this session only.
    }
    set({ apiKey });
  },
}));
