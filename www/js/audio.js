// Generative ambient sound, synthesized with the Web Audio API: the drone of
// the deep. Its note is the Perseus cluster's, the pressure waves its black
// hole sends through the cluster gas, raised 53 to 56 octaves into hearing,
// with a bare fifth and a few glassy high harmonics drifting over it. A
// contralto sings falling phrases over it, answered by a long echo. Where
// the stop has orbits, her notes are their periods raised by octaves the
// same way, so a resonant system sings its own chord; elsewhere she sings a
// minor mode on the drone. Hovering an object plucks its note. Close in she
// is clear; zoomed out the lower octaves take over, the filter closes over
// her and a slow rumble rises under it all. With nothing on screen she is
// silent, and past the farthest we will ever see only the rumble is left.
import { mulberry32 } from './util.js';
import { R_MIN, R_MAX } from './overview.js';
import { CLUSTERS, YEAR_D, DAY_S, AU, PLANETS, COMETS, ASTEROIDS, ISS, STAR_SYSTEMS, S_STARS, WR_140, UNIVERSE } from './data.js';

const RIPPLE_HZ = 1 / (CLUSTERS.find((c) => c.ripple).ripple * YEAR_D * DAY_S);
export const OCTAVES = [56, 55, 54, 53];
export const DRONE_HZ = OCTAVES.map((n) => RIPPLE_HZ * 2 ** n);
const DETUNE = [3, -4, 2, -3];
const DRONE_GAIN = [0.035, 0.05, 0.08, 0.12];
const SWELL_HZ = [0.013, 0.021, 0.017, 0.009];
// Female formants (F1, F2, F3 in Hz) for ah, oh, oo and eh.
const VOWELS = [[800, 1150, 2900], [450, 800, 2830], [325, 700, 2530], [400, 1600, 2700]];
const FORMANT_GAIN = [1, 0.5, 0.25];
// A minor mode on the drone, low fifth to minor sixth, as ratios to its top octave.
const MODE = [3 / 4, 4 / 5, 1, 9 / 8, 6 / 5, 4 / 3, 3 / 2, 8 / 5];
// Harmonics of the second octave that drift in and out above everything.
const GLASS = [6, 7, 9, 11];
const GLASS_SWELL_HZ = [0.011, 0.007, 0.017, 0.005];
const VOICE_GAIN = 1.5;
const ECHO_S = 2.4;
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
    cutoff: span(900, 150, t),
    wet: 0.5 + 0.35 * t,
    rumble: span(0.02, 0.25, t),
    voice: span(1, 0.3, t),
    glass: span(0.35, 1, t),
    // Everything but the rumble dies away past the farthest we will ever see.
    fade: Math.min(1, Math.max(0, 1 - Math.log(radius / UNIVERSE.visibilityLimit) / Math.log(4))),
  };
}

// Orbital periods (days) raised by whole octaves into her range, keeping
// their ratios: the fastest lands in the drone's top octave and the rest
// keep their place under it, lifted an octave at a time if too low to sing.
export function notesFor(periods) {
  const top = Math.max(...periods.map((p) => 1 / (p * DAY_S)));
  const shift = 2 ** Math.ceil(Math.log2(DRONE_HZ[0] / top));
  const notes = [];
  for (const p of periods) {
    let hz = shift / (p * DAY_S);
    while (hz < DRONE_HZ[0] * 0.7) hz *= 2;
    notes.push(hz);
  }
  notes.sort((a, b) => a - b);
  // Notes within a third of a semitone are one note to a singer.
  return notes.filter((hz, i) => i === 0 || hz / notes[i - 1] > 1.02);
}

// The periods in play at a stop, or null where nothing there has one.
export function stopPeriods(level) {
  if (level.follow) return [level.follow.period, ...(level.follow.moons || []).map((m) => m.period)];
  const sys = STAR_SYSTEMS.find((s) => s.id === level.id);
  if (sys) {
    const periods = (sys.planets || []).map((p) => p.period);
    if (sys.binary) periods.push(sys.binary.orbit.period);
    return periods.length ? periods : null;
  }
  const companion = ASTEROIDS.find((a) => a.companion && a.name === level.name);
  if (companion) return [PLANETS.find((p) => p.name === 'Earth').period, companion.period];
  const planets = (keep) => PLANETS.filter(keep).map((p) => p.period);
  switch (level.id) {
    case 'inner': return planets((p) => !p.dwarf && p.a < 2 * AU);
    case 'outer': return planets((p) => !p.dwarf && p.a > 2 * AU);
    case 'trans-neptunian':
    case 'heliosphere': return planets((p) => p.dwarf && p.a > 30 * AU);
    case 'galactic-center':
    case 'sgr-a': return S_STARS.map((s) => s.period);
    case 'wr-140': return [WR_140.orbit.period];
    default: return null;
  }
}

