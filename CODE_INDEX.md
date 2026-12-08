# 코드 색인 (Code Index)

이 문서는 AI 에이전트와 개발자가 **전체 소스를 읽지 않고도 목적 코드를 찾고 역할·데이터 흐름을 파악**하기 위한 색인이다.
줄 수는 대략치이며, 코드 수정 시 갱신하는 것을 권장한다. 심볼 이름은 그대로 두었다.

## 디렉토리 지도

```text
├── electron/
│   ├── main.cjs                      Electron 메인: 창 생성, MIDI 권한, SoundFont IPC
│   └── preload.cjs                  window.electronAudio.readBundledSoundFont 노출
├── scripts/
│   └── copy-spessasynth-worklet.mjs spessasynth_lib worklet을 public/으로 복사 (predev/prebuild에서 실행)
├── public/
│   ├── soundfonts/
│   │   ├── MuseScore_General.sf3    내장 SoundFont
│   │   ├── MuseScore_General_Readme.md
│   │   └── MuseScore_General_License.md
│   └── spessasynth_processor.min.js (스크립트가 생성, gitignore 대상)
├── src/
│   ├── main.tsx                     엔트리: ReactDOM.createRoot(<App/>)
│   ├── App.tsx                     앱 상태 허브(약 970줄) — 아래 파일별 상세 참고
│   ├── types.ts                    공용 타입 (전부 export type)
│   ├── constants.ts                상수 + GM 128 프리셋 + DEFAULT_SETTINGS
│   ├── styles.css                 전역 스타일 (약 1110줄)
│   ├── engine/
│   │   └── playbackEngine.ts      핵심 시뮬레이션: 시간, 판정, 자동연주, AB반복
│   ├── services/
│   │   ├── audioEngine.ts         AudioContext + spessasynth synth + 리버브
│   │   ├── midiParser.ts          @tonejs/midi → ParsedMidi 변환
│   │   ├── midiLibrary.ts         IndexedDB 기반 MIDI 라이브러리 CRUD
│   │   └── midiDrop.ts            DataTransfer(드롭) → File[]/폴더 수집
│   ├── components/
│   │   ├── ControlPanel.tsx       연주 화면의 설정 사이드 패널
│   │   └── PianoRollCanvas.tsx    canvas 마운트 + requestAnimationFrame 루프
│   ├── canvas/
│   │   └── renderPianoRoll.ts     순수 렌더 함수 (그리기만, 상태 없음)
│   ├── hooks/
│   │   └── useMidiInput.ts       Web MIDI 장치 탐색/메시지 훅
│   └── utils/
│       ├── colors.ts             HSV↔HEX 변환, 트랙별 노트 색상 계산
│       ├── music.ts              음이름/시간 포맷/박자 길이 등 음악 유틸
│       └── storage.ts            AppSettings ↔ localStorage
└── tests/
    └── e2e/
        ├── app-flow.spec.ts           선택 화면·라이브러리·색상·Space 재생 E2E
        └── practice-playback.spec.ts  PlaybackEngine 단위 테스트(가짜 AudioEngine 주입)
```

## 데이터 흐름 (핵심 경로)

```text
[시작]
 main.tsx → App → loadSettings() (localStorage)
              └ loadMidiLibrary() (IndexedDB)

[MIDI 선택 화면] (App.tsx > MidiSelectionScreen)
 파일/폴더 드롭·업로드
   → readMidiDrop()          services/midiDrop.ts
   → importMidiLibraryFiles() services/midiLibrary.ts  (IndexedDB에 바이트 저장)
 파일 클릭
   → loadMidiLibraryFile() → File → parseMidiFile() → ParsedMidi

[연주 화면] (view === "perform")
 PianoRollCanvas.tsx
   rAF 루프: engine.tick(now) → renderPianoRoll(...) → onSnapshot(refreshSnapshot)
   ※ tick/render/snapshot이 한 프레임 안에서 이어지는 유일한 루프 지점

[MIDI 입력]
 useMidiInput.ts (Web MIDI → MidiNoteMessage)
   → App.handleMidiMessage()
   → engine.handleMidiMessage()   판정 + user voice push/pop
   → audio.noteOn/noteOff()      spessasynth worklet

[오디오]
 AudioEngine.prepare() → AudioContext + WorkletSynthesizer
   SoundFont: window.electronAudio(Electron) 또는 fetch(public/soundfonts/...)
   채널: SYNTH_CHANNEL=0(연주음), GUIDE_CHANNEL=1(가이드음)
   리버브: input → dryGain / convolver → damp → wet → destination
```

