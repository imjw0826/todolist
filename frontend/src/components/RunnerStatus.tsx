import { useEffect, useState } from "react";
import { relativeTime, runnerOnline } from "../lib/status";
import { useData } from "../store";

/** Small pill showing whether the runner on the Mac is alive. */
export function RunnerStatus() {
  const runner = useData((s) => s.runner);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const online = runnerOnline(runner, now);
  const title = runner
    ? `마지막 신호: ${relativeTime(runner.lastSeen, now)}`
    : "러너가 아직 한 번도 연결되지 않았어요";

  return (
    <span className={`badge runner-badge${online ? " is-online" : ""}`} title={title}>
      <span className="badge-dot" />
      {online ? (runner?.current ? "러너 작업 중" : "러너 대기 중") : "러너 꺼짐"}
    </span>
  );
}
