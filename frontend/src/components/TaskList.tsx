import {
  matchesFilter,
  matchesQuery,
  relativeTime,
  STATUS_LABEL,
  STATUS_TONE,
} from "../lib/status";
import { useNow } from "../lib/useNow";
import { useData, useUi } from "../store";
import type { Task } from "../types";
import { TaskDetail } from "./TaskDetail";
import { ChevronIcon } from "./icons";

export function TaskList() {
  const { tasks, loaded, error } = useData();
  const { query, filter } = useUi();
  const now = useNow();

  if (error) return <p className="empty is-error">불러오지 못했어요. {error}</p>;
  if (!loaded) {
    return (
      <div className="empty">
        <span className="dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        불러오는 중
      </div>
    );
  }

  const shown = tasks.filter((t) => matchesFilter(t, filter) && matchesQuery(t, query));
  if (!shown.length) {
    return (
      <p className="empty">
        {query.trim()
          ? "검색 결과가 없어요. Enter를 누르면 새 아이디어로 추가돼요."
          : tasks.length
            ? "이 상태의 작업이 없어요."
            : "아직 아이디어가 없어요. 위에 적고 Enter를 눌러 보세요."}
      </p>
    );
  }

  return (
    <ul className="task-list">
      {shown.map((t) => (
        <TaskRow key={t.id} task={t} now={now} />
      ))}
    </ul>
  );
}

export function StatusBadge({ task }: { task: Task }) {
  const tone = STATUS_TONE[task.status];
  return (
    <span className={`status status-${tone}`}>
      <span className="status-dot" />
      {STATUS_LABEL[task.status]}
    </span>
  );
}

function TaskRow({ task, now }: { task: Task; now: number }) {
  const { openId, toggle } = useUi();
  const isOpen = openId === task.id;

  return (
    <li className={`task${isOpen ? " is-open" : ""}`}>
      <button
        className="task-row"
        aria-expanded={isOpen}
        onClick={() => toggle(task.id)}
      >
        <span className="task-title">{task.text}</span>
        <span className="task-meta">
          {task.project && <span className="project">{task.project}</span>}
          <StatusBadge task={task} />
          <span className="task-time tabular">{relativeTime(task.updatedAt, now)}</span>
          <ChevronIcon className="task-chevron" />
        </span>
      </button>
      {isOpen && <TaskDetail task={task} />}
    </li>
  );
}
