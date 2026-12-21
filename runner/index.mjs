#!/usr/bin/env node
// todolist runner — runs on the Mac, watches /tasks in Firebase and does the
// work the web app can't: planning with Claude, carrying out approved plans in
// a separate git worktree, and merging or throwing that work away.
//
//   idea      → planning → planned      (Claude reads the repo, writes a plan)
//   approved  → running  → review       (Claude Code in an Orca worktree; we commit when its turn ends)
//   merging   → done                    (rebase, push to the default branch)
//   rejecting → cancelled               (delete the worktree and branch)
//
// One task at a time. The web app never runs anything; it only flips statuses.

import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { initializeApp, cert } from "firebase-admin/app";
import { getDatabase, ServerValue } from "firebase-admin/database";

// ---------- config ----------

const HERE = dirname(fileURLToPath(import.meta.url));
const HOME = homedir();
const DEV_DIR = process.env.TODO_DEV_DIR ?? join(HOME, "dev");
const SERVICE_ACCOUNT =
  process.env.TODO_SERVICE_ACCOUNT ??
  join(HOME, ".config", "todolist-runner", "service-account.json");
const CLAUDE = process.env.TODO_CLAUDE_BIN ?? "claude";
const ORCA = process.env.TODO_ORCA_BIN ?? "orca";
const ORCA_POLL_MS = 15_000;
const PLAN_TIMEOUT_MS = 20 * 60 * 1000;
const MAX_DIFF_CHARS = 200_000;
const HEARTBEAT_MS = 30_000;

function databaseUrl() {
  if (process.env.TODO_DATABASE_URL) return process.env.TODO_DATABASE_URL;
  // Fall back to the web app's own config.
  const env = join(HERE, "..", "frontend", ".env.local");
  if (existsSync(env)) {
    const m = readFileSync(env, "utf8").match(/^VITE_FIREBASE_DATABASE_URL=(.+)$/m);
    if (m) return m[1].trim();
  }
  throw new Error("TODO_DATABASE_URL 이 없어요 (frontend/.env.local 에도 없음).");
}

if (!existsSync(SERVICE_ACCOUNT)) {
  console.error(`서비스 계정 키가 없어요: ${SERVICE_ACCOUNT}`);
  console.error("Firebase 콘솔 → 프로젝트 설정 → 서비스 계정 → 새 비공개 키 생성 후 위 경로에 두세요.");
  process.exit(1);
}

initializeApp({
  credential: cert(JSON.parse(readFileSync(SERVICE_ACCOUNT, "utf8"))),
  databaseURL: databaseUrl(),
});
const db = getDatabase();

const log = (...args) => console.log(new Date().toISOString(), ...args);

// ---------- process helpers ----------

/** Run a command; resolves with stdout, rejects with a readable error. */
function run(cmd, args, { cwd, timeout = 120_000, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env: process.env });
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`${cmd} 시간 초과 (${Math.round(timeout / 60000)}분)`));
    }, timeout);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(`${cmd} ${args.slice(0, 2).join(" ")} 실패 (${code})\n${(err || out).slice(-4000)}`));
    });
    if (input != null) child.stdin.end(input);
    else child.stdin.end();
  });
}

const git = (cwd, ...args) => run("git", args, { cwd }).then((s) => s.trim());
const gitOk = (cwd, ...args) => git(cwd, ...args).then(() => true, () => false);

/**
 * Ask Claude Code headlessly. The prompt goes in on stdin so long plans don't
 * hit argument limits. Returns the final text answer.
 */
