/**
 * Procedural audio — every sound is synthesised, so the game ships with zero
 * audio files. That keeps the first-load payload small (which matters, because
 * iOS can evict a PWA's cache after about a week of non-use) and means there is
 * no licensing to think about.
 *
 * iOS specifics handled here:
 *  - WebAudio starts suspended; it must be resumed synchronously inside the
 *    first pointerdown.
 *  - iOS silently re-suspends the context after a call, Siri or a route change,
 *    so the state is re-checked rather than assumed.
 *  - Nothing game-critical is communicated by sound alone: the ringer switch
 *    can silence WebAudio entirely.
 */

export interface AudioHandle {
  unlock(): void;
  enabled(): boolean;
  setMuted(muted: boolean): void;
  /** Engine note follows speed; call every rendered frame. */
  engine(speed01: number, mega: boolean): void;
  skid(active: boolean): void;
  blip(kind: BlipKind): void;
  stopAll(): void;
}

export type BlipKind =
  | 'pickup'
  | 'megaPickup'
  | 'jump'
  | 'land'
  | 'hit'
  | 'fire'
  | 'crash'
  | 'explode'
  | 'repair'
  | 'countdown'
  | 'go'
  | 'lap'
  | 'finish';

interface BlipDef {
  freq: number;
  toFreq: number;
  duration: number;
  type: OscillatorType;
  gain: number;
  noise?: boolean;
}

const BLIPS: Record<BlipKind, BlipDef> = {
  pickup: { freq: 660, toFreq: 1320, duration: 0.14, type: 'square', gain: 0.18 },
  megaPickup: { freq: 440, toFreq: 1760, duration: 0.45, type: 'sawtooth', gain: 0.26 },
  jump: { freq: 300, toFreq: 720, duration: 0.16, type: 'triangle', gain: 0.16 },
  land: { freq: 180, toFreq: 90, duration: 0.12, type: 'triangle', gain: 0.16 },
  hit: { freq: 520, toFreq: 130, duration: 0.24, type: 'square', gain: 0.2 },
  fire: { freq: 900, toFreq: 260, duration: 0.18, type: 'sawtooth', gain: 0.16 },
  crash: { freq: 160, toFreq: 60, duration: 0.3, type: 'square', gain: 0.26, noise: true },
  explode: { freq: 120, toFreq: 40, duration: 0.7, type: 'sawtooth', gain: 0.3, noise: true },
  repair: { freq: 520, toFreq: 1400, duration: 0.6, type: 'triangle', gain: 0.2 },
  countdown: { freq: 520, toFreq: 520, duration: 0.18, type: 'square', gain: 0.22 },
  go: { freq: 660, toFreq: 1320, duration: 0.5, type: 'square', gain: 0.28 },
  lap: { freq: 780, toFreq: 1170, duration: 0.28, type: 'triangle', gain: 0.22 },
  finish: { freq: 523, toFreq: 1046, duration: 0.9, type: 'square', gain: 0.3 },
};

export function createAudio(): AudioHandle {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let engineOsc: OscillatorNode | null = null;
  let engineSub: OscillatorNode | null = null;
  let engineGain: GainNode | null = null;
  let skidSource: AudioBufferSourceNode | null = null;
  let skidGain: GainNode | null = null;
  let muted = false;
  let unlocked = false;

  const ensure = (): AudioContext | null => {
    if (ctx) return ctx;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ctx.destination);
    return ctx;
  };

  const noiseBuffer = (context: AudioContext): AudioBuffer => {
    const buffer = context.createBuffer(1, context.sampleRate * 0.5, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  };

  const startEngine = (context: AudioContext) => {
    if (engineOsc || !master) return;

    engineGain = context.createGain();
    engineGain.gain.value = 0;
    engineGain.connect(master);

    // Two detuned saws give the engine some body without a sample.
    engineOsc = context.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 60;

    engineSub = context.createOscillator();
    engineSub.type = 'square';
    engineSub.frequency.value = 30;

    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;

    engineOsc.connect(filter);
    engineSub.connect(filter);
    filter.connect(engineGain);
    engineOsc.start();
    engineSub.start();

    // Skid is filtered noise, gated on and off.
    skidGain = context.createGain();
    skidGain.gain.value = 0;
    skidGain.connect(master);

    const skidFilter = context.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 2200;
    skidFilter.Q.value = 1.2;
    skidFilter.connect(skidGain);

    skidSource = context.createBufferSource();
    skidSource.buffer = noiseBuffer(context);
    skidSource.loop = true;
    skidSource.connect(skidFilter);
    skidSource.start();
  };

  return {
    unlock() {
      const context = ensure();
      if (!context) return;
      // Must happen synchronously inside the gesture handler.
      void context.resume();
      // A one-sample silent buffer is the trick that actually opens the output
      // on iOS; resume() alone is not always enough.
      const buffer = context.createBuffer(1, 1, 22050);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.start(0);
      startEngine(context);
      unlocked = true;
    },

    enabled: () => unlocked && !muted && ctx?.state === 'running',

    setMuted(next) {
      muted = next;
      if (master) master.gain.value = next ? 0 : 0.6;
    },

    engine(speed01, mega) {
      if (!ctx || !engineOsc || !engineSub || !engineGain) return;
      // iOS re-suspends silently after a call or Siri; nudge it back.
      if (ctx.state === 'suspended') void ctx.resume();

      const base = 58 + speed01 * 210 * (mega ? 1.35 : 1);
      engineOsc.frequency.setTargetAtTime(base, ctx.currentTime, 0.05);
      engineSub.frequency.setTargetAtTime(base * 0.5, ctx.currentTime, 0.05);
      engineGain.gain.setTargetAtTime(muted ? 0 : 0.05 + speed01 * 0.09, ctx.currentTime, 0.08);
    },

    skid(active) {
      if (!ctx || !skidGain) return;
      skidGain.gain.setTargetAtTime(muted || !active ? 0 : 0.09, ctx.currentTime, 0.04);
    },

    blip(kind) {
      const context = ctx;
      if (!context || !master || muted) return;
      const def = BLIPS[kind];
      const now = context.currentTime;

      const gain = context.createGain();
      gain.gain.setValueAtTime(def.gain, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + def.duration);
      gain.connect(master);

      const osc = context.createOscillator();
      osc.type = def.type;
      osc.frequency.setValueAtTime(def.freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, def.toFreq), now + def.duration);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + def.duration);

      if (def.noise) {
        const noiseGain = context.createGain();
        noiseGain.gain.setValueAtTime(def.gain * 0.7, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + def.duration);
        noiseGain.connect(master);

        const source = context.createBufferSource();
        source.buffer = noiseBuffer(context);
        source.connect(noiseGain);
        source.start(now);
        source.stop(now + def.duration);
      }
    },

    stopAll() {
      if (engineGain && ctx) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      if (skidGain && ctx) skidGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    },
  };
}
