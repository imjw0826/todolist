import { useState } from "react";
import { useAdmin } from "../store";
import { LockIcon, LockOpenIcon } from "./icons";

export function AdminLock() {
  const { isAdmin, user, signIn, logout } = useAdmin();
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleClick = async () => {
    setErr(null);
    setLoading(true);
    try {
      if (user) {
        await logout();
      } else {
        await signIn();
      }
    } catch {
      setErr("로그인하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  };

  const signedInButNotAdmin = !!user && !isAdmin;

  return (
    <div className={`admin-lock${isAdmin ? " is-admin" : ""}`}>
      <span className="badge" title={err ?? undefined}>
        <span className="badge-dot" />
        {isAdmin ? "관리자 모드" : signedInButNotAdmin ? "권한 없음" : "보기 모드"}
      </span>
      <button
        className={`btn btn-icon ${isAdmin ? "btn-primary" : "btn-ghost"}`}
        onClick={handleClick}
        disabled={loading}
        title={user ? "로그아웃" : "관리자 로그인 (Google)"}
        aria-label={user ? "로그아웃" : "관리자 로그인"}
      >
        {isAdmin ? <LockOpenIcon /> : <LockIcon />}
      </button>
    </div>
  );
}
