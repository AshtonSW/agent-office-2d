<p align="center">
  <img src="docs/media/demo.gif" alt="코딩 세션 하나하나가 캐릭터인 작은 아이소메트릭 사무실. 책상에서 타자 치는 캐릭터, 물음표 말풍선을 띄운 캐릭터, 소파에서 조는 캐릭터" width="800">
</p>

<h1 align="center">agent office</h1>

<p align="center">
  내 PC의 AI 코딩 세션들을 아이소메트릭 미니어처 사무실 속 작은 동료로 보여 줍니다.<br>
  Claude Code(터미널 <b>그리고</b> VS Code 패널)와 Codex를 한 화면에서.
</p>

<p align="center"><a href="README.md">English</a></p>

> 임시 이름입니다. 최종 프로젝트 이름은 아직 정하지 않았습니다.

## 왜 만들었나

세션을 여러 개 띄워 두면 늘 같은 질문이 생깁니다. **지금 나를 기다리는 건 어느 세션이지?**
agent office는 이 질문에 한눈에 답합니다. 타자를 치면 작업 중, 모니터가 노랗고 `?` 말풍선이 뜨면
사람이 봐야 하는 세션, 소파에서 졸고 있으면 한동안 쉬고 있는 세션입니다.

## 기능

- **아이소메트릭 디오라마 사무실**: 전부 코드로 그린 벡터 도형이라 확대해도 선명합니다
- **Claude Code 전 화면 지원**: 터미널 세션과 VS Code 패널 세션을 함께 표시
- **Claude Code + Codex**를 한 사무실에 (Codex 상태는 *추정*으로 표시)
- **상태가 행동으로**: 문으로 출근, 책상에서 타자, `?` 말풍선, 커피 머신·창가로 산책, 30분 넘게 쉬면 소파에서 졸기, 세션이 끝나면 손 흔들고 퇴근
- **"나를 기다리는 세션" 목록**과 층별 배지로 대기 세션을 놓치지 않게
- **상세 창**: 이름·상태·마지막 변화 시각·작업 폴더·브랜치·최근 활동 타임라인
- **검색·필터**(Claude / Codex, 상태별), 프로젝트가 많으면 **층**으로 나눔
- **실제 시각에 따른 하늘**: 낮·노을·밤
- **한국어/영어**, 키보드 조작, 동작 줄이기, 390px 휴대폰 화면 지원
- **처음부터 비공개 설계**: 읽기 전용, `127.0.0.1`에만 연결, 런타임 의존성 0개, 외부 전송 없음

| 낮 | 노을 | 밤 |
|---|---|---|
| ![낮의 사무실](docs/media/office-day.png) | ![노을 진 사무실](docs/media/office-sunset.png) | ![밤의 사무실](docs/media/office-night.png) |

| 대기 중인 세션 | 상세 창 | 휴대폰 (390px) |
|---|---|---|
| ![물음표 말풍선을 띄운 세션과 "나를 기다리는 세션" 목록](docs/media/waiting.png) | ![상태·폴더·브랜치·최근 활동을 보여 주는 상세 창](docs/media/detail-panel.png) | ![390px 휴대폰 화면의 사무실](docs/media/mobile-390.png) |

## 빠른 시작

**Node.js 22 이상**이 필요합니다. 설치 단계도, 의존성도 없습니다.

```bash
git clone https://github.com/AshtonSW/agent-office-2d.git && cd agent-office-2d
npm start          # 실제 세션 → http://127.0.0.1:4777
npm run demo       # 합성 데이터 (디스크에서 아무것도 읽지 않음)
```

옵션: `--port <n>`, `--open`, `--demo-count <n>`, `--codex-window <분>`.

`npx` 한 줄 설치와 Claude Code 플러그인 배포는 계획 중입니다([로드맵](docs/roadmap.md)).

## 키보드

| 키 | 동작 |
|---|---|
| `N` / `P` | 다음 / 이전 캐릭터 |
| `W` | 나를 기다리는 다음 세션으로 |
| `Enter` / `Esc` | 상세 열기 / 닫기 |
| 방향키, `+` `−`, `0` | 이동, 확대·축소, 맞추기 |
| `PgUp` `PgDn`, `1`–`9` | 층 이동 |
| `/` | 검색 |
| `?` | 도움말 |

## 읽는 데이터

| 도구 | 파일 | 비고 |
|---|---|---|
| Claude Code | `~/.claude/sessions/<pid>.json`, `~/.claude/projects/…/<세션>.jsonl`의 끝부분 | 살아 있는 세션만 (PID 확인) |
| Codex | `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl`, `~/.codex/session_index.jsonl` | 실시간 상태 파일이 없어 마지막 기록으로 상태를 추정 |

이 형식들은 공식 문서가 없고 바뀔 수 있습니다. [docs/data-sources.md](docs/data-sources.md)를 보세요.
`npm run probe`는 로컬 파일의 *구조*(키 이름과 타입)만 출력하므로 형식이 바뀌었을 때 확인에 씁니다.

## 개인정보와 안전

- `~/.claude`, `~/.codex`에는 절대 쓰지 않습니다. 파일은 읽기 전용으로만 엽니다.
- 비밀값처럼 보이는 파일(`*.key`, `auth.json`, `*token*` 등)은 열지 않습니다.
- 계정 식별값은 읽는 단계에서 버려 브라우저로 가지 않습니다.
- 대화 내용은 짧게 자르고, 비밀값처럼 보이는 문자열은 가립니다.
- 서버는 `127.0.0.1`에서만 듣고, 다른 `Host` 헤더를 거부하며, 엄격한 CSP를 쓰고, 외부로 요청을 보내지 않습니다.

## 개발

```bash
npm test                       # 단위 시험 (node:test)
node scripts/capture.mjs       # 브라우저 확인 + README 이미지 (개발용 Playwright 필요)
```

작업 규칙: [AGENTS.md](AGENTS.md) · 목표와 품질 기준: [docs/vision.md](docs/vision.md) ·
디자인: [docs/design.md](docs/design.md) · 2단계(세션에 지시 보내기) 조사: [docs/phase2-messaging.md](docs/phase2-messaging.md)

## 상태

1단계(보기 전용) 동작. Codex는 macOS 실제 파일 구조로, 화면은 Linux 헤드리스 Chromium으로 확인했습니다.
미검증: 실제 PC의 Claude Code 파일 구조, Linux·Windows 경로, 실제 GPU에서 60fps.

## 라이선스

[MIT](LICENSE)
