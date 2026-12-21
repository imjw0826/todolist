import { useEffect } from "react";
import { createPortal } from "react-dom";
import { columnOf, COLUMNS, matchesQuery, relativeTime } from "../lib/status";
import { useNow } from "../lib/useNow";
import { useData, useUi } from "../store";
import type { Task } from "../types";
import { TaskDetail } from "./TaskDetail";
import { StatusBadge } from "./TaskList";

/** Large screens: five stage columns of cards. */
export function Board() {
  const { tasks, loaded, error } = useData();
  const { query, openId } = useUi();
  const now = useNow();

  if (error) return <p className="empty is-error">불러오지 못했어요. {error}</p>;

  const shown = tasks.filter((t) => matchesQuery(t, query));
  const open = openId ? tasks.find((t) => t.id === openId) : undefined;

  return (
    <>
      <div className="board">
        {COLUMNS.map((col) => {
          const cards = shown.filter((t) => columnOf(t) === col.key);
          const attention = (col.key === "planned" || col.key === "review") && cards.length > 0;
          return (
            <section key={col.key} className="column" aria-label={col.label}>
              <header className="column-head">
                <h2 className="column-title">{col.label}</h2>
                <span className={`tab-count${attention ? " is-attention" : ""}`}>
                  {cards.length}
                </span>
              </header>
              <div className="column-body">
                {!loaded ? (
                  <div className="card card-skeleton" />
                ) : cards.length ? (
                  cards.map((t) => <Card key={t.id} task={t} now={now} />)
                ) : (
                  <p className="column-empty">{col.hint}</p>
                )}
              </div>
            </section>
          );
        })}
      </div>
      {open && <TaskSheet task={open} />}
    </>
  );
}

function Card({ task, now }: { task: Task; now: number }) {
  const { openId, open } = useUi();
  const faded = task.status === "cancelled";
  return (
    <button
      className={`card${openId === task.id ? " is-open" : ""}${faded ? " is-faded" : ""}`}
      onClick={() => open(task.id)}
    >
      <span className="card-title">{task.text}</span>
      <span className="card-meta">
        <StatusBadge task={task} />
        {task.project && <span className="project">{task.project}</span>}
        <span className="card-time tabular">{relativeTime(task.updatedAt, now)}</span>
      </span>
    </button>
  );
}

/** Detail for a card, shown as a panel over the board. */
function TaskSheet({ task }: { task: Task }) {
  const close = useUi((s) => s.close);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  return createPortal(
    <div className="sheet-backdrop" onClick={close}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={task.text}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sheet-head">
          <h2 className="sheet-title">{task.text}</h2>
          <StatusBadge task={task} />
          <button className="btn btn-ghost btn-icon btn-sm" onClick={close} aria-label="닫기">
            ✕
          </button>
        </header>
        <TaskDetail task={task} />
      </div>
    </div>,
    document.body
  );
}
