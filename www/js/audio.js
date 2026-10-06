// Generative ambient sound, synthesized with the Web Audio API: the drone of
// the deep. Its note is the Perseus cluster's, the pressure waves its black
// hole sends through the cluster gas, raised 53 to 56 octaves into hearing.
// Over it a contralto sings the top octave in phrases, on the note or its
// fifth and major third (its own third and fifth harmonics), moving between
// vowels. Close in she is clear; zoomed out the lower octaves take over, the
// filter closes over her and a slow rumble rises under it all.
import { mulberry32 } from './util.js';
import { R_MIN, R_MAX } from './overview.js';
import { CLUSTERS, YEAR_D, DAY_S } from './data.js';

const RIPPLE_HZ = 1 / (CLUSTERS.find((c) => c.ripple).ripple * YEAR_D * DAY_S);
export const OCTAVES = [56, 55, 54, 53];
export const DRONE_HZ = OCTAVES.map((n) => RIPPLE_HZ * 2 ** n);
const DETUNE = [3, -4, 2, -3];
const DRONE_GAIN = [0.035, 0.05, 0.08, 0.12];
const SWELL_HZ = [0.013, 0.021, 0.017, 0.009];
// Female formants (F1, F2, F3 in Hz) for ah, oh, oo and eh.
const VOWELS = [[800, 1150, 2900], [450, 800, 2830], [325, 700, 2530], [400, 1600, 2700]];
const FORMANT_GAIN = [1, 0.5, 0.25];
const SUNG = [1, 1, 1, 3 / 2, 5 / 4, 1 / 2];
const VOICE_GAIN = 1.5;
const GLIDE_S = 1.5;
const FADE_S = 3;
const MAX_GAIN = 1;

function span(a, b, t) {
  return a * Math.pow(b / a, t);
}

export function soundParams(radius) {
  const t = Math.min(1, Math.max(0,
    (Math.log10(radius) - Math.log10(R_MIN)) / (Math.log10(R_MAX) - Math.log10(R_MIN))));
  const center = 0.5 + 2.5 * t;
  return {
    weights: OCTAVES.map((_, i) => Math.exp(-((i - center) ** 2) / 1.2)),
    cutoff: span(1200, 160, t),
    wet: 0.45 + 0.4 * t,
    rumble: span(0.02, 0.25, t),
    voice: span(1, 0.3, t),
  };
}

// Squared so the slider feels even to the ear.
function gainFor(volume) {
  return MAX_GAIN * volume * volume;
}

function impulse(ctx, seconds, seed) {
  const rand = mulberry32(seed);
  const n = Math.round(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < n; i++) data[i] = (rand() * 2 - 1) * Math.pow(1 - i / n, 2.5);
  }
  return buf;
}

// Brown noise: white noise integrated with a leak, loud at the bottom.
function brownNoise(ctx, seconds, seed) {
  const rand = mulberry32(seed);
  const n = Math.round(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    last = (last + 0.02 * (rand() * 2 - 1)) / 1.02;
    data[i] = last * 3.5;
  }
  return buf;
}

