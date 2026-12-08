import { WorkletSynthesizer } from "spessasynth_lib";
import { DEFAULT_SETTINGS, SOUND_PRESETS } from "../constants";
import type { GuideSoundSettings, ReverbSettings } from "../types";

type ActiveVoice = {
  midi: number;
  channel: number;
  timeoutId?: number;
};

const SYNTH_CHANNEL = 0;
const GUIDE_CHANNEL = 1;
const SOUNDFONT_ID = "musescore-general";
const SOUNDFONT_PATH = "soundfonts/MuseScore_General.sf3";
const WORKLET_PATH = "spessasynth_processor.min.js";

export class AudioEngine {
  private context: AudioContext | null = null;
  private synth: WorkletSynthesizer | null = null;
  private initialization: Promise<void> | null = null;
  private voices = new Map<string, ActiveVoice>();
  private preset = DEFAULT_SETTINGS.soundPreset;
  private volume = DEFAULT_SETTINGS.masterVolume;
  private guideSound = DEFAULT_SETTINGS.guideSound;
  private reverb: ReverbSettings = { mix: 0.2, decay: 2.4, damp: 6000 };
  private reverbInput: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private dampingFilter: BiquadFilterNode | null = null;
  private impulseUpdateTimer: number | null = null;

  setPreset(preset: string): void {
    if (this.preset === preset) return;
    this.preset = preset;
    this.applyPreset(SYNTH_CHANNEL, preset);
  }

  setPerformanceVolume(volume: number): void {
    this.volume = clamp(volume, 0, 8);
    this.synth?.midiChannels[SYNTH_CHANNEL].setSystemParameter("gain", this.volume);
  }

  setGuideSound({ preset, volume }: GuideSoundSettings): void {
    const gain = clamp(volume, 0, 8);
    if (preset !== this.guideSound.preset) this.applyPreset(GUIDE_CHANNEL, preset);
    if (gain !== this.guideSound.volume) {
      this.synth?.midiChannels[GUIDE_CHANNEL].setSystemParameter("gain", gain);
    }
    this.guideSound = { preset, volume: gain };
  }

  setReverb(settings: ReverbSettings): void {
    const nextReverb = {
      mix: clamp(settings.mix, 0, 1),
      decay: clamp(settings.decay, 0.2, 8),
      damp: clamp(settings.damp, 500, 18000),
    };
    const decayChanged = nextReverb.decay !== this.reverb.decay;
    this.reverb = nextReverb;
    this.applyReverbControls();
    if (decayChanged) this.scheduleImpulseUpdate();
  }

  isReady(): boolean {
    return this.synth !== null;
  }

  prepare(): Promise<void> {
    if (!this.initialization) {
      this.initialization = this.initialize().catch((error) => {
        this.initialization = null;
        throw error;
      });
    }
    return this.initialization;
  }

  async ensureStarted(): Promise<void> {
    await this.prepare();
    if (this.context?.state !== "running") {
      await this.context?.resume();
    }
  }

  noteOn(id: string, midi: number, velocity = 0.8, source: "performance" | "guide" = "performance"): void {
    if (!this.synth || this.voices.has(id)) return;
    const midiVelocity = source === "guide" ? 90 : Math.round(Math.min(1, Math.max(0, velocity)) * 127);
    if (midiVelocity === 0) return;

    const channel = source === "guide" ? GUIDE_CHANNEL : SYNTH_CHANNEL;
    this.voices.set(id, { midi, channel });
    this.synth.noteOn(channel, midi, midiVelocity);
  }

  noteOff(id: string): void {
    const voice = this.voices.get(id);
    if (!voice || !this.synth) return;
    if (voice.timeoutId) window.clearTimeout(voice.timeoutId);
    this.synth.noteOff(voice.channel, voice.midi);
    this.voices.delete(id);
  }

  trigger(id: string, midi: number, velocity: number, durationSec: number): void {
    this.noteOn(id, midi, velocity);
    const voice = this.voices.get(id);
    if (!voice) return;
    voice.timeoutId = window.setTimeout(() => this.noteOff(id), Math.max(60, durationSec * 1000));
  }

  stopAll(): void {
    for (const voice of this.voices.values()) {
      if (voice.timeoutId) window.clearTimeout(voice.timeoutId);
    }
    this.voices.clear();
    this.synth?.stopAll(true);
  }

