// src/lib/wav.js — in-memory PCM capture to 16 kHz mono WAV. Nothing is stored.

const RATE = 16000;
const PREROLL_S = 0.7;
const MAX_GAIN = 8;

export function resample(input, fromRate, toRate = RATE) {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const at = i * ratio;
    if (ratio > 1) { // average the window (cheap anti-alias)
      const end = Math.min(input.length, Math.floor(at + ratio));
      let sum = 0;
      for (let j = Math.floor(at); j < end; j++) sum += input[j];
      out[i] = sum / (end - Math.floor(at));
    } else { // 8 kHz Bluetooth HFP: interpolate up
      const j = Math.floor(at);
      out[i] = input[j] + ((input[j + 1] ?? input[j]) - input[j]) * (at - j);
    }
  }
  return out;
}

export function encodeWav(samples, rate = RATE) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, samples.length * 2, true);
  // Lift quiet speech towards full scale without blowing up pure noise
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const gain = peak ? Math.max(1, Math.min(MAX_GAIN, 0.8 / peak)) : 1;
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s * gain)) * 0x7fff, true));
  return new Blob([view.buffer], { type: 'audio/wav' });
}

// Collects PCM from `source`. While not recording it keeps a short pre-roll so onsets survive.
export function createPcmRecorder(ctx, source, isLive) {
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const sink = ctx.createGain();
  sink.gain.value = 0;
  source.connect(node);
  node.connect(sink).connect(ctx.destination);
  let chunks = [];
  let recording = false;

  node.onaudioprocess = (e) => {
    if (!isLive()) return;
    chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    if (!recording) {
      const keep = Math.ceil((PREROLL_S * ctx.sampleRate) / 4096);
      if (chunks.length > keep) chunks = chunks.slice(-keep);
    }
  };

  return {
    start() { recording = true; },
    reset() { recording = false; chunks = []; },
    stop() {
      const pcm = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
      let at = 0;
      for (const c of chunks) { pcm.set(c, at); at += c.length; }
      this.reset();
      if (!pcm.length) return null;
      const out = resample(pcm, ctx.sampleRate);
      return { blob: encodeWav(out), durationMs: (out.length / RATE) * 1000 };
    },
  };
}
