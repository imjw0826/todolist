import { useState } from "react";
import { createTask } from "../api";
import { useAdmin, useUi } from "../store";

/**
 * The bar at the top. Typing filters the list; Enter saves what was typed as
 * a new idea for the runner to plan.
 */
export function IdeaBar() {
  const isAdmin = useAdmin((s) => s.isAdmin);
  const { query, setQuery, setFilter, open } = useUi();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const text = query.trim();
  const canSubmit = isAdmin && !busy && !!text;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const id = await createTask(text);
      setQuery("");
      setFilter("all");
      // On the list, unfold the new item; the board shows it as a card already.
      if (!window.matchMedia("(min-width: 768px)").matches) open(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="idea-bar-wrap">
      <form
        className={`idea-bar${isAdmin ? "" : " is-locked"}`}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          type="text"
          value={query}
          disabled={!isAdmin || busy}
          maxLength={500}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
          }}
          placeholder={
            isAdmin
              ? "검색하거나, 아이디어를 적고 Enter (예: 총무 프로젝트에 번역 기능 추가)"
              : "로그인하면 쓸 수 있어요"
          }
          aria-label="검색 또는 새 아이디어"
        />
        {isAdmin && (
          <button type="submit" className="btn btn-primary btn-sm" disabled={!canSubmit}>
            {busy ? "저장 중…" : "아이디어 추가"}
          </button>
        )}
      </form>
      {error && <p className="bar-error">추가하지 못했어요. {error}</p>}
    </div>
  );
}