const MODE_HZ = MODE.map((r) => r * DRONE_HZ[0]);

export function stopNotes(level) {
  const periods = stopPeriods(level);
  return periods ? notesFor(periods) : MODE_HZ;
}

// A phrase: one to four notes from an ascending ladder, starting high and
// mostly falling by a step or two.
export function phraseNotes(rand, ladder) {
  const last = ladder.length - 1;
  let i = Math.min(last, Math.floor(ladder.length * (0.4 + 0.6 * rand())));
  const notes = [ladder[i]];
  const n = last === 0 ? 1 : 2 + Math.floor(rand() * 3);
  while (notes.length < n) {
    const step = rand() < 0.75 ? -1 - Math.floor(rand() * 2) : 1;
    const next = Math.min(last, Math.max(0, i + step));
    i = next === i ? (i === 0 ? 1 : i - 1) : next;
    notes.push(ladder[i]);
  }
  return notes;
}

// Everything on the map with a period, by the name it is hovered under.
const PERIODS = new Map();
for (const p of PLANETS) {
  PERIODS.set(p.name, p.period);
  for (const m of p.moons || []) PERIODS.set(m.name, m.period);
}
for (const b of [...COMETS, ...ASTEROIDS, ISS, ...S_STARS]) PERIODS.set(b.name, b.period);
for (const sys of STAR_SYSTEMS) {
  for (const p of sys.planets || []) PERIODS.set(p.name, p.period);
  if (sys.binary) for (const s of [sys.binary.primary, sys.binary.secondary]) PERIODS.set(s.name, sys.binary.orbit.period);
}
for (const s of [WR_140, WR_140.primary, WR_140.secondary]) PERIODS.set(s.name, WR_140.orbit.period);
for (const c of CLUSTERS) if (c.ripple) PERIODS.set(c.name, c.ripple * YEAR_D);