## 파일별 상세 색인

### src/App.tsx (약 970줄)

앱 최상위 상태 허브. `App`과 함께 화면별 컴포넌트가 한 파일에 공존한다.

| 심볼 | 종류 | 역할 |
|---|---|---|
| `App` (default export) | 컴포넌트 | settings/midi/library/view/score 등 전체 상태 소유. `view === "select"`이면 `MidiSelectionScreen`, 아니면 ControlPanel+stage 렌더 |
| `MidiSelectionScreen` | 컴포넌트 | MIDI 선택 화면: 폴더/파일 목록(정렬: 이름순/추가순/난이도순 — `midiLibrarySort` state), 드롭 Import, 이름·난이도 편집, 모드(Game/Practice) 선택 |
| `DifficultyEditor` | 컴포넌트 | 20단계 막대형 난이도 편집기 (`DIFFICULTY_LEVELS = 1..20`) |
| `SoundFontStatusModal` | 컴포넌트 | SoundFont 로딩/오류 모달 |
| `formatBytes` | 함수 | 바이트 → KB/MB 표시 |

주요 callbacks (App 내부):

| callback | 역할 |
|---|---|
| `prepareSoundFont` | `audio.prepare()` 1회 초기화 + 상태 모달 제어 |
| `refreshLibrary` | 라이브러리 재조회 + 선택 folder/file id 유지·정정 |
| `handleMidiMessage` | 캘리브레이션 단계 처리 후 `engine.handleMidiMessage` 위임 |
| `refreshSnapshot` | 엔진 스냅샷 → React state (125ms 쓰로틀, `force`로 우회) |
| `selectMidiFile` | 파싱 결과를 state에 반영, 모든 트랙 선택 |
| `handleLibraryFileSelect` | 저장된 File 로드 → selectMidiFile |
| `handleImportLibraryFiles` | 드롭/업로드 → import → refresh → 첫 파일 자동 선택 |
| `handleCreateFolder` / `handleDifficultyChange` / `handleDisplayNameChange` / `handleMoveLibraryFile` / `handleDeleteLibraryFile` | 라이브러리 CRUD wrappers |
| `enterMidiPerformance` / `enterFreePerformance` | view 전환 + 엔진 stop/seek + SoundFont 준비 |
| `togglePlayback` | play/pause 토글. `pendingPlaybackRef(Symbol)`로 SoundFont 대기 중 경쟁 방지 |
| `updateTrackNoteColor` | `settings.trackNoteColors[fileId][trackId]` 부분 갱신 |

Space 키 재생 토글: `useEffect`의 `handleKeyDown` — perform view + MIDI 모드에서만, 버튼/input 포커스 시 무시.

### src/types.ts

| 타입 | 용도 |
|---|---|
| `ParsedNote` / `TrackInfo` / `TempoEvent` / `ParsedMidi` | midiParser 산출물 |
| `MidiLibraryFolder` / `MidiLibraryFile` / `MidiLibraryState` | IndexedDB 라이브러리 |
| `AppSettings` | 모든 사용자 설정(단일 객체). `DEFAULT_SETTINGS`(constants.ts)와 1:1 대응 |
| `MidiNoteMessage` | Web MIDI 메시지 (velocity 0..1, `receivedAtMs`) |
| `JudgeState` | 노트 판정 상태 (아래 "판정 상태 머신") |
| `ScoreState` | hits/misses/early/late |
| `PracticeWaitGroup` | 연습모드 대기 그룹 (startTick, pending, completed) |
| `NoteColors` / `KeyboardColors` / `ReverbSettings` / `GuideSoundSettings` | 색상·오디오 부분 설정 |
| `NoteNameMode` / `PracticeMode` / `UserKeyRange` / `AbLoopSettings` / `MidiInputDevice` / `ViewRange` | misc |

