import { useState, type ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { deleteTask, setProject, setTask } from "../api";
import { runnerOnline, RUNNER_STATES } from "../lib/status";
import { useData } from "../store";
import type { Task, TaskStatus } from "../types";

function reportError(action: string) {
  return (err: unknown) => {
    const detail = err instanceof Error ? err.message : String(err);
    window.alert(`${action}하지 못했어요.\n${detail}`);
  };
}

export function TaskDetail({ task }: { task: Task }) {
  const runner = useData((s) => s.runner);
  const online = runnerOnline(runner);
  const [feedbackFor, setFeedbackFor] = useState<"replan" | "revise" | null>(null);

  const move = (status: TaskStatus, fields: Parameters<typeof setTask>[2] = {}) =>
    setTask(task.id, status, fields).catch(reportError("상태를 바꾸"));

  // Throw away the work: a branch on disk needs the runner to clean it up.
  const discard = () => move(task.branch ? "rejecting" : "cancelled", { error: null });

  const waitingOnRunner = RUNNER_STATES.includes(task.status);

  return (
    <div className="task-detail">
      {waitingOnRunner && <RunnerNote task={task} online={online} />}

      {task.status === "failed" && task.error && (
        <Section title="오류">
          <pre className="error-box">{task.error}</pre>
        </Section>
      )}

      <ProjectPicker task={task} projects={runner?.projects ?? []} />

      {task.summary && ["review", "merging", "done"].includes(task.status) && (
        <Section title="작업 요약">
          <Prose text={task.summary} />
        </Section>
      )}

      {task.diffStat && ["review", "merging", "failed"].includes(task.status) && (
        <Section title="변경 사항" aside={task.branch}>
          <DiffView stat={task.diffStat} diff={task.diff ?? ""} />
        </Section>
      )}

      {task.plan && (
        <Plan
          text={task.plan}
          // The plan is the thing to read while deciding whether to approve.
          defaultOpen={task.status === "planned"}
        />
      )}

      {feedbackFor ? (
        <FeedbackForm
          label={feedbackFor === "replan" ? "계획에서 바꿀 점" : "작업에서 고칠 점"}
          submitLabel={feedbackFor === "replan" ? "다시 계획" : "수정 요청"}
          onCancel={() => setFeedbackFor(null)}
          onSubmit={async (feedback) => {
            await move(feedbackFor === "replan" ? "idea" : "approved", { feedback });
            setFeedbackFor(null);
          }}
        />
      ) : (
        <Actions
          task={task}
          move={move}
          discard={discard}
          askFeedback={setFeedbackFor}
        />
      )}
    </div>
  );
}

function Actions({
  task,
  move,
  discard,
  askFeedback,
}: {
  task: Task;
  move: (status: TaskStatus, fields?: Parameters<typeof setTask>[2]) => Promise<unknown>;
  discard: () => Promise<unknown>;
  askFeedback: (kind: "replan" | "revise") => void;
}) {
  const remove = () => {
    if (window.confirm("이 항목을 목록에서 지울까요?")) {
      deleteTask(task.id).catch(reportError("삭제"));
    }
  };

  switch (task.status) {
    case "idea":
      return (
        <div className="actions">
          <button className="btn btn-ghost btn-sm" onClick={() => move("cancelled")}>
            취소
          </button>
        </div>
      );
    case "planned":
      return (
        <div className="actions">
          <button className="btn btn-ghost btn-sm" onClick={discard}>
            취소
          </button>
          <button className="btn btn-outline btn-sm" onClick={() => askFeedback("replan")}>
            다시 계획
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => move("approved", { feedback: null })}
          >
            승인하고 작업 시작
          </button>
        </div>
      );
    case "review":
      return (
        <div className="actions">
          <button
            className="btn btn-ghost btn-sm danger"
            onClick={() => {
              if (window.confirm("작업한 브랜치를 버리고 취소할까요?")) discard();
            }}
          >
            반려
          </button>
          <button className="btn btn-outline btn-sm" onClick={() => askFeedback("revise")}>
            수정 요청
          </button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => {
              if (window.confirm(`${task.project}의 기본 브랜치에 반영하고 push할까요?`)) {
                move("merging", { feedback: null });
              }
            }}
          >
            승인하고 반영
          </button>
        </div>
      );
    case "failed":
      return (
        <div className="actions">
          <button className="btn btn-ghost btn-sm" onClick={discard}>
            {task.branch ? "브랜치 버리고 취소" : "취소"}
          </button>
          {task.retryStatus && (
            <button
              className="btn btn-primary btn-sm"
              onClick={() => move(task.retryStatus!, { error: null })}
            >
              다시 시도
            </button>
          )}
        </div>
      );
    case "done":
    case "cancelled":
      return (
        <div className="actions">
          <button className="btn btn-ghost btn-sm" onClick={remove}>
            목록에서 지우기
          </button>
        </div>
      );
    default:
      return null;
  }
}

