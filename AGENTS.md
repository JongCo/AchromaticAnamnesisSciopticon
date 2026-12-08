# AGENTS.md

MIDI 피아노 연습 앱 (Vite + React 19 + TypeScript + Canvas 2D + Electron).
반음이 같은 폭의 isomorphic 키로 표시되고, Web MIDI 입력으로 낙하 노트를 따라 치는 앱이다.

## 먼저 읽을 것

- **`CODE_INDEX.md`** — 전체 코드 색인. 파일별 클래스/메서드 역할, 데이터 흐름, 판정 상태 머신, "수정 위치 빠른 참조표", 중복 패턴이 들어 있다. **소스를 광범위하게 읽기 전에 이 파일부터 참조할 것.**
- `README.md` — 사용자 관점 기능 요약과 실행 방법.

## 명령어

```bash
npm run dev            # Vite 개발 서버
npm run desktop:dev    # Electron + Vite 동시 실행
npm run build          # tsc -b && vite build (worklet 복사 포함)
npm run test:e2e       # Playwright E2E (vite dev server 전제)
npm run desktop:dist   # Electron 패키징 (AppImage/NSIS)
```

## 구조 요약 (상세는 CODE_INDEX.md)

- `src/App.tsx` — 앱 상태 허브. settings/midi/library/view 소유
- `src/engine/playbackEngine.ts` — 핵심 시뮬레이션(시간·판정·자동연주·AB반복). **React에 의존하지 말 것** (단위 테스트가 `tests/e2e/practice-playback.spec.ts`에서 가짜 AudioEngine으로 검증)
- `src/services/` — audioEngine(spessasynth+리버브), midiParser, midiLibrary(IndexedDB), midiDrop
- `src/canvas/renderPianoRoll.ts` — 순수 렌더 함수. 상태를 갖지 말 것
- `src/components/` — PianoRollCanvas(rAF 루프), ControlPanel(설정 패널)
- `electron/` — 데스크톱 셸 (MIDI 권한, SoundFont IPC)

## 컨벤션

- UI 문구는 **한국어**, 코드 심볼은 영어.
- 설정 추가 시: `types.ts`(AppSettings) → `constants.ts`(DEFAULT_SETTINGS) → `utils/storage.ts`(merge/마이그레이션) → `ControlPanel.tsx`(UI) 순으로 연결.
- 사운드 프리셋 값은 `SOUND_PRESETS[].name` 문자열 사용 (soundFontId 아님).
- 저장소: 설정은 localStorage, MIDI 라이브러리는 IndexedDB (`src/utils/storage.ts`, `src/services/midiLibrary.ts`).
- 렌더 루프는 `PianoRollCanvas`의 rAF 한 곳: `engine.tick` → `renderPianoRoll` → snapshot. UI state 반영은 `App.refreshSnapshot`(125ms 쓰로틀) 경유.
