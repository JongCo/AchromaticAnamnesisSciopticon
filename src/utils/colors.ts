import type { NoteColors, TrackInfo } from "../types";

export function resolveTrackNoteColors(
  tracks: TrackInfo[],
  fallback: NoteColors,
  overrides: Record<string, Partial<NoteColors>> | undefined,
): ReadonlyMap<string, NoteColors> {
  const hasMultipleNoteTracks = tracks.filter((track) => track.noteCount > 0).length > 1;
  let noteTrackIndex = 0;

  return new Map(tracks.map((track) => {
    if (!hasMultipleNoteTracks || track.noteCount === 0) {
      return [track.id, { ...fallback, ...overrides?.[track.id] }];
    }

    // Space adjacent tracks apart in hue and use two shades for key parity.
    const hue = (205 + noteTrackIndex * 137.508) % 360;
    noteTrackIndex += 1;
    return [track.id, {
      oddNote: hsvToHex({ h: hue, s: 48, v: 100 }),
      evenNote: hsvToHex({ h: hue, s: 78, v: 86 }),
      ...overrides?.[track.id],
    }];
  }));
}

export type HsvColor = {
  h: number;
  s: number;
  v: number;
};

export function hexToHsv(hex: string): HsvColor | null {
  const normalized = hex.replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(normalized)) return null;

  const r = Number.parseInt(normalized.slice(0, 2), 16) / 255;
  const g = Number.parseInt(normalized.slice(2, 4), 16) / 255;
  const b = Number.parseInt(normalized.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    if (max === g) h = (b - r) / delta + 2;
    if (max === b) h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  return {
    h,
    s: max === 0 ? 0 : (delta / max) * 100,
    v: max * 100,
  };
}

export function hsvToHex(hsv: HsvColor): string {
  const h = ((hsv.h % 360) + 360) % 360;
  const s = clamp(hsv.s, 0, 100) / 100;
  const v = clamp(hsv.v, 0, 100) / 100;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return `#${toHex((r + m) * 255)}${toHex((g + m) * 255)}${toHex((b + m) * 255)}`;
}

function toHex(value: number): string {
  return Math.round(clamp(value, 0, 255)).toString(16).padStart(2, "0");
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