async function claude(prompt, { cwd, tools, disallowed = [], mode = "default", timeout, model }) {
  const args = ["-p", "--output-format", "json", "--permission-mode", mode];
  if (model) args.push("--model", model);
  if (tools.length) args.push("--allowedTools", ...tools);
  if (disallowed.length) args.push("--disallowedTools", ...disallowed);
  const raw = await run(CLAUDE, args, { cwd, timeout, input: prompt });
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Claude 응답을 읽지 못했어요:\n${raw.slice(-2000)}`);
  }
  if (parsed.is_error) throw new Error(`Claude 오류: ${parsed.result ?? parsed.subtype}`);
  if (parsed.total_cost_usd != null) log(`  claude 비용 $${parsed.total_cost_usd.toFixed(3)}`);
  return String(parsed.result ?? "").trim();
}

function notify(title, body) {
  if (process.platform !== "darwin") return;
  const esc = (s) => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  run("osascript", ["-e", `display notification "${esc(body)}" with title "${esc(title)}"`]).catch(
    () => {}
  );
}

// ---------- projects ----------

function listProjects() {
  return readdirSync(DEV_DIR)
    .filter((name) => !name.startsWith(".") && !name.startsWith("_"))
    .filter((name) => {
      const dir = join(DEV_DIR, name);
      try {
        return statSync(dir).isDirectory() && existsSync(join(dir, ".git"));
      } catch {
        return false;
      }
    })
    .sort();
}

function describeProject(name) {
  for (const f of ["README.md", "readme.md", "README"]) {
    const p = join(DEV_DIR, name, f);
    if (existsSync(p)) {
      const line = readFileSync(p, "utf8")
        .split("\n")
        .map((l) => l.replace(/^#+\s*/, "").trim())
        .find(Boolean);
      if (line) return line.slice(0, 120);
    }
  }
  return "";
}

async function pickProject(text) {
  const projects = listProjects();
  const list = projects.map((p) => `- ${p}: ${describeProject(p)}`).join("\n");
  const answer = await claude(
    `아래는 ~/dev 안의 프로젝트(폴더명: README 첫 줄) 목록이다.\n${list}\n\n` +
      `이 아이디어는 어느 프로젝트에 대한 것인가?\n아이디어: ${text}\n\n` +
      `한국어 이름(예: 총무 → chongmu, 출타 → choolta)도 폴더명과 맞춰 봐라. ` +
      `다른 말 없이 JSON 한 줄로만 답한다: {"project": "<폴더명>"} — 맞는 게 없으면 {"project": null}`,
    {
      cwd: DEV_DIR,
      tools: [],
      disallowed: ["Bash", "Edit", "Write"],
      timeout: 5 * 60 * 1000,
      model: "haiku", // a one-line answer; no need for the big model
    }
  );
  const m = answer.match(/\{[^}]*\}/);
  const project = m ? JSON.parse(m[0]).project : null;
  return projects.includes(project) ? project : null;
}

// ---------- Orca ----------
//
// Work and revisions happen in Orca: each approved task gets its own Orca
// worktree with Claude Code open in a terminal there, so the session is
// visible on the Mac and can be steered by hand. The runner launches it,
// watches `orca agent list` until that agent's turn is done, then commits
// and sends the result to review.

async function orca(...args) {
  const raw = await run(ORCA, [...args, "--json"], { timeout: 180_000 });
  const parsed = JSON.parse(raw);
  if (!parsed.ok) throw new Error(`orca ${args[0]} ${args[1] ?? ""} 실패: ${JSON.stringify(parsed.error ?? parsed)}`);
  return parsed.result;
}

/** Orca's repo id for a folder under ~/dev, registering it if needed. */
async function orcaRepoId(repoPath) {
  const { repos } = await orca("repo", "list");
  const hit = repos.find((r) => r.path === repoPath && r.kind === "git");
  if (hit) return hit.id;
  const added = await orca("repo", "add", "--path", repoPath);
  return added.repo?.id ?? added.id;
}

const shortId = (id) => id.replace(/[^A-Za-z0-9_-]/g, "").slice(-8).toLowerCase();
const branchName = (id) => `todo/${shortId(id)}`;

async function hasOrigin(repo) {
  return (await git(repo, "remote")).split("\n").includes("origin");
}

async function defaultBranch(repo) {
  if (await hasOrigin(repo)) {
    const head = await git(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").catch(() => "");
    if (head) return head.replace(/^origin\//, "");
  }
  for (const b of ["main", "master"]) {
    if (await gitOk(repo, "rev-parse", "--verify", "--quiet", `refs/heads/${b}`)) return b;
  }
  return git(repo, "rev-parse", "--abbrev-ref", "HEAD");
}

async function removeWorktree(repo, task) {
  if (task.orcaWorktree) {
    await orca("worktree", "rm", "--worktree", `id:${task.orcaWorktree}`, "--force").catch((e) =>
      log("  orca worktree rm", e.message)
    );
  }
  if (task.worktreePath && existsSync(task.worktreePath)) {
    await git(repo, "worktree", "remove", "--force", task.worktreePath).catch(() => {});
  }
  await git(repo, "worktree", "prune").catch(() => {});
  if (task.branch) await git(repo, "branch", "-D", task.branch).catch(() => {});
}

// ---------- steps ----------

const ref = (id) => db.ref(`tasks/${id}`);
const patch = (id, fields) => ref(id).update({ ...fields, updatedAt: ServerValue.TIMESTAMP });

function repoOf(task) {
  const repo = join(DEV_DIR, task.project);
  if (!task.project || !existsSync(join(repo, ".git"))) {
    throw new Error(`프로젝트 폴더를 찾을 수 없어요: ${repo}`);
  }
  return repo;
}

async function plan(task) {
  await patch(task.id, { status: "planning", error: null });

  let project = task.project;
  if (!project) {
    project = await pickProject(task.text);
    if (!project) {
      throw new Error("어느 프로젝트인지 고르지 못했어요. 상세에서 프로젝트를 직접 고른 뒤 다시 시도하세요.");
    }
    await patch(task.id, { project });
    task.project = project;
  }
  const repo = repoOf(task);

  const prompt = [
    `너는 이 저장소(${project})를 맡은 개발자다. 아래 아이디어를 구현하기 위한 계획을 세운다.`,
    `지금은 계획만 한다. 파일을 수정하지 말고, 코드를 읽고 구조를 파악해 구체적인 계획을 쓴다.`,
    ``,
    `## 아이디어`,
    task.text,
    ...(task.plan && task.feedback
      ? [``, `## 이전 계획`, task.plan, ``, `## 이전 계획에 대한 피드백 (반영해서 다시 써라)`, task.feedback]
      : []),
    ``,
    `## 출력 형식`,
    `계획 본문만 한국어 markdown으로 출력한다. 인사말·서론 없이 바로 시작한다.`,
    `- ## 목표 — 무엇을 왜 바꾸는지 2~3문장`,
    `- ## 변경할 파일 — 경로와 무엇을 바꾸는지`,
    `- ## 단계 — 번호 목록, 실제 함수·컴포넌트 이름까지`,
    `- ## 검증 — 어떻게 확인할지 (빌드·테스트 명령 포함)`,
    `- ## 확인이 필요한 점 — 아이디어가 모호해서 내가 가정한 것 (없으면 생략)`,
  ].join("\n");

  const text = await claude(prompt, {
    cwd: repo,
    tools: ["Read", "Grep", "Glob", "Bash(git log:*)", "Bash(git show:*)", "Bash(ls:*)"],
    disallowed: ["Edit", "Write", "NotebookEdit"],
    timeout: PLAN_TIMEOUT_MS,
  });
  if (!text) throw new Error("Claude가 빈 계획을 돌려줬어요.");

  await patch(task.id, { status: "planned", plan: text, feedback: null });
  notify("계획 완료", `${project}: ${task.text}`);
}