### src/constants.ts

| 심볼 | 값/용도 |
|---|---|
| `PIANO_MIN_MIDI`/`PIANO_MAX_MIDI` | 21/108 — 캔버스·키보드 전체 범위 |
| `KEYBOARD_HEIGHT` | 116 — 캔버스 하단 키보드 높이 |
| `JUDGEMENT_LINE_OFFSET` | 14 — 판정선 위치 오프셋 |
| `START_LEAD_IN_SEC` | 3 — 재생 시작 전 카운트인(음) 시간 |
| `MIN_HOLD_RATIO` / `MIN_HOLD_SEC` | 0.55 / 0.18 — 최소 홀딩 판정 (engine의 `failed-after-hit` 계산에 사용) |
| `SETTINGS_STORAGE_KEY` | localStorage 키 |
| `PLAYBACK_SPEEDS` | [0.5 … 2] 재생 배속 목록 |
| `AB_REST_BEATS` | [2 … 8] AB반복 휴박 목록 |
| `SOUND_PRESETS` | GM 128 `{name, soundFontId}` — preset 이름은 `name`을 value로 사용 |
| `DEFAULT_SETTINGS` | AppSettings 기본값 |

### src/engine/playbackEngine.ts — `PlaybackEngine` 클래스

**이 앱의 두뇌.** React 밖의 순수 클래스(가짜 AudioEngine으로 단위 테스트 가능). 캔버스의 rAF 루프가 매 프레임 `tick()`을 호출한다.

| 메서드 | 역할 |
|---|---|
| `setSettings` | 설정 반영. guide↔wait 전환 시 `resetJudgement` + `audio.stopAll` |
| `setMidi` | MIDI 교체 + seek(0) + resetJudgement |
| `getSnapshot` | `{timeSec, isPlaying, score, pressedNotes, waitGroup, noteRuntime}` 복사본 — 렌더/UI가 소비하는 유일한 상태 창구 |
| `isManualNote` | **직접 연주 판정 기준**: game/practice-wait에서 `selectedTrackIds`에 포함 && `userKeyRange` 안. guide 연습에선 항상 false |
| `play` / `pause` / `stop` | 재생 제어. play는 timeSec 0일 때 `-START_LEAD_IN_SEC`부터 |
| `seek` | 시간 이동 + 판정 리셋 |
| `tick(frameMs)` | 매 프레임: delta×playbackSpeed 누적 → practice면 `advancePractice`, game이면 `updateGameJudgement` → `updateAutoPlayback` → `handleAbLoop` |
| `handleMidiMessage` | 입력 시점 = `timeSec + inputOffsetMs/1000`. note-on은 user voice stack push + game/practice 판정, note-off는 pop + 판정/그룹 진행 |

private 판정 internals:

| 메서드 | 역할 |
|---|---|
| `isGuidePractice` (getter) | `mode==="practice" && practicePlayback==="guide"` |
| `resetJudgement` / `runtime(note)` | note별 `NoteRuntime` 초기화·lazy 생성 |
| `handleGameNoteOn` | 판정(window/offset) 내 최근접 pending 노트 → `held-correct` + hit/early/late 집계. 없으면 `missed-but-held` 복구 |
| `handleGameNoteOff` | 홀딩 시간 ≥ `min(duration*0.55, max(0.18, duration*0.25))`이면 `completed`, 못 채우면 `failed-after-hit`(+miss) |
| `updateGameJudgement` | 타임아웃 miss 처리(`pending`→`missed`/`missed-but-held`), endSec 도달 시 `completed` |
| `advancePractice` | 다음 manual 노트 startSec까지 시간을 **정지**시키고 waitGroup을 열다 (chord 그룹 단위) |
| `handlePracticeNoteOn` / `updatePracticeWaitGroupProgress` / `openEarlyPracticeGroup` / `getPracticeGroup` / `getCurrentPracticeGroup` / `uniquePracticeGroup` | wait-group 입력 수집. pressedNotes 집합으로 pending/completed 분할 |
| `updateAutoPlayback` | manual이 아닌 노트를 `auto-${note.id}` voice로 자동 연주 (guide면 channel 1) |
| `handleAbLoop` | timeSec ≥ B면 seek(A) + `restUntilMs` (박자×restBeats 휴지) |
| `countMiss` | miss 1회 중복 방지 (`missCounted` 플래그) |
| `getDisplayMinMax` | 항상 21..108 |

### src/services/audioEngine.ts — `AudioEngine` 클래스

| 메서드 | 역할 |
|---|---|
| `prepare` / `ensureStarted` | AudioContext+synth+SoundFont 1회 초기화(`initialization` 캐시), resume |
| `isReady` | synth 존재 여부 |
| `noteOn` / `noteOff` / `trigger` | voice Map 기반 발성. source "guide"면 GUIDE_CHANNEL+velocity 90 고정 |
| `stopAll` | 모든 voice 타임아웃 정리 + synth.stopAll |
| `setPreset` / `setPerformanceVolume` / `setGuideSound` / `setReverb` | 설정 반영 (channel 0/1 각각) |

helpers (파일 내 private): `initialize` → `createReverbGraph`(dry/wet/convolver/lowpass damp) → `createReverbImpulse`(노이즈+지수 envelope), `scheduleImpulseUpdate`(decay 변경 80ms debounce), `applyPreset`(이름→GM index), `loadBundledSoundFont`(Electron IPC 우선, 없으면 fetch), `assetUrl`, `clamp`.

### src/services/midiParser.ts

`parseMidiFile(file)`: @tonejs/midi로 파싱 → `ParsedMidi` {tracks(`track-${i}`), notes(`...-note-${i}`), startSec/endSec, tempos(없으면 120bpm)}. notes는 startSec 오름차순 정렬.

### src/services/midiLibrary.ts — IndexedDB 라이브러리

DB: `achromatic-anamnesis-sciopticon-midi-library`, stores: `folders`/`files`(folderId index). 기본 폴더 `default-library`("Library").

| export | 역할 |
|---|---|
| `loadMidiLibrary` | 전체 조회 (파일 `data` 바이트 제외, displayName/difficulty normalize) |
| `createMidiLibraryFolder` | 폴더 추가 |
| `importMidiLibraryFiles` | 파일+폴더 드롭 import (폴더 drop은 같은 이름 폴더 생성) |
| `loadMidiLibraryFile` | 저장된 ArrayBuffer → `File` 재조성 |
| `updateMidiLibraryFileDifficulty` / `updateMidiLibraryFileDisplayName` / `moveMidiLibraryFile` / `deleteMidiLibraryFile` | 단건 수정/이동/삭제 |

helpers: `openLibraryDb`, `ensureDefaultFolder`, `readAll/getValue/putValue/deleteValue`(IDB Promise wrapper), `isMidiFile`, `normalizeDifficulty`(1..20), `normalizeDisplayName`, `createId`(crypto.randomUUID).

### src/services/midiDrop.ts

`readMidiDrop(dataTransfer)`: 드롭 items에서 폴더(`webkitGetAsEntry`)와 파일을 수집, 폴더는 재귀 평탄화(`readDirectoryFiles`). **drop 이벤트 중에만 유효**한 API이므로 App의 drop 핸들러에서 즉시 호출돼야 함.

