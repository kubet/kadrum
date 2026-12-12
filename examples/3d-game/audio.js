// Synthesized sound, no files: wind that follows speed, ring chimes, wall scrapes, the crash.
// The AudioContext is created on the first tap or key, as mobile browsers require.

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

export function createAudio() {
  let ctx = null, master, wind, windFilter, noise;
  let muted = false, paused = false, nextWind = 0, nextScrape = 0;

  const level = () => (muted || paused ? 0 : 0.8);
  const setLevel = () => ctx && master.gain.setTargetAtTime(level(), ctx.currentTime, 0.04);

  function unlock() {
    if (!ctx) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      ctx = new Context();
      master = ctx.createGain();
      master.gain.value = level();
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 400;
      windFilter.Q.value = 0.7;
      wind = ctx.createGain();
      wind.gain.value = 0;
      src.connect(windFilter).connect(wind).connect(master);
      src.start();
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  function tone(type, f0, f1, at, dur, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + dur + 0.02);
  }

  function hiss(type, f0, f1, q, dur, vol) {
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur);
  }

  return {
    unlock,
    setMuted(m) {
      muted = m;
      setLevel();
    },
    setPaused(p) {
      paused = p;
      setLevel();
    },
    /** Wind loudness and pitch, 0 (silent) to 1 (top speed). Cheap to call every frame. */
    flight(v) {
      if (!ctx || ctx.currentTime < nextWind) return;
      nextWind = ctx.currentTime + 0.1;
      wind.gain.setTargetAtTime(v * 0.2, ctx.currentTime, 0.2);
      windFilter.frequency.setTargetAtTime(300 + v * 1200, ctx.currentTime, 0.2);
    },
    start() {
      if (ctx) hiss('bandpass', 280, 1800, 1.2, 0.6, 0.3);
    },
    ring(combo) {
      if (!ctx) return;
      const f = 659 * 2 ** (SCALE[Math.min(combo, SCALE.length - 1)] / 12), t = ctx.currentTime;
      tone('triangle', f, f, t, 0.3, 0.16);
      tone('sine', f * 1.5, f * 1.5, t + 0.06, 0.38, 0.1);
    },
    scrape() {
      if (!ctx || ctx.currentTime < nextScrape) return;
      nextScrape = ctx.currentTime + 0.09;
      hiss('bandpass', 2600, 1500, 2.5, 0.12, 0.22);
    },
    crash() {
      if (!ctx) return;
      hiss('lowpass', 2400, 160, 0.7, 0.8, 0.9);
      tone('sine', 120, 38, ctx.currentTime, 0.4, 0.55);
    },
  };
}
