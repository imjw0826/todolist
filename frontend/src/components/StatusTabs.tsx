import { FILTERS, matchesFilter, matchesQuery } from "../lib/status";
import { useData, useUi } from "../store";

export function StatusTabs() {
  const tasks = useData((s) => s.tasks);
  const { filter, setFilter, query } = useUi();
  const visible = tasks.filter((t) => matchesQuery(t, query));

  return (
    <div className="tabs" role="tablist" aria-label="상태별 보기">
      {FILTERS.map((f) => {
        const count = visible.filter((t) => matchesFilter(t, f.key)).length;
        const attention = (f.key === "waiting" || f.key === "review") && count > 0;
        return (
          <button
            key={f.key}
            role="tab"
            aria-selected={filter === f.key}
            className={`tab${filter === f.key ? " is-active" : ""}`}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
            <span className={`tab-count${attention ? " is-attention" : ""}`}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}