### src/components/PianoRollCanvas.tsx

canvas 요소 + DPR 대응 resize(ResizeObserver) + rAF 루프. 루프 본체: `engine.tick(now)` → `renderPianoRoll({...snapshot})` → `onSnapshot()`(=App.refreshSnapshot). `baseRange = autoViewRange(userKeyRange)`(±3음 여유).

### src/canvas/renderPianoRoll.ts — 순수 렌더

| 함수 | 역할 |
|---|---|
| `renderPianoRoll` (export) | 배경 → `drawGrid` → `drawNotes` → `drawJudgementLine` → `drawKeyboard` 순서 합성 |
| `expandedRange` | zoom/pan 기반 표시 범위 (최소 12음, 21..108 클램프) |
| `drawGrid` | 음별-column 배경, pressed 하이라이트, C/F# 기준선, 72px 수평 눈금 |
| `drawNotes` | 낙하 노트. 이동시간 = `6/scrollSpeed`초, manual 여부로 stroke 구분 |
| `noteColor` | 상태별 색: miss류 `#686f7c`, 범위 밖 `#363b46`, hit/pressed는 `feedbackColor` |
| `drawKeyboard` | isomorphic 키(짝수음 lightKey/홀수 darkKey), 음이름 라벨(showNoteNames) |
| `isC`/`isFSharp`/`keyDividerColor`/`roundRect`/`contrastTextColor`/`feedbackColor` | 렌더 helpers |

### src/components/ControlPanel.tsx

연주 화면 우측(aside) 설정 패널. props로 App이 모든 콜백 주입.

| 심볼 | 역할 |
|---|---|
| `ControlPanel` (export) | 섹션: 파일/뒤로 · transport(play/stop/rewind/seek) · 연습방식(wait/guide + 가이드 음색·볼륨) · 점수 metrics · 오디오(음색/볼륨/reverb) · MIDI입력(장치/건반범위/캘리브레이션) · 트랙(선택+노트색상) · 재생및화면(배속/scroll/음표이름/zoom/pan/건반색상) · 판정(offset/window) · AB반복 |
| `CollapsibleSection` | `<details>` 기반 접기 섹션 |
| `RangeControl` | 라벨+값 표시 range slider (displayValue 커스텀) |
| `HsvColorPicker` | H/S/V 슬라이더 색상 편집기 (hex 왕복 변환 주의) |
| `SoundPresetSelect` | GM 128 프리셋 select |
| `pickerHsv` | hex → 반올림 HSV |

색상 편집 상태: `activeColorTarget`(건반), `trackColorEditor`(트랙별) — 로컬 state.

### src/hooks/useMidiInput.ts

`useMidiInput({selectedInputId, onMessage})` → `{supported, devices, error}`.
- `requestMIDIAccess` + `statechange` + 1.5s 폴링으로 장치 목록 갱신(`refreshDevices`, signature 비교로 불필요 setState 방지)
- 선택 장치의 `onmidimessage`: 0x90(velocity>0)=noteon, 0x80/0x90-v0=noteoff로 변환
- `messageRef`로 최신 onMessage 참조 유지 (stale closure 방지)

### src/utils/colors.ts

| export | 역할 |
|---|---|
| `resolveTrackNoteColors(tracks, fallback, overrides)` | 노트 트랙이 2개 이상이면 golden-angle(137.508°) Hue 분산 자동 배색, `settings.trackNoteColors[fileId]` override 병합 → `ReadonlyMap<trackId, NoteColors>` |
| `hexToHsv` / `hsvToHex` / `HsvColor` | 색상 변환 (HsvColor의 s/v는 0..100) |

### src/utils/music.ts

`clamp`, `isInsideRange(midi, range)`, `midiToPitch`(C..B), `midiToPitchOctave`(C4 등), `midiToFrequency`, `formatSeconds`(m:ss.s), `autoViewRange`(range±3), `beatLengthAtTime`(tempo map 기준 박자 길이 — AB rest 계산에 사용).

