// A task moves through these states. The web app only flips the states that
// need a human (approve, merge, reject…); the runner on the Mac does the rest.
//
// idea → planning → planned ─approve→ approved → running → review ─merge→ merging → done
//                      │ replan → idea                        │ revise → approved
//                      └ cancel → cancelled                    └ reject → rejecting → cancelled
// any step can end in failed (retry puts it back where it failed).
export type TaskStatus =
  | "idea"
  | "planning"
  | "planned"
  | "approved"
  | "running"
  | "review"
  | "merging"
  | "done"
  | "rejecting"
  | "cancelled"
  | "failed";

export interface Task {
  id: string;
  text: string;
  /** Folder name under ~/dev. Empty until the runner (or the user) picks one. */
  project: string;
  status: TaskStatus;
  plan?: string;
  /** Extra instructions for the next replan or revision. */
  feedback?: string;
  branch?: string;
  summary?: string;
  diffStat?: string;
  diff?: string;
  error?: string;
  /** Status to go back to when a failed task is retried. */
  retryStatus?: TaskStatus;
  createdAt: number;
  updatedAt: number;
}

export interface RunnerInfo {
  lastSeen: number;
  projects: string[];
  /** Id of the task the runner is working on right now, if any. */
  current?: string;
}