const RUNNER_NOTE: Partial<Record<TaskStatus, string>> = {
  idea: "러너가 곧 계획을 세워요.",
  planning: "AI가 저장소를 읽고 계획을 세우는 중이에요.",
  approved: "러너가 곧 Orca에 작업 창을 열어요.",
  running: "맥의 Orca에서 Claude Code가 작업 중이에요. 끝나면 자동으로 검토로 넘어가요.",
  merging: "기본 브랜치에 반영하고 push하는 중이에요.",
  rejecting: "작업 브랜치를 정리하는 중이에요.",
};

function RunnerNote({ task, online }: { task: Task; online: boolean }) {
  return (
    <p className={`runner-note${online ? "" : " is-offline"}`}>
      {online ? (
        <span className="dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      ) : null}
      {online
        ? RUNNER_NOTE[task.status]
        : "맥의 러너가 꺼져 있어요. 러너를 켜면 이어서 진행돼요."}
    </p>
  );
}

function ProjectPicker({ task, projects }: { task: Task; projects: string[] }) {
  // Changing the project only makes sense before any work has been done.
  const editable = ["idea", "planned"].includes(task.status) && projects.length > 0;
  if (!task.project && !editable) return null;

  return (
    <div className="field-row">
      <span className="field-label">프로젝트</span>
      {editable ? (
        <select
          className="select"
          value={task.project}
          onChange={(e) => {
            const project = e.target.value;
            // A plan is written for one repo; a new project needs a new plan.
            const action =
              task.status === "planned"
                ? setTask(task.id, "idea", { project })
                : setProject(task.id, project);
            action.catch(reportError("프로젝트를 바꾸"));
          }}
        >
          {!task.project && <option value="">AI가 고르게 두기</option>}
          {projects.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      ) : (
        <span className="project">{task.project}</span>
      )}
    </div>
  );
}

function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: string;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <h3 className="section-title">
        {title}
        {aside && <code className="section-aside">{aside}</code>}
      </h3>
      {children}
    </section>
  );
}

function Prose({ text }: { text: string }) {
  return (
    <div className="prose">
      <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>
    </div>
  );
}

function Plan({ text, defaultOpen }: { text: string; defaultOpen: boolean }) {
  return (
    <details className="section plan" open={defaultOpen}>
      <summary className="section-title">계획</summary>
      <Prose text={text} />
    </details>
  );
}

function DiffView({ stat, diff }: { stat: string; diff: string }) {
  return (
    <>
      <pre className="diff-stat">{stat}</pre>
      {diff && (
        <details className="diff-wrap">
          <summary>전체 diff 보기</summary>
          <pre className="diff">
            {diff.split("\n").map((line, i) => {
              const cls = line.startsWith("+++") || line.startsWith("---")
                ? "diff-file"
                : line.startsWith("+")
                  ? "diff-add"
                  : line.startsWith("-")
                    ? "diff-del"
                    : line.startsWith("@@")
                      ? "diff-hunk"
                      : line.startsWith("diff --git")
                        ? "diff-file"
                        : undefined;
              return (
                <span key={i} className={cls}>
                  {line}
                  {"\n"}
                </span>
              );
            })}
          </pre>
        </details>
      )}
    </>
  );
}

function FeedbackForm({
  label,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  label: string;
  submitLabel: string;
  onSubmit: (text: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="feedback"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        setBusy(true);
        await onSubmit(text.trim());
        setBusy(false);
      }}
    >
      <label className="field-label" htmlFor="feedback">
        {label}
      </label>
      <textarea
        id="feedback"
        className="textarea"
        autoFocus
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
        }}
      />
      <div className="actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          닫기
        </button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !text.trim()}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
