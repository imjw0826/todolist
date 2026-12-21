# todolist (AI 작업 큐)

## 1. 프로젝트 소개

바쁠 때 떠오른 개발 아이디어를 한 줄로 적어두면, AI가 해당 프로젝트 저장소를 읽고 계획을 미리 세워두는 리스트형 투두리스트입니다. 계획을 읽고 승인하면 AI가 별도 브랜치에서 실제로 작업하고, 결과를 검토해 승인하면 기본 브랜치에 반영됩니다.

```
아이디어 → AI 계획 → [승인] → AI 작업 → [검토·승인] → 반영(push)
              ↑ 다시 계획(피드백)        ↑ 수정 요청(피드백) / 반려
```

## 2. 기술 스택

- **프론트엔드:** React 18, TypeScript, Vite, Zustand, react-markdown
- **데이터:** Firebase Realtime Database (`/tasks`, `/runner`), Firebase Auth (Google)
- **러너:** Node.js + firebase-admin, Claude Code CLI (계획: `claude -p`), Orca (작업: worktree + Claude Code 터미널), launchd
- **배포:** GitHub Pages (GitHub Actions)

## 3. 이용 방법

**웹사이트:** https://imjw0826.github.io/todolist/ (관리자 Google 계정으로 로그인해야 보입니다)

- 위 입력창에 글자를 치면 목록이 검색되고, Enter를 누르면 새 아이디어로 저장됩니다. 예: `총무 프로젝트에 번역 기능 추가`
- 러너가 아이디어를 보고 `~/dev` 안의 어느 프로젝트인지 고른 뒤(틀리면 상세에서 바꿀 수 있음), 그 저장소를 읽고 계획을 씁니다. 코드는 건드리지 않습니다.
- **승인 대기**에서 계획을 읽고 `승인하고 작업 시작`을 누르면, 러너가 맥의 Orca에 `todo-<id>` 워크스페이스(별도 worktree, `todo/<id>` 브랜치)를 만들고 그 안 터미널에서 Claude Code를 대화형으로 엽니다. 작업 과정을 Orca에서 보면서 직접 끼어들 수 있고, Claude의 차례가 끝나면 러너가 커밋하고 검토로 넘깁니다. 평소 작업 폴더는 건드리지 않습니다.
- **검토** 탭에서 요약과 diff를 보고 `승인하고 반영`을 누르면 기본 브랜치에 rebase 후 push됩니다. `수정 요청`은 같은 Orca 워크스페이스에 Claude Code를 새로 열어 이어서 고치고, `반려`는 브랜치를 버립니다.
- 오른쪽 위 배지로 러너가 켜져 있는지 보입니다. 러너가 꺼져 있으면 작업은 대기했다가 켜지면 이어집니다.

### 러너 설치 (맥)

러너는 맥에서 돌면서 Firebase를 감시합니다. 계획은 `claude -p`로, 작업·수정은 Orca로 합니다. Claude Code에 로그인되어 있고 Orca 앱이 켜져 있어야 합니다.

```bash
# 1) Firebase 콘솔 → 프로젝트 설정 → 서비스 계정 → 새 비공개 키 생성
mkdir -p ~/.config/todolist-runner
mv ~/Downloads/<키파일>.json ~/.config/todolist-runner/service-account.json

# 2) 설치하고 한 번 직접 실행해 보기 (DB 주소는 frontend/.env.local 에서 읽음, 없으면 TODO_DATABASE_URL)
cd runner && npm install
npm start

# 3) 로그인할 때마다 자동 실행 (launchd)
./install.sh          # 로그: tail -f ~/Library/Logs/todolist-runner.log
./uninstall.sh        # 제거
```

환경변수(선택): `TODO_DEV_DIR`(기본 `~/dev`), `TODO_SERVICE_ACCOUNT`, `TODO_DATABASE_URL`, `TODO_CLAUDE_BIN`, `TODO_ORCA_BIN`.

### 직접 띄우기

```bash
cd frontend
cp .env.example .env.local   # Firebase 설정값과 관리자 uid
# database.rules.json 의 uid를 바꾼 뒤: firebase deploy --only database
npm install
npm run dev                  # http://localhost:5173/todolist/
```

## 4. 최근 업데이트

2026-12-21 — 마인드맵을 걷어내고, 아이디어 → AI 계획 → 승인 → 작업 → 검토 → 반영 흐름의 리스트형 작업 큐로 새로 만들었습니다. Jev와 Vercel 중계 서버는 삭제했습니다.
