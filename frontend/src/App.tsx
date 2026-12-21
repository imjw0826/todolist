import { AdminLock } from "./components/AdminLock";
import { Board } from "./components/Board";
import { IdeaBar } from "./components/IdeaBar";
import { RunnerStatus } from "./components/RunnerStatus";
import { StatusTabs } from "./components/StatusTabs";
import { TaskList } from "./components/TaskList";
import { useMediaQuery } from "./lib/useMediaQuery";
import { useAdmin } from "./store";

export default function App() {
  const { ready, isAdmin, user } = useAdmin();
  // iPad and up get the five-column board; phones keep the list.
  const wide = useMediaQuery("(min-width: 768px)");

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="app-title">todolist</h1>
        <IdeaBar />
        <AdminLock />
      </header>

      <main className={`main${isAdmin && wide ? " is-board" : ""}`}>
        {!ready ? null : isAdmin ? (
          wide ? (
            <>
              <div className="toolbar">
                <span className="toolbar-hint">아이디어 → 계획 → 승인 → 작업 → 검토 → 반영</span>
                <RunnerStatus />
              </div>
              <Board />
            </>
          ) : (
            <>
              <div className="toolbar">
                <StatusTabs />
                <RunnerStatus />
              </div>
              <TaskList />
            </>
          )
        ) : (
          <div className="gate">
            <h2>아이디어를 적어두면, AI가 계획하고 작업해요</h2>
            <p>
              아이디어 → AI 계획 → 승인 → AI 작업 → 검토 → 반영.
              <br />
              {user
                ? "이 계정에는 권한이 없어요."
                : "오른쪽 위 자물쇠로 관리자 계정에 로그인하세요."}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
