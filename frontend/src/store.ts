import { create } from "zustand";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import { auth } from "./lib/firebase";
import { subscribeRunner, subscribeTasks } from "./api";
import type { RunnerInfo, Task } from "./types";

// Reading and writing are gated by Firebase Auth. The real check happens in
// the Realtime Database rules (database.rules.json), which only accept the
// owner's uid. VITE_ADMIN_UID (a public, non-secret id) only decides what the
// page shows.
const ADMIN_UID = import.meta.env.VITE_ADMIN_UID as string | undefined;

interface AdminState {
  ready: boolean;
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
  ready: false,
  isAdmin: false,
  user: null,
  signIn: async () => {
    await signInWithPopup(auth, new GoogleAuthProvider());
  },
  logout: async () => {
    await signOut(auth);
  },
}));

// ---------- Live data, subscribed while the owner is signed in ----------

interface DataState {
  tasks: Task[];
  loaded: boolean;
  error: string | null;
  runner: RunnerInfo | null;
}

export const useData = create<DataState>(() => ({
  tasks: [],
  loaded: false,
  error: null,
  runner: null,
}));

let unsubscribe: (() => void) | null = null;

onAuthStateChanged(auth, (user) => {
  const isAdmin = isAdminUser(user);
  useAdmin.setState({ ready: true, user, isAdmin });

  unsubscribe?.();
  unsubscribe = null;
  useData.setState({ tasks: [], loaded: false, error: null, runner: null });
  if (!isAdmin) return;

  const offTasks = subscribeTasks(
    (tasks) => useData.setState({ tasks, loaded: true, error: null }),
    (err) => useData.setState({ loaded: true, error: err.message })
  );
  const offRunner = subscribeRunner((runner) => useData.setState({ runner }));
  unsubscribe = () => {
    offTasks();
    offRunner();
  };
});

// ---------- UI state ----------

export type Filter = "all" | "waiting" | "active" | "review" | "done" | "closed";

interface UiState {
  query: string;
  filter: Filter;
  openId: string | null;
  setQuery: (q: string) => void;
  setFilter: (f: Filter) => void;
  toggle: (id: string) => void;
  open: (id: string) => void;
  close: () => void;
}

export const useUi = create<UiState>((set) => ({
  query: "",
  filter: "all",
  openId: null,
  setQuery: (query) => set({ query }),
  setFilter: (filter) => set({ filter }),
  toggle: (id) => set((s) => ({ openId: s.openId === id ? null : id })),
  open: (id) => set({ openId: id }),
  close: () => set({ openId: null }),
}));