// The note a hovered object plucks, an octave above her: its own period
// raised by octaves if it has one, otherwise a note of the mode fixed by
// its name.
export function pluckHz(name) {
  const period = PERIODS.get(name);
  if (!period) {
    let sum = 0;
    for (const ch of name) sum += ch.codePointAt(0);
    return 2 * MODE_HZ[sum % MODE_HZ.length];
  }
  const hz = 1 / (period * DAY_S);
  return hz * 2 ** Math.ceil(Math.log2(2 * DRONE_HZ[0] / hz));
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
  let ladder = MODE_HZ;
  let ladderLevel = null;
  let hovered = null;
  let lastPluck = 0;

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
  reverb.buffer = impulse(ctx, 14, 42);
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

  // The bare fifth, a soft pair under the top octave.
  const fifth = ctx.createGain();
  const fifthSwell = ctx.createOscillator();
  const fifthDepth = ctx.createGain();
  fifth.gain.value = 0;
  fifthSwell.frequency.value = 0.011;
  fifthDepth.gain.value = 0;
  fifthSwell.connect(fifthDepth).connect(fifth.gain);
  for (const sign of [1, -1]) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = DRONE_HZ[1] * 3 / 2;
    osc.detune.value = sign * 3;
    osc.connect(fifth);
    osc.start();
  }
  fifth.connect(filter);
  fifthSwell.start();

  // Glass: high harmonics, each swelling on its own slow clock, heard only
  // through the reverb.
  const glass = GLASS.map((harmonic, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const swell = ctx.createOscillator();
    const depth = ctx.createGain();
    osc.frequency.value = DRONE_HZ[1] * harmonic;
    gain.gain.value = 0;
    swell.frequency.value = GLASS_SWELL_HZ[i];
    depth.gain.value = 0;
    swell.connect(depth).connect(gain.gain);
    osc.connect(gain).connect(reverb);
    osc.start();
    swell.start();
    return { gain, depth };
  });

  // The echo: a long delay feeding back through a lowpass, so each repeat
  // comes back darker and farther off.
  const echo = ctx.createDelay(ECHO_S + 1);
  const echoTone = ctx.createBiquadFilter();
  const echoBack = ctx.createGain();
  const echoOut = ctx.createGain();
  echo.delayTime.value = ECHO_S;
  echoTone.type = 'lowpass';
  echoTone.frequency.value = 1100;
  echoBack.gain.value = 0.5;
  echoOut.gain.value = 0.5;
  echo.connect(echoTone).connect(echoBack).connect(echo);
  echoTone.connect(echoOut).connect(master);
  echoTone.connect(reverb);

  // Plucks from hovering: mostly reverb and echo.
  const plucks = ctx.createGain();
  const pluckDry = ctx.createGain();
  pluckDry.gain.value = 0.4;
  plucks.connect(pluckDry).connect(master);
  plucks.connect(reverb);
  plucks.connect(echo);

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
  voiceLow.connect(echo);
  voiceOsc.start();
  vibrato.start();
  breath.start();

  function sing(now) {
    const notes = phraseNotes(rand, ladder);
    let t = now;
    notes.forEach((hz, i) => {
      // The first note is found in silence; the rest are slid to.
      voiceOsc.frequency.setTargetAtTime(hz, t, i ? 0.35 : 0.05);
      t += 2.5 + rand() * 3;
    });
    const length = t - now;
    const from = VOWELS[Math.floor(rand() * VOWELS.length)];
    const to = VOWELS[Math.floor(rand() * VOWELS.length)];
    formants.forEach((bp, i) => {
      bp.frequency.setTargetAtTime(from[i], now, 0.2);
      bp.frequency.setTargetAtTime(to[i], now + length * 0.5, length * 0.2);
    });
    phrase.gain.cancelScheduledValues(now);
    phrase.gain.setTargetAtTime(1, now + 0.2, 0.8);
    phrase.gain.setTargetAtTime(0, now + length - 2, 0.9);
    vibratoDepth.gain.cancelScheduledValues(now);
    vibratoDepth.gain.setValueAtTime(0, now);
    vibratoDepth.gain.linearRampToValueAtTime(14, now + 3);
    return now + length;
  }

  // A soft bell: the note and one inharmonic partial, dying over a few seconds.
  function pluck(name) {
    const now = ctx.currentTime;
    if (now - lastPluck < 0.15) return;
    lastPluck = now;
    const hz = pluckHz(name);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(0.1, now + 0.01);
    env.gain.setTargetAtTime(0, now + 0.01, 0.9);
    for (const [ratio, level] of [[1, 1], [2.76, 0.2]]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.frequency.value = hz * ratio;
      g.gain.value = level;
      osc.connect(g).connect(env);
      osc.start(now);
      osc.stop(now + 7);
    }
    env.connect(plucks);
  }

  function set(param, value) {
    param.setTargetAtTime(value, ctx.currentTime, GLIDE_S);
  }

  function apply() {
    voices.forEach((v, i) => {
      const g = DRONE_GAIN[i] * params.weights[i] * params.fade;
      set(v.gain.gain, g);
      set(v.depth.gain, g * 0.6);
    });
    set(filter.frequency, params.cutoff);
    set(wet.gain, params.wet);
    set(dry.gain, 1 - params.wet);
    set(rumble.gain, params.rumble);
    set(rumbleDepth.gain, params.rumble * 0.7);
    set(voiceLevel.gain, VOICE_GAIN * params.voice * params.fade);
    set(fifth.gain, 0.03 * params.fade);
    set(fifthDepth.gain, 0.02 * params.fade);
    for (const g of glass) {
      set(g.gain.gain, 0.006 * params.glass * params.fade);
      set(g.depth.gain, 0.006 * params.glass * params.fade);
    }
    set(voiceLow.frequency, params.cutoff * 3);
  }

  apply();

  return {
    // `scene` is what is shown: the stop, how many things can be pointed
    // at, and the name under the pointer.
    update(radius, scene) {
      params = soundParams(radius);
      apply();
      if (scene.level !== ladderLevel) {
        ladderLevel = scene.level;
        ladder = stopNotes(scene.level);
      }
      if (scene.hover !== hovered) {
        hovered = scene.hover;
        if (enabled && hovered) pluck(hovered);
      }
      // She leaves longer silences where there is less to see, and with
      // nothing on screen does not sing.
      const now = ctx.currentTime;
      if (enabled && scene.hits && now >= nextPhrase) {
        nextPhrase = sing(now) + (5 + rand() * 8) / Math.min(1, Math.max(0.35, scene.hits / 8));
      }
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