export function createAmbient(volume) {
  const ctx = new AudioContext();
  let params = soundParams(R_MIN);
  const rand = mulberry32(1977);
  let enabled = false;
  let level = volume;
  let nextPhrase = 0;

  const master = ctx.createGain();
  master.gain.value = 0;
  // Catches her peaks so a louder voice doesn't clip.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.ratio.value = 12;
  master.connect(limiter).connect(ctx.destination);

  const dry = ctx.createGain();
  const wet = ctx.createGain();
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse(ctx, 9, 42);
  dry.connect(master);
  reverb.connect(wet).connect(master);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 0.7;
  filter.connect(dry);
  filter.connect(reverb);

  const lfo = ctx.createOscillator();
  const lfoDepth = ctx.createGain();
  lfo.frequency.value = 0.03;
  lfoDepth.gain.value = 60;
  lfo.connect(lfoDepth).connect(filter.frequency);
  lfo.start();

  // Each octave is a detuned pair of sawtooths, so it beats slowly and keeps
  // enough overtones to be heard on small speakers.
  const voices = DRONE_HZ.map((hz, i) => {
    const gain = ctx.createGain();
    const swell = ctx.createOscillator();
    const depth = ctx.createGain();
    gain.gain.value = 0;
    swell.frequency.value = SWELL_HZ[i];
    depth.gain.value = 0;
    swell.connect(depth).connect(gain.gain);
    for (const sign of [1, -1]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = hz;
      osc.detune.value = sign * DETUNE[i];
      osc.connect(gain);
      osc.start();
    }
    gain.connect(filter);
    swell.start();
    return { gain, depth };
  });

  const noise = ctx.createBufferSource();
  const noiseFilter = ctx.createBiquadFilter();
  const rumble = ctx.createGain();
  const rumbleSwell = ctx.createOscillator();
  const rumbleDepth = ctx.createGain();
  noise.buffer = brownNoise(ctx, 8, 7);
  noise.loop = true;
  noiseFilter.type = 'lowpass';
  noiseFilter.frequency.value = 140;
  rumble.gain.value = 0;
  rumbleSwell.frequency.value = 0.04;
  rumbleDepth.gain.value = 0;
  rumbleSwell.connect(rumbleDepth).connect(rumble.gain);
  noise.connect(noiseFilter).connect(rumble);
  rumble.connect(dry);
  rumble.connect(reverb);
  noise.start();
  rumbleSwell.start();

  // The voice: a sawtooth with a slow vibrato through three formant filters,
  // plus a little breath, shaped into phrases by its own envelope.
  const voiceOsc = ctx.createOscillator();
  const vibrato = ctx.createOscillator();
  const vibratoDepth = ctx.createGain();
  const breath = ctx.createBufferSource();
  const breathGain = ctx.createGain();
  const phrase = ctx.createGain();
  const voiceLevel = ctx.createGain();
  const voiceLow = ctx.createBiquadFilter();
  voiceOsc.type = 'sawtooth';
  voiceOsc.frequency.value = DRONE_HZ[0];
  vibrato.frequency.value = 5.2;
  vibratoDepth.gain.value = 0;
  vibrato.connect(vibratoDepth).connect(voiceOsc.detune);
  breath.buffer = impulse(ctx, 4, 11);
  breath.loop = true;
  breathGain.gain.value = 0.04;
  breath.connect(breathGain);
  phrase.gain.value = 0;
  voiceLow.type = 'lowpass';
  const formants = FORMANT_GAIN.map((g, i) => {
    const bp = ctx.createBiquadFilter();
    const fg = ctx.createGain();
    bp.type = 'bandpass';
    bp.frequency.value = VOWELS[0][i];
    bp.Q.value = 6 + 4 * i;
    fg.gain.value = g;
    voiceOsc.connect(bp);
    breathGain.connect(bp);
    bp.connect(fg).connect(phrase);
    return bp;
  });
  phrase.connect(voiceLevel).connect(voiceLow);
  voiceLow.connect(dry);
  voiceLow.connect(reverb);
  voiceOsc.start();
  vibrato.start();
  breath.start();

  function sing(now) {
    const length = 4 + rand() * 5;
    const hz = DRONE_HZ[0] * SUNG[Math.floor(rand() * SUNG.length)];
    voiceOsc.frequency.setTargetAtTime(hz, now, 0.12);
    const from = VOWELS[Math.floor(rand() * VOWELS.length)];
    const to = VOWELS[Math.floor(rand() * VOWELS.length)];
    formants.forEach((bp, i) => {
      bp.frequency.setTargetAtTime(from[i], now, 0.2);
      bp.frequency.setTargetAtTime(to[i], now + length * 0.5, length * 0.2);
    });
    phrase.gain.cancelScheduledValues(now);
    phrase.gain.setTargetAtTime(1, now, 0.5);
    phrase.gain.setTargetAtTime(0, now + length - 1.5, 0.6);
    vibratoDepth.gain.cancelScheduledValues(now);
    vibratoDepth.gain.setValueAtTime(0, now);
    vibratoDepth.gain.linearRampToValueAtTime(18, now + 2);
    return now + length + 1 + rand() * 4;
  }

  function set(param, value) {
    param.setTargetAtTime(value, ctx.currentTime, GLIDE_S);
  }

  function apply() {
    voices.forEach((v, i) => {
      const g = DRONE_GAIN[i] * params.weights[i];
      set(v.gain.gain, g);
      set(v.depth.gain, g * 0.6);
    });
    set(filter.frequency, params.cutoff);
    set(wet.gain, params.wet);
    set(dry.gain, 1 - params.wet);
    set(rumble.gain, params.rumble);
    set(rumbleDepth.gain, params.rumble * 0.7);
    set(voiceLevel.gain, VOICE_GAIN * params.voice);
    set(voiceLow.frequency, params.cutoff * 3);
  }

  apply();

  return {
    update(radius) {
      params = soundParams(radius);
      apply();
      const now = ctx.currentTime;
      if (enabled && now >= nextPhrase) nextPhrase = sing(now);
    },
    setVolume(v) {
      level = v;
      if (enabled) set(master.gain, gainFor(level));
    },
    setEnabled(on) {
      enabled = on;
      const now = ctx.currentTime;
      if (on) ctx.resume();
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(on ? gainFor(level) : 0, now + FADE_S);
      if (!on) setTimeout(() => { if (!enabled) ctx.suspend(); }, FADE_S * 1000 + 100);
    },
  };
}