/** approved → running: open Claude Code in an Orca worktree and return. */
async function execute(task) {
  await patch(task.id, { status: "running", error: null });
  const repo = repoOf(task);
  const revising = !!(task.orcaWorktree && task.summary);

  const prompt = [
    `너는 이 저장소(${task.project})를 맡은 개발자다. 승인된 계획대로 실제로 구현한다.`,
    `규칙: 이 폴더 안에서만 작업한다. git commit·push·브랜치 변경은 하지 않는다(러너가 한다).`,
    `되묻지 말고 스스로 판단해서 끝까지 진행한다. 가정한 것은 마지막 요약에 적는다.`,
    `가능하면 빌드·테스트로 확인한다. 계획과 다르게 해야 했다면 이유를 요약에 적는다.`,
    ``,
    `## 아이디어`,
    task.text,
    ``,
    `## 승인된 계획`,
    task.plan ?? "(계획 없음 — 아이디어대로 구현)",
    ...(revising
      ? [``, `## 지금까지 한 작업`, task.summary, ``, `## 검토 피드백 (이번에 고칠 것)`, task.feedback]
      : task.feedback
        ? [``, `## 추가 요청`, task.feedback]
        : []),
    ``,
    `## 마지막 답변`,
    `작업이 끝나면 한국어 markdown으로 짧게 요약한다: 무엇을 바꿨는지(파일별 한 줄), 어떻게 확인했는지, 남은 문제.`,
  ].join("\n");

  // Agents updated before this moment belong to earlier sessions.
  const launchedAt = Date.now();
  let fields;
  if (task.orcaWorktree && task.worktreePath && existsSync(task.worktreePath)) {
    // Revision: a fresh Claude session in the same worktree.
    await orca(
      "agent", "launch", "--agent", "claude", "--surface", "terminal",
      "--worktree", `id:${task.orcaWorktree}`, "--prompt", prompt
    );
    fields = {};
  } else {
    const base = await defaultBranch(repo);
    const repoId = await orcaRepoId(repo);
    const created = await orca(
      "worktree", "create",
      "--repo", `id:${repoId}`,
      "--name", `todo-${shortId(task.id)}`,
      "--branch", branchName(task.id),
      "--no-parent",
      "--comment", task.text.slice(0, 200),
      "--agent", "claude", "--surface", "terminal",
      "--prompt", prompt
    );
    const wt = created.worktree;
    fields = {
      orcaWorktree: wt.id,
      worktreePath: wt.path,
      branch: String(wt.branch ?? branchName(task.id)).replace(/^refs\/heads\//, ""),
      baseBranch: base,
    };
  }
  await patch(task.id, { ...fields, launchedAt, feedback: revising ? task.feedback : null });
  notify("Orca에서 작업 시작", `${task.project}: ${task.text}`);
}

/** The Claude agent working on this task, once its turn is over. */
async function finishedAgent(task, agents) {
  const mine = agents
    .filter((a) => a.worktreeId === task.orcaWorktree && a.agent === "claude")
    .filter((a) => (a.updatedAt ?? 0) >= (task.launchedAt ?? 0))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  if (!mine.length || mine.some((a) => a.state === "working")) return null;
  return mine.find((a) => a.state === "done") ?? null;
}

/** running → review: commit what the Orca session left and send it to review. */
async function finalize(task, agent) {
  const repo = repoOf(task);
  const dir = task.worktreePath;
  if (!dir || !existsSync(dir)) throw new Error(`작업 폴더가 없어요: ${dir}`);
  const base = task.baseBranch || (await defaultBranch(repo));
  const revising = !!(task.feedback && task.summary);

  let summary = agent.lastAssistantMessage ?? "";
  try {
    const read = await orca("agent", "read", `orca_session_id:${agent.orcaSessionId}`);
    // The full last reply, when Orca has the transcript; it can be empty.
    const msgs = (read.entries ?? []).filter((m) => m.role === "assistant");
    const last = msgs[msgs.length - 1];
    const text = typeof last?.text === "string" ? last.text : typeof last?.content === "string" ? last.content : "";
    if (text.length > summary.length) summary = text;
  } catch {
    // lastAssistantMessage is good enough.
  }

  await git(dir, "add", "-A");
  if (!(await gitOk(dir, "diff", "--cached", "--quiet"))) {
    const msg = revising ? `todo: ${task.text} (수정: ${task.feedback})` : `todo: ${task.text}`;
    await git(dir, "commit", "-m", msg.slice(0, 500));
  }

  const baseRefName = (await hasOrigin(repo)) ? `origin/${base}` : base;
  const diffStat = await git(dir, "diff", "--stat", `${baseRefName}...HEAD`);
  if (!diffStat) {
    throw Object.assign(new Error(`변경 사항이 없어요.\n\nClaude 마지막 답변:\n${summary}`), {
      retryStatus: "approved",
    });
  }
  let diff = await git(dir, "diff", `${baseRefName}...HEAD`);
  if (diff.length > MAX_DIFF_CHARS) diff = diff.slice(0, MAX_DIFF_CHARS) + "\n… (잘림)";

  const fullSummary = revising
    ? `${task.summary}\n\n---\n\n**수정 요청:** ${task.feedback}\n\n${summary}`
    : summary;
  await patch(task.id, { status: "review", summary: fullSummary, diffStat, diff, feedback: null });
  await orca("worktree", "set", "--worktree", `id:${task.orcaWorktree}`, "--workspace-status", "in-review").catch(() => {});
  notify("검토할 작업", `${task.project}: ${task.text}`);
}

async function merge(task) {
  const repo = repoOf(task);
  const dir = task.worktreePath;
  if (!dir || !existsSync(dir)) throw new Error(`작업 폴더가 없어요: ${dir}`);
  const base = task.baseBranch || (await defaultBranch(repo));

  // Anything typed into the Orca session after review still counts.
  await git(dir, "add", "-A");
  if (!(await gitOk(dir, "diff", "--cached", "--quiet"))) {
    await git(dir, "commit", "-m", `todo: ${task.text} (검토 중 수정)`.slice(0, 500));
  }

  if (await hasOrigin(repo)) {
    await git(dir, "fetch", "origin", base);
    try {
      await git(dir, "rebase", `origin/${base}`);
    } catch (e) {
      await git(dir, "rebase", "--abort").catch(() => {});
      throw new Error(`${base} 브랜치와 충돌이 나서 자동 반영하지 못했어요. Orca 작업 폴더에서 직접 해결해 주세요.\n${e.message}`);
    }
    await git(dir, "push", "origin", `HEAD:${base}`);
    // Bring the local checkout along if it is sitting clean on that branch.
    const current = await git(repo, "rev-parse", "--abbrev-ref", "HEAD").catch(() => "");
    const clean = (await git(repo, "status", "--porcelain", "--untracked-files=no").catch(() => "x")) === "";
    if (current === base && clean) await git(repo, "pull", "--ff-only").catch(() => {});
  } else {
    await git(dir, "rebase", base).catch(async (e) => {
      await git(dir, "rebase", "--abort").catch(() => {});
      throw new Error(`${base}와 충돌: ${e.message}`);
    });
    const head = await git(dir, "rev-parse", "HEAD");
    const current = await git(repo, "rev-parse", "--abbrev-ref", "HEAD");
    if (current === base) {
      const clean = (await git(repo, "status", "--porcelain", "--untracked-files=no")) === "";
      if (!clean) throw new Error(`${repo} 에 커밋 안 된 변경이 있어 반영하지 못했어요.`);
      await git(repo, "merge", "--ff-only", head);
    } else {
      await git(repo, "branch", "-f", base, head);
    }
  }

  await removeWorktree(repo, task);
  await patch(task.id, { status: "done", diff: null });
  notify("반영 완료", `${task.project}: ${task.text}`);
}

async function reject(task) {
  if (task.project && existsSync(join(DEV_DIR, task.project, ".git"))) {
    await removeWorktree(join(DEV_DIR, task.project), task);
  }
  await patch(task.id, {
    status: "cancelled",
    diff: null,
    branch: null,
    orcaWorktree: null,
    worktreePath: null,
  });
}

// ---------- queue ----------

// Status the runner picks up → what to do, and where a retry should restart.
const STEPS = {
  merging: { fn: merge, retry: "merging" },
  rejecting: { fn: reject, retry: "rejecting" },
  finishing: { fn: (t) => finalize(t, t._agent), retry: "approved" },
  approved: { fn: execute, retry: "approved" },
  idea: { fn: plan, retry: "idea" },
};
const PRIORITY = ["merging", "rejecting", "finishing", "approved", "idea"];

let tasks = {};
let busy = false;
// Orca sessions whose turn just ended, keyed by task id (filled by watchOrca).
const finished = new Map();

function nextTask() {
  const pending = Object.entries(tasks)
    .map(([id, t]) => ({ ...t, id }))
    .map((t) =>
      t.status === "running" && finished.has(t.id)
        ? { ...t, status: "finishing", _agent: finished.get(t.id) }
        : t
    )
    .filter((t) => STEPS[t.status]);
  pending.sort(
    (a, b) =>
      PRIORITY.indexOf(a.status) - PRIORITY.indexOf(b.status) ||
      (a.updatedAt ?? 0) - (b.updatedAt ?? 0)
  );
  return pending[0];
}

async function pump() {
  if (busy) return;
  const task = nextTask();
  if (!task) return;
  busy = true;
  const step = STEPS[task.status];
  finished.delete(task.id);
  log(`▶ ${task.status} ${task.id} [${task.project || "?"}] ${task.text}`);
  await db.ref("runner/current").set(task.id);
  try {
    await step.fn(task);
    log(`✓ ${task.id}`);
  } catch (e) {
    log(`✗ ${task.id}`, e.message);
    const exists = (await ref(task.id).get()).exists();
    if (exists) {
      await patch(task.id, {
        status: "failed",
        error: String(e.message ?? e).slice(0, 8000),
        retryStatus: e.retryStatus ?? step.retry,
      });
      notify("작업 실패", task.text);
    }
  } finally {
    await db.ref("runner/current").remove();
    busy = false;
    setImmediate(pump);
  }
}

/** Poll Orca for running tasks whose Claude session has finished its turn. */
async function watchOrca() {
  const running = Object.entries(tasks).filter(([, t]) => t.status === "running" && t.orcaWorktree);
  if (!running.length) return;
  let agents;
  try {
    agents = (await orca("agent", "list")).agents ?? [];
  } catch (e) {
    log("orca agent list", e.message);
    return;
  }
  for (const [id, t] of running) {
    const agent = await finishedAgent(t, agents);
    if (agent && !finished.has(id)) {
      log(`◆ ${id} Orca 세션 끝남`);
      finished.set(id, agent);
    }
  }
  pump();
}

// ---------- start ----------

async function heartbeat() {
  await db.ref("runner").update({ lastSeen: ServerValue.TIMESTAMP }).catch((e) => log("heartbeat", e.message));
}

async function main() {
  // Planning left half-done by a previous run starts over. A running task
  // stays running when its Orca session exists: Orca keeps it alive.
  const snap = await db.ref("tasks").get();
  for (const [id, t] of Object.entries(snap.val() ?? {})) {
    const back =
      t.status === "planning" ? "idea" : t.status === "running" && !t.orcaWorktree ? "approved" : null;
    if (back) {
      log(`↺ ${id} ${t.status} → ${back}`);
      await patch(id, { status: back });
    }
  }

  await db.ref("runner").set({ lastSeen: ServerValue.TIMESTAMP, projects: listProjects() });
  setInterval(heartbeat, HEARTBEAT_MS);
  setInterval(watchOrca, ORCA_POLL_MS);
  setInterval(() => db.ref("runner/projects").set(listProjects()).catch(() => {}), 10 * 60 * 1000);

  db.ref("tasks").on("value", (s) => {
    tasks = s.val() ?? {};
    pump();
  });
  log(`러너 시작 — ${DEV_DIR} (${listProjects().length}개 프로젝트)`);
}

process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
