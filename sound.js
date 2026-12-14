// All game audio shares one mute/pause bus. AudioContext starts in a user gesture.
export function createSound(button) {
  let ctx,
    master,
    noise,
    engine,
    road,
    tires,
    voices = [],
    paused = false,
    enabled = true,
    step = 0,
    lastGear = 0;
  const target = (param, value, rate = 0.04) =>
    param.setTargetAtTime(value, ctx.currentTime, rate);
  function sync() {
    button.textContent = enabled && ctx ? "소리 끄기" : "소리 켜기";
    button.setAttribute("aria-pressed", String(enabled && !!ctx));
    if (master) target(master.gain, enabled && !paused ? 0.77 : 0, 0.008);
  }
  function volume(out, v = 0) {
    let g = ctx.createGain();
    g.gain.value = v;
    g.connect(out);
    return g;
  }
  function hiss(out, f, q) {
    let src = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = f;
    filter.Q.value = q;
    src.buffer = noise;
    src.loop = true;
    src.connect(filter).connect(out);
    return src;
  }
  function setup() {
    ctx = new AudioContext();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 5;
    limiter.connect(ctx.destination);
    master = volume(limiter);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    let raw = noise.getChannelData(0);
    for (let i = 0; i < raw.length; i++) raw[i] = Math.random() * 2 - 1;
    engine = volume(master);
    road = volume(master);
    tires = volume(master);
    for (const [ratio, level, wave] of [
      [1, 0.49, "triangle"],
      [2, 0.235, "sawtooth"],
      [3.03, 0.18, "triangle"],
      [5, 0.065, "sine"],
    ]) {
      const o = ctx.createOscillator();
      o.type = wave;
      o.frequency.value = 46 * ratio;
      o.connect(volume(engine, level));
      o.start();
      voices.push([o, ratio]);
    }
    hiss(road, 430, 0.55).start();
    hiss(tires, 1960, 3).start();
    ctx.onstatechange = sync;
  }
  function play(source, g, t, len, v) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    source.start(t);
    source.stop(t + len + 0.02);
  }
  function tone(a, b, len, level = 0.18, delay = 0, wave = "triangle") {
    if (!ctx || !enabled || paused) return;
    let g = volume(master),
      o = ctx.createOscillator(),
      t = ctx.currentTime + delay;
    o.type = wave;
    o.frequency.setValueAtTime(a, t);
    o.frequency.exponentialRampToValueAtTime(b, t + len);
    o.connect(g);
    play(o, g, t, len, level);
  }
  function burst(f, len, v, delay = 0, q = 0.72) {
    if (!ctx || !enabled || paused) return;
    let g = volume(master);
    play(hiss(g, f, q), g, ctx.currentTime + delay, len, v);
  }
  function wake() {
    if (!enabled || !window.AudioContext) return;
    const first = !ctx;
    if (first) setup();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    sync();
    if (first) {
      tone(108, 225, 0.24, 0.17);
      tone(168, 59, 0.54, 0.18, 0.12);
      burst(680, 0.3, 0.19);
    }
  }
  function unlock(e) {
    if (e.target === button || !enabled) return;
    if (!ctx || ctx.state !== "running") wake();
  }
  for (const event of ["keydown", "pointerdown", "touchend"])
    window.addEventListener(event, unlock, true);
  button.onclick = () => {
    if (!ctx || !enabled) {
      enabled = true;
      wake();
      tone(560, 850, 0.14);
    } else {
      enabled = false;
      sync();
    }
  };
  function update(dt, speed, foot, keys) {
    if (!ctx || paused || !enabled) return;
    let v = Math.abs(speed),
      gas = keys.w || keys.s,
      gear = Math.floor(v / 11);
    let hz =
      46 +
      v * 2.05 +
      (v % 11) * 4.7 +
      (gas ? 13 : 0) +
      Math.sin(ctx.currentTime * 11) * 0.8;
    for (let [o, ratio] of voices) target(o.frequency, hz * ratio, 0.078);
    target(engine.gain, foot ? 0 : gas ? 0.28 : 0.115 + v * 0.001);
    target(road.gain, foot ? 0 : v * 0.006);
    target(
      tires.gain,
      !foot &&
        v > 4 &&
        (keys[" "] ||
          (speed > 0 && keys.s) ||
          (speed < 0 && keys.w) ||
          (v > 23 && (keys.a || keys.d)))
        ? 0.46
        : 0,
    );
    if (!foot && gear > lastGear) tone(149, 62, 0.13, 0.15);
    lastGear = gear;
    if (foot && v > 0.1) {
      step -= dt;
      if (step <= 0) {
        tone(142, 48, 0.115, 0.16);
        burst(1100, 0.1, 0.24);
        step = v > 5 ? 0.215 : 0.33;
      }
    } else step = 0;
  }
  function crash(name, broken) {
    tone(broken ? 235 : 162, 38, 0.31, 0.32);
    burst(350, 0.24, 0.63);
    if (name.includes("유리")) {
      burst(5600, 0.49, 0.56);
      for (let i = 0; i < 7; i++)
        tone(1550 + i * 435, 1390 + i * 405, 0.25, 0.085, i * 0.03, "sine");
    } else if (/가로등|신호등|표지판|볼라드/.test(name)) {
      for (let f of [486, 817, 1303])
        tone(f, f * 0.92, 0.55, 0.1, 0.015, "sine");
    } else if (broken)
      for (let i = 0; i < 5; i++) burst(500 + i * 319, 0.21, 0.36, i * 0.046);
  }
  return {
    tone,
    burst,
    update,
    crash,
    pause(value) {
      paused = value;
      sync();
    },
    door() {
      burst(680, 0.19, 0.39);
      tone(108, 39, 0.19, 0.34);
      tone(811, 520, 0.08, 0.08, 0.08);
    },
    horn() {
      tone(349, 349, 0.48, 0.2);
      tone(440, 440, 0.48, 0.2);
    },
    reward() {
      [523, 659, 784, 1046].forEach((f, i) =>
        tone(f, f, 0.38, 0.16, i * 0.097, "sine"),
      );
    },
  };
}
