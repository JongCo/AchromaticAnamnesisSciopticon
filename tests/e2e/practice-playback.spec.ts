import { expect, test } from "@playwright/test";
import { DEFAULT_SETTINGS, START_LEAD_IN_SEC } from "../../src/constants";
import { PlaybackEngine } from "../../src/engine/playbackEngine";
import type { AudioEngine } from "../../src/services/audioEngine";
import type { ParsedMidi } from "../../src/types";

test("practice waits for selected notes or plays every part with the guide sound", () => {
  const soundedNotes: { midi: number; source: string }[] = [];
  const audio = {
    noteOn: (_id: string, midi: number, _velocity: number, source: string) => { soundedNotes.push({ midi, source }); },
    noteOff: () => {},
    stopAll: () => {},
    setPreset: () => {},
    setPerformanceVolume: () => {},
    setGuideSound: () => {},
    setReverb: () => {},
  };
  const settings = {
    ...DEFAULT_SETTINGS,
    mode: "practice" as const,
    selectedTrackIds: ["lead"],
    userKeyRange: { minMidi: 50, maxMidi: 80 },
  };
  const notes = [["lead", 60], ["accompaniment", 40]] as const;
  const midi: ParsedMidi = {
    name: "Duet",
    tracks: notes.map(([trackId]) => ({ id: trackId, name: trackId, noteCount: 1 })),
    notes: notes.map(([trackId, pitch]) => ({
      id: trackId,
      trackId,
      trackName: trackId,
      midi: pitch,
      velocity: 1,
      startTick: 0,
      endTick: 960,
      startSec: 0,
      endSec: 1,
      durationSec: 1,
    })),
    durationSec: 1,
    ppq: 480,
    tempos: [{ ticks: 0, bpm: 120, time: 0 }],
  };
  const engine = new PlaybackEngine(settings, audio as unknown as AudioEngine);
  const startMs = START_LEAD_IN_SEC * 1000;
  engine.setMidi(midi);
  engine.play();
  engine.tick(0);
  engine.tick(startMs + 100);
  expect(engine.getSnapshot().timeSec).toBe(0);
  expect(engine.getSnapshot().waitGroup.pending).toEqual([60]);
  expect(soundedNotes).toEqual([{ midi: 40, source: "performance" }]);

  soundedNotes.length = 0;
  engine.setSettings({ ...settings, practicePlayback: "guide" });
  engine.tick(startMs + 200);
  expect(engine.getSnapshot().timeSec).toBeCloseTo(0.1);
  expect(engine.getSnapshot().waitGroup.pending).toEqual([]);
  const guideNotes = [{ midi: 60, source: "guide" }, { midi: 40, source: "guide" }];
  expect(soundedNotes).toEqual(guideNotes);

  soundedNotes.length = 0;
  engine.pause();
  engine.play();
  engine.tick(startMs + 300);
  expect(soundedNotes).toEqual(guideNotes);

  engine.tick(startMs + 1300);
  expect(engine.getSnapshot().timeSec).toBe(midi.durationSec);
  expect(engine.getSnapshot().isPlaying).toBe(false);
  engine.play();
  expect(engine.getSnapshot().timeSec).toBe(-START_LEAD_IN_SEC);
});