### src/utils/storage.ts

`loadSettings`: localStorage JSON + DEFAULT_SETTINGS deep merge + 레거시 매핑(`LEGACY_SOUND_PRESETS`: Piano→Acoustic Grand Piano 등, practicePlayback "auto"→"guide" 마이그레이션). `saveSettings`: JSON.stringify 저장.

### electron/

| 파일 | 역할 |
|---|---|
| `main.cjs` | `--dev-server=` 인자로 Vite dev URL 로드 (아니면 dist/index.html). MIDI 권한 handler(trusted origin만), `soundfont:read-bundled` IPC(파일 기반 읽기), 외부 링크는 shell.openExternal, sandbox/contextIsolation |
| `preload.cjs` | `window.electronAudio.readBundledSoundFont` expose |

audioEngine의 `loadBundledSoundFont`는 이 IPC가 있으면 우선 사용 → Electron 패키징 시 fetch 불필요.

### scripts/copy-spessasynth-worklet.mjs

`node_modules/spessasynth_lib/dist/spessasynth_processor.min.js` → `public/`. `predev`/`prebuild`에서 자동 실행. worklet 경로 상수는 `audioEngine.ts`의 `WORKLET_PATH`.

### tests/e2e/

| spec | 커버리지 |
|---|---|
| `app-flow.spec.ts` | 선택 화면→free play 진입, MIDI 업로드→practice/guide 전환, Space 재생, 트랙별 노트색상 편집+새로고침 유지, 드롭 import(파일/폴더), 라이브러리 이동·이름·난이도·삭제 확인, 리스트 독립 스크롤. tiny MIDI 바이트를 인라인 생성(`makeTinyMidiFile`, `makeTrackColorMidiFile`) |
| `practice-playback.spec.ts` | PlaybackEngine 단위 테스트: wait 그룹 대기의 timeSec 정지, guide 전환 시 전음 guide 발성, end 도달 정지, 재play 시 lead-in |

실행: `npm run test:e2e` (playwright.config.ts — vite dev server 전제).

## 도메인 개념 치트시트

### 연주 모드 3종

| 모드 | 조건 | 시간 진행 | 입력 |
|---|---|---|---|
| **Game** | `mode==="game"` | 계속 흐름 | manual 노트 판정 (window 내 hit) |
| **Practice·입력대기** | `mode==="practice" && practicePlayback==="wait"` | 다음 chord group까지 **정지** | 그룹의 모든 음을 눌러야 진행 |
| **Practice·가이드** | `mode==="practice" && practicePlayback==="guide"` | 계속 흐름 | 판정 없음, 전음이 guide 채널로 자동 연주 |

manual 노트 = `isManualNote()` (선택 트랙 + userKeyRange). guide 연습에선 manual 없음.

### 판정 상태 머신 (`JudgeState`)

```text
pending ──(window 내 note-on)──→ held-correct ──(충분히 오래 홀딩)──→ completed
   │                                │└─(빠른 note-off)─→ failed-after-hit (+miss)
   │                                └─(endSec 도달)──→ completed
   └─(window overrun)──→ missed ──(누른 상태 유지)──→ missed-but-held ──(뗌)──→ missed
```

- miss는 `missCounted` 플래그로 1회만 집계
- early/late는 hit 시점과 `startSec + judgementOffsetMs` 비교로 집계

### 시간·오프셋 관계

- 입력 보정: `correctedTime = timeSec + inputOffsetMs/1000`
- 판정 기준: `judgeStart = note.startSec + judgementOffsetMs/1000`, window ±`judgementWindowMs/1000`
- 재생 배속은 `tick()`의 delta 곱셈, 스크롤 배속은 렌더의 `travelSec = 6/scrollSpeed` — 서로 독립

### 저장소 2종