  private async initialize(): Promise<void> {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    const context = new AudioContextClass();
    this.context = context;

    try {
      await context.audioWorklet.addModule(assetUrl(WORKLET_PATH));
      const synth = new WorkletSynthesizer(context);
      this.createReverbGraph(context);
      synth.connect(this.reverbInput!);
      await synth.isReady;

      const soundFont = await loadBundledSoundFont();
      await synth.soundBankManager.addSoundBank(soundFont, SOUNDFONT_ID);
      this.synth = synth;
      this.applyPreset(SYNTH_CHANNEL, this.preset);
      this.applyPreset(GUIDE_CHANNEL, this.guideSound.preset);
      synth.midiChannels[SYNTH_CHANNEL].setSystemParameter("gain", this.volume);
      synth.midiChannels[GUIDE_CHANNEL].setSystemParameter("gain", this.guideSound.volume);
    } catch (error) {
      if (this.impulseUpdateTimer !== null) window.clearTimeout(this.impulseUpdateTimer);
      this.impulseUpdateTimer = null;
      await context.close();
      this.context = null;
      this.synth = null;
      this.reverbInput = null;
      this.dryGain = null;
      this.wetGain = null;
      this.convolver = null;
      this.dampingFilter = null;
      throw new Error("내장 SoundFont를 초기화하지 못했습니다.", { cause: error });
    }
  }

  private createReverbGraph(context: AudioContext): void {
    const input = context.createGain();
    const dryGain = context.createGain();
    const wetGain = context.createGain();
    const convolver = context.createConvolver();
    const dampingFilter = context.createBiquadFilter();

    dampingFilter.type = "lowpass";
    dampingFilter.Q.value = 0.35;
    convolver.buffer = createReverbImpulse(context, this.reverb.decay);

    input.connect(dryGain);
    dryGain.connect(context.destination);
    input.connect(convolver);
    convolver.connect(dampingFilter);
    dampingFilter.connect(wetGain);
    wetGain.connect(context.destination);

    this.reverbInput = input;
    this.dryGain = dryGain;
    this.wetGain = wetGain;
    this.convolver = convolver;
    this.dampingFilter = dampingFilter;
    this.applyReverbControls(true);
  }

  private applyReverbControls(immediate = false): void {
    if (!this.context || !this.dryGain || !this.wetGain || !this.dampingFilter) return;
    const now = this.context.currentTime;
    const dryLevel = Math.cos(this.reverb.mix * Math.PI * 0.5);
    const wetLevel = Math.sin(this.reverb.mix * Math.PI * 0.5);
    setAudioParam(this.dryGain.gain, dryLevel, now, immediate);
    setAudioParam(this.wetGain.gain, wetLevel, now, immediate);
    setAudioParam(this.dampingFilter.frequency, this.reverb.damp, now, immediate);
  }

  private scheduleImpulseUpdate(): void {
    if (!this.context || !this.convolver) return;
    if (this.impulseUpdateTimer !== null) window.clearTimeout(this.impulseUpdateTimer);
    this.impulseUpdateTimer = window.setTimeout(() => {
      this.impulseUpdateTimer = null;
      if (this.context && this.convolver) {
        this.convolver.buffer = createReverbImpulse(this.context, this.reverb.decay);
      }
    }, 80);
  }

  private applyPreset(channel: number, preset: string): void {
    if (!this.synth) return;
    const program = SOUND_PRESETS.findIndex((item) => item.name === preset);
    this.synth.programChange(channel, program >= 0 ? program : 0);
  }
}

function createReverbImpulse(context: BaseAudioContext, decaySec: number): AudioBuffer {
  const length = Math.max(1, Math.ceil(context.sampleRate * decaySec));
  const impulse = context.createBuffer(2, length, context.sampleRate);

  for (let channel = 0; channel < impulse.numberOfChannels; channel += 1) {
    const samples = impulse.getChannelData(channel);
    for (let index = 0; index < length; index += 1) {
      const elapsedSec = index / context.sampleRate;
      const envelope = Math.exp((-6.9078 * elapsedSec) / decaySec);
      samples[index] = (Math.random() * 2 - 1) * envelope;
    }
  }

  return impulse;
}

function setAudioParam(param: AudioParam, value: number, now: number, immediate: boolean): void {
  param.cancelScheduledValues(now);
  if (immediate) {
    param.setValueAtTime(value, now);
  } else {
    param.setTargetAtTime(value, now, 0.01);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

async function loadBundledSoundFont(): Promise<ArrayBuffer> {
  if (window.electronAudio?.readBundledSoundFont) {
    const bytes = await window.electronAudio.readBundledSoundFont();
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }

  const response = await fetch(assetUrl(SOUNDFONT_PATH));
  if (!response.ok) {
    throw new Error(`SoundFont 파일을 읽지 못했습니다: ${response.status}`);
  }
  return response.arrayBuffer();
}

function assetUrl(path: string): string {
  return new URL(`./${path}`, window.location.href).href;
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
    electronAudio?: {
      readBundledSoundFont: () => Promise<Uint8Array>;
    };
  }
}
