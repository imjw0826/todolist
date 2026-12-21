import type { Filter } from "../store";
import type { RunnerInfo, Task, TaskStatus } from "../types";

export const STATUS_LABEL: Record<TaskStatus, string> = {
  idea: "계획 대기",
  planning: "계획 중",
  planned: "승인 대기",
  approved: "작업 대기",
  running: "작업 중",
  review: "검토 대기",
  merging: "반영 중",
  done: "반영됨",
  rejecting: "정리 중",
  cancelled: "취소됨",
  failed: "실패",
};

/** Colour family for the status badge. */
export type Tone = "neutral" | "busy" | "attention" | "success" | "danger" | "muted";

export const STATUS_TONE: Record<TaskStatus, Tone> = {
  idea: "neutral",
  planning: "busy",
  planned: "attention",
  approved: "neutral",
  running: "busy",
  review: "attention",
  merging: "busy",
  done: "success",
  rejecting: "busy",
  cancelled: "muted",
  failed: "danger",
};

/** States the runner still has to pick up or is working through. */
export const RUNNER_STATES: TaskStatus[] = [
  "idea",
  "planning",
  "approved",
  "running",
  "merging",
  "rejecting",
];

const FILTER_STATES: Record<Exclude<Filter, "all">, TaskStatus[]> = {
  waiting: ["planned"],
  active: RUNNER_STATES,
  review: ["review"],
  done: ["done"],
  closed: ["failed", "cancelled"],
};

export const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "전체" },
  { key: "waiting", label: "승인 대기" },
  { key: "active", label: "진행 중" },
  { key: "review", label: "검토" },
  { key: "done", label: "완료" },
  { key: "closed", label: "실패·취소" },
];

export function matchesFilter(task: Task, filter: Filter): boolean {
  return filter === "all" || FILTER_STATES[filter].includes(task.status);
}

export function matchesQuery(task: Task, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    task.text.toLowerCase().includes(q) ||
    task.project.toLowerCase().includes(q) ||
    (task.plan ?? "").toLowerCase().includes(q)
  );
}

const OFFLINE_AFTER_MS = 2 * 60 * 1000;

export function runnerOnline(runner: RunnerInfo | null, now = Date.now()): boolean {
  return !!runner && now - runner.lastSeen < OFFLINE_AFTER_MS;
}

export function relativeTime(ts: number, now = Date.now()): string {
  if (!ts) return "";
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return "방금";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}일 전`;
  return new Date(ts).toLocaleDateString("ko-KR");
}

// ---------- Board (large screens): one column per stage ----------

export type Column = "idea" | "planned" | "work" | "review" | "done";

export const COLUMNS: { key: Column; label: string; hint: string }[] = [
  { key: "idea", label: "아이디어", hint: "AI가 계획을 세워요" },
  { key: "planned", label: "승인 대기", hint: "계획을 읽고 승인해요" },
  { key: "work", label: "작업 중", hint: "AI가 브랜치에서 작업해요" },
  { key: "review", label: "검토", hint: "결과를 보고 반영해요" },
  { key: "done", label: "완료", hint: "반영됐거나 취소됐어요" },
];

const COLUMN_OF: Record<TaskStatus, Column> = {
  idea: "idea",
  planning: "idea",
  planned: "planned",
  approved: "work",
  running: "work",
  review: "review",
  merging: "review",
  rejecting: "review",
  done: "done",
  cancelled: "done",
  failed: "idea", // refined below by where it failed
};

/** A failed task stays in the column of the step that failed. */
export function columnOf(task: Task): Column {
  if (task.status === "failed") return COLUMN_OF[task.retryStatus ?? "idea"] ?? "idea";
  return COLUMN_OF[task.status];
}
