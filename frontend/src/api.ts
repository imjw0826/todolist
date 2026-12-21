import { onValue, push, ref, remove, serverTimestamp, update } from "firebase/database";
import { db } from "./lib/firebase";
import type { RunnerInfo, Task, TaskStatus } from "./types";

function normalize(id: string, raw: any): Task {
  return {
    id,
    text: raw.text ?? "",
    project: raw.project ?? "",
    status: raw.status ?? "idea",
    plan: raw.plan,
    feedback: raw.feedback,
    branch: raw.branch,
    summary: raw.summary,
    diffStat: raw.diffStat,
    diff: raw.diff,
    error: raw.error,
    retryStatus: raw.retryStatus,
    createdAt: raw.createdAt ?? 0,
    updatedAt: raw.updatedAt ?? 0,
  };
}

/** Live list of tasks, newest first. Returns the unsubscribe function. */
export function subscribeTasks(
  onData: (tasks: Task[]) => void,
  onError: (err: Error) => void
): () => void {
  return onValue(
    ref(db, "tasks"),
    (snap) => {
      const raw = (snap.val() ?? {}) as Record<string, any>;
      const tasks = Object.entries(raw).map(([id, t]) => normalize(id, t));
      tasks.sort((a, b) => b.createdAt - a.createdAt);
      onData(tasks);
    },
    onError
  );
}

export function subscribeRunner(onData: (info: RunnerInfo | null) => void): () => void {
  return onValue(
    ref(db, "runner"),
    (snap) => {
      const raw = snap.val();
      onData(
        raw
          ? {
              lastSeen: raw.lastSeen ?? 0,
              projects: Array.isArray(raw.projects) ? raw.projects : [],
              current: raw.current ?? undefined,
            }
          : null
      );
    },
    () => onData(null)
  );
}

export async function createTask(text: string): Promise<string> {
  const node = push(ref(db, "tasks"));
  await update(node, {
    text: text.trim(),
    project: "",
    status: "idea",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return node.key!;
}

/**
 * Move a task to a new status, optionally changing other fields. Passing
 * `null` for a field deletes it.
 */
export async function setTask(
  id: string,
  status: TaskStatus,
  fields: Partial<Record<keyof Task, string | null>> = {}
): Promise<void> {
  await update(ref(db, `tasks/${id}`), {
    ...fields,
    status,
    updatedAt: serverTimestamp(),
  });
}

export async function setProject(id: string, project: string): Promise<void> {
  await update(ref(db, `tasks/${id}`), { project, updatedAt: serverTimestamp() });
}

export async function deleteTask(id: string): Promise<void> {
  await remove(ref(db, `tasks/${id}`));
}