| 저장소 | 키/이름 | 내용 |
|---|---|---|
| localStorage | `achromatic-anamnesis-sciopticon-settings` | AppSettings 전체 |
| IndexedDB | `achromatic-anamnesis-sciopticon-midi-library` | 라이브러리 폴더/파일(+바이트) |

트랙 노트색상 override는 `settings.trackNoteColors[libraryFileId][trackId]`에 들어간다 (파일 삭제 시 App이 cleanup).

## "여기서 고친다" 빠른 참조

| 하고 싶은 것 | 파일 |
|---|---|
| 판정 로직/창/홀딩 규칙 | `src/engine/playbackEngine.ts` (+`MIN_HOLD_*`, window는 settings) |
| 노트/키보드 렌더링, 낙하 속도 | `src/canvas/renderPianoRoll.ts` |
| 새 설정 항목 추가 | `types.ts` `AppSettings` → `constants.ts` `DEFAULT_SETTINGS` → `storage.ts` merge 확인 → `ControlPanel.tsx` UI |
| MIDI 입력 처리/장치 | `src/hooks/useMidiInput.ts` → `App.handleMidiMessage` → engine |
| 사운드/리버브/채널 | `src/services/audioEngine.ts` |
| 라이브러리 스키마/저장 | `src/services/midiLibrary.ts` |
| 트랙 색상 자동 분배 | `src/utils/colors.ts` `resolveTrackNoteColors` |
| 화면 레이아웃 스타일 | `src/styles.css` |
| Electron 창/권한/IPC | `electron/main.cjs` |
| E2E 추가 | `tests/e2e/` (MIDI 픽스처는 app-flow.spec.ts의 바이트 생성 헬퍼 재사용) |

## 공통 패턴 · 중복 후보

개발 시 참고할 반복 패턴 (중복 제거 여지):

1. **`clamp(value, min, max)`가 3곳에 중복 정의** — `utils/music.ts`(export), `utils/colors.ts`, `services/audioEngine.ts`(private). 신규 코드에서는 `utils/music`의 것을 재사용하는 것이 일관성 있음.
2. **midiLibrary 단건 수정 3형제** — `updateMidiLibraryFileDifficulty`/`DisplayName`/`move` 모두 "get → spread patch → put → data 제외 반환" 동일 골격. 범용 `patchMidiLibraryFile(fileId, patch)` 추출 여지.
3. **App의 라이브러리 상태 반영 보일러플레이트** — `handleDifficultyChange`/`handleDisplayNameChange`/`handleMoveLibraryFile`의 `setLibrary((current) => ...)` 패턴 동일.
4. **hex↔hsv 왕복** — `HsvColorPicker`는 value(hex)를 로컬 hsv state로 바꾸고 onChange로 hex 반환. 라벨 변경 감지용 `lastLabelRef`/`lastLocalHexRef` 패턴은 이 컴포넌트 전용 주의점.
5. **voice id 규약** — user: `input-${midi}-${receivedAtMs}-${rand}` (stack), auto: `auto-${note.id}`. 같은 midi에 다중 polyphony 시 stack FIFO로 대응 — noteOff 순서 의존.

## 컨벤션 메모

- UI 문구는 한국어, 코드 심볼은 영어.
- 상태는 App의 React state가 소유하고 engine/services는 class·함수 단위. engine은 React를 몰라야 테스트가 가능함 (`practice-playback.spec.ts`가 가짜 AudioEngine으로 증명).
- 렌더는 `renderPianoRoll`에 순수 함수로 격리, canvas 컴포넌트는 루프만 담당.
- snapshot은 125ms 쓰로틀(`refreshSnapshot`) — 즉시 반영이 필요하면 `force=true`.
- preset/음색 값은 `SOUND_PRESETS[].name` 문자열 그대로 사용 (soundFontId 아님).
- 노트 id는 `track-${i}-note-${j}` — 파싱 순서 의존이라 파일 재생성 시 안정적이지 않음.
