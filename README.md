# todolist (마인드맵 투두리스트)

## 1. 프로젝트 소개

할 일을 나무 모양 마인드맵으로 관리하는 투두리스트입니다. 진행 중인 프로젝트, 취미, 공부, 여행을 한 화면에서 왼쪽에서 오른쪽으로 뻗는 가지로 보고, 큰 목표 아래에 세부 할 일을 계층으로 정리하는 것이 목적입니다.

## 2. 기술 스택

- **프론트엔드:** React 18, TypeScript, Vite
- **시각화·모션:** D3 (hierarchy, zoom, shape), Framer Motion
- **상태 관리:** Zustand, TanStack Query
- **데이터 저장:** Firebase Realtime Database
- **AI 자동 분류:** TypeSafe AI Jev (Vercel 함수 중계 서버 `proxy/`)
- **배포:** GitHub Pages (GitHub Actions)

## 3. 이용 방법

**웹사이트:** https://imjw0826.github.io/todolist/

- 누구나 마인드맵을 볼 수 있습니다. 마우스 휠로 확대·축소, 드래그로 이동, 노드를 눌러 하위 항목을 펼치거나 접습니다.
- 편집은 자물쇠 버튼으로 관리자 Google 계정에 로그인해야 가능합니다. 쓰기 권한은 Realtime Database 규칙(`database.rules.json`)이 관리자 uid로 검사합니다. 관리자 모드에서는 노드에 추가·수정·삭제 버튼이 나타납니다.
- 관리자 모드에서 화면 위 입력창에 항목을 적고 Enter를 누르면 Jev가 알맞은 부모 노드를 골라 그 아래에 추가합니다. 처음 한 번 설정에서 TypeSafe API 키를 입력해야 하며, 키는 그 브라우저에만 저장됩니다.

자신의 마인드맵으로 쓰려면 Firebase 프로젝트를 만들어 연결합니다.

```bash
git clone https://github.com/imjw0826/todolist.git
cd todolist/frontend
cp .env.example .env.local   # Firebase 설정값과 관리자 uid 입력
# database.rules.json 의 uid를 바꾼 뒤: firebase deploy --only database
npm install
npm run dev    # http://localhost:5173
```

## 4. 최근 업데이트

2026-10-24
