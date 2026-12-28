import { rideSounds, SprintPass } from "./rideSounds.js";

// Generate short mono buffers once per ride. Time is in seconds. The noise
// filter follows each random sample by a fraction, from a rumble to a hiss.
function sounds(context, random) {
  function buffer(seconds, brightness, sample) {
    const audio = context.createBuffer(1, Math.round(context.sampleRate * seconds), context.sampleRate);
    const data = audio.getChannelData(0);
    let noise = 0;
    for (let i = 0; i < data.length; i++) {
      noise += brightness * (random() * 2 - 1 - noise);
      data[i] = sample(i / context.sampleRate, noise);
    }
    return audio;
  }
  const tone = (hz, t) => Math.sin(2 * Math.PI * hz * t);
  return {
    // Short intake, then a longer exhalation.
    breath: buffer(2, 0.14, (t, n) => n * (t < 0.8 ? 0.6 * tone(0.625, t) : tone(1 / 2.4, t - 0.8))),
    wind: buffer(2, 0.025, (t, n) => n * (1 + 0.15 * tone(1, t))),
    tyre: buffer(1, 0.3, (t, n) => n * (0.5 + 0.1 * tone(5, t))),
    chain: buffer(1, 0.5, (t, n) => (n + 0.25 * tone(138, t)) * (0.3 + 0.2 * tone(46, t))),
    freewheel: buffer(1, 0.85, (t, n) => n * Math.exp(-500 * (t % (1 / 24)))),
    shift: buffer(0.1, 0.75, (t, n) => n * Math.exp(-75 * (t % 0.05)) * 0.6),
    summit: buffer(1.2, 0, (t) => (tone(1046, t) + 0.4 * tone(2108, t)) * Math.exp(-5 * t) * 0.18),
    pass: buffer(0.4, 0.1, (t, n) => n * tone(1.25, t)),
  };
}

export function createRideAudio({ context, destination, random }) {
  const buffers = sounds(context, random);
  const active = new Set();
  const pass = new SprintPass();
  function play(name, output = destination, loop = false) {
    const source = context.createBufferSource();
    source.buffer = buffers[name];
    source.loop = loop;
    source.connect(output);
    source.onended = () => active.delete(source);
    active.add(source);
    source.start();
    return source;
  }
  const loops = ["breath", "chain", "freewheel", "wind", "tyre"].map((name) => {
    const level = context.createGain();
    level.gain.value = 0;
    level.connect(destination);
    return { name, level, source: play(name, level, true) };
  });
  return {
    play,
    checkPass(route, me, riders, sprinting) {
      if (pass.update(route, me, riders, sprinting)) play("pass");
    },
    update(reading) {
      const mix = rideSounds(reading);
      for (const { name, level, source } of loops) {
        level.gain.setTargetAtTime(mix[name], context.currentTime, name === "breath" ? 0.6 : 0.08);
        const rate = mix[`${name}Rate`]; // i18n-ok (playback parameter)
        if (rate) source.playbackRate.setTargetAtTime(rate, context.currentTime, 0.2);
      }
    },
    stop() {
      for (const source of active) source.stop();
      active.clear();
    },
  };
}
