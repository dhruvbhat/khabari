// src/lib/audioEngine.js
// Listener pipeline: iOS unlock, raw mic, chime/loudness clip gate, EV whine detector,
// half-duplex TTS, Media Session, Wake Lock. Audio stays in memory and is never stored.

import { createPcmRecorder } from './wav.js';

const TICK_MS = 50;
const TTS_TAIL_MS = 350;
const MIC_CONSTRAINTS = { noiseSuppression: false, echoCancellation: false, autoGainControl: false, channelCount: 1 };
const VOICE_LANG = { hi: 'hi-IN', hinglish: 'hi-IN', mr: 'mr-IN', te: 'te-IN', ta: 'ta-IN', en: 'en-IN' };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Strongest bin in [lowHz, highHz] and how far it stands above the band's median.
export function findTone(spectrum, binHz, lowHz, highHz) {
  const from = Math.max(1, Math.ceil(lowHz / binHz));
  const to = Math.min(spectrum.length - 1, Math.floor(highHz / binHz));
  let peak = from;
  for (let i = from + 1; i <= to; i++) if (spectrum[i] > spectrum[peak]) peak = i;
  const band = spectrum.slice(from, to + 1).sort();
  return { hz: peak * binHz, db: spectrum[peak], prominence: spectrum[peak] - band[band.length >> 1] };
}

// Rising 1-4 kHz tone: tonal, continuous, positive linear slope. Steady hum has no slope.
export function createWhineDetector({ windowMs = 600, minSlope = 150, cooldownMs = 5000 } = {}) {
  let frames = [];
  let quietUntil = 0;
  return {
    reset() { frames = []; },
    push(spectrum, binHz, now) {
      const tone = findTone(spectrum, binHz, 1000, 4000);
      frames.push({ t: now, hz: tone.hz, tonal: tone.prominence >= 18 && tone.db > -80 });
      frames = frames.filter((f) => now - f.t <= windowMs);
      if (now < quietUntil || now - frames[0].t < windowMs * 0.8) return false;

      const tonal = frames.filter((f) => f.tonal);
      if (tonal.length < frames.length * 0.8) return false;
      if (tonal.some((f, i) => i && Math.abs(f.hz - tonal[i - 1].hz) > 200)) return false;

      const n = tonal.length;
      const mt = tonal.reduce((s, f) => s + f.t, 0) / n;
      const mf = tonal.reduce((s, f) => s + f.hz, 0) / n;
      let stt = 0, stf = 0, sff = 0;
      for (const f of tonal) {
        stt += (f.t - mt) ** 2;
        stf += (f.t - mt) * (f.hz - mf);
        sff += (f.hz - mf) ** 2;
      }
      if (!stt || !sff) return false;
      const slope = (stf / stt) * 1000; // Hz per second
      if (slope < minSlope || (stf * stf) / (stt * sff) < 0.75) return false;

      quietUntil = now + cooldownMs;
      frames = [];
      return true;
    },
  };
}

// Decides when a clip starts (chime or sustained speech) and ends (1.5s drop / 20s).
// The noise floor is calibrated on start and then follows the room.
export function createSpeechGate({ dropMs = 1500, maxMs = 20000, chimeMs = 200, windowMs = 800, calibrateMs = 600 } = {}) {
  let floor = null;
  let calibration = null; // { since, levels }
  let active = null;
  let recent = [];
  let chime = null;
  const reset = () => { active = null; recent = []; chime = null; };
  return {
    reset,
    recalibrate() { floor = null; calibration = null; reset(); },
    push({ level, toneHz = null }, now) {
      if (floor === null) {
        if (level < -95) return null; // mic still warming up (digital silence)
        calibration ??= { since: now, levels: [] };
        calibration.levels.push(level);
        if (now - calibration.since < calibrateMs) return null;
        // Low percentile: stays on the room noise even if someone is already talking
        const sorted = calibration.levels.sort((a, b) => a - b);
        floor = Math.max(-90, Math.min(sorted[Math.floor(sorted.length * 0.1)], -45));
        calibration = null;
      }

      if (active) {
        active.peak = Math.max(level, active.peak - 0.05);
        const low = level < Math.max(floor + 5, active.peak - 18, -72);
        active.lowSince = low ? (active.lowSince ?? now) : null;
        const maxed = now - active.start >= maxMs;
        if (!maxed && !(low && now - active.lowSince >= dropMs)) return null;
        const event = { type: 'stop', reason: maxed ? 'max' : 'drop', trigger: active.trigger };
        floor = Math.max(-90, Math.min(level, -35)); // what is left is background
        reset();
        return event;
      }

      const audible = level > -65 && level > floor + 6;
      if (audible && toneHz) {
        if (!chime || Math.abs(toneHz - chime.hz) > chime.hz * 0.03) chime = { hz: toneHz, since: now };
      } else chime = null;

      // Speech has gaps between syllables: require half of the window to be loud, not all of it
      recent.push({ t: now, loud: level > -68 && level > floor + 8 });
      recent = recent.filter((f) => now - f.t <= windowMs);
      const sustained = now - recent[0].t >= windowMs * 0.8
        && recent.filter((f) => f.loud).length >= recent.length * 0.5;

      const trigger = chime && now - chime.since >= chimeMs ? 'chime' : sustained ? 'loud' : null;
      if (trigger) {
        active = { start: now, peak: level, lowSince: null, trigger };
        return { type: 'start', trigger };
      }
      floor += (level - floor) * (level < floor ? 0.2 : 0.005);
      return null;
    },
  };
}

function silentWavUrl() {
  const rate = 8000;
  const bytes = new Uint8Array(44 + rate).fill(128, 44);
  const view = new DataView(bytes.buffer);
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + rate, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate, true);
  view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, 'data'); view.setUint32(40, rate, true);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
}

export async function fetchSpeech(ctx, text, language, signal) {
  const res = await fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language }),
    signal: signal ?? AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`TTS ${res.status}`);
  const { audioBase64 } = await res.json();
  const bytes = Uint8Array.from(atob(audioBase64), (c) => c.charCodeAt(0));
  // Callback form: older iOS Safari has no promise-based decodeAudioData
  return new Promise((resolve, reject) => ctx.decodeAudioData(bytes.buffer, resolve, reject));
}

export function speakWithBrowser(text, language) {
  const synth = window.speechSynthesis;
  if (!synth) return Promise.resolve();
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = VOICE_LANG[language] || 'hi-IN';
    const timer = setTimeout(resolve, 2000 + text.length * 120); // iOS sometimes drops onend
    utterance.onend = utterance.onerror = () => { clearTimeout(timer); resolve(); };
    synth.speak(utterance);
  });
}

/**
 * createAudioEngine({ onClip(blob, info), onEvWhine(), onButton(action), onError(code, err), onState(state) })
 * Call unlock() from a tap handler first, then startMic().
 * Modes: 'off' | 'listen' (clip gate) | 'street' (clip gate + EV detector).
 */
export function createAudioEngine({ onClip, onEvWhine, onButton, onError, onState } = {}) {
  let ctx, bus, micGain, analyser, recorder, keepAlive, timer, spectrum, samples;
  let stream = null;
  let capture = null; // trigger of the clip being recorded
  let wakeLock = null;
  let wantWakeLock = false;
  let mode = 'off';
  let micHolds = 0;
  let speaking = false;
  let speechId = 0;
  let speechSource = null;
  const gate = createSpeechGate();
  const whine = createWhineDetector();

  function buildGraph() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    ctx = new Ctx();
    bus = ctx.createGain(); // mic and demo audio both enter here
    micGain = ctx.createGain();
    micGain.connect(bus);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 4096;
    analyser.smoothingTimeConstant = 0.1;
    bus.connect(analyser);
    const sink = ctx.createGain(); // keeps Safari pulling the analyser without audible output
    sink.gain.value = 0;
    analyser.connect(sink).connect(ctx.destination);
    recorder = createPcmRecorder(ctx, bus, () => mode !== 'off' && !speaking);
    spectrum = new Float32Array(analyser.frequencyBinCount);
    samples = new Float32Array(analyser.fftSize);
  }

  // Must run synchronously inside a user gesture (iOS Safari).
  function unlock() {
    if (!ctx) {
      if (navigator.audioSession) navigator.audioSession.type = 'play-and-record';
      buildGraph();
      keepAlive = new Audio(silentWavUrl()); // a playing media element enables Media Session
      keepAlive.loop = true;
      keepAlive.setAttribute('playsinline', '');
      window.speechSynthesis?.speak(new SpeechSynthesisUtterance(''));
      document.addEventListener('visibilitychange', onVisible);
      timer = setInterval(tick, TICK_MS);
    }
    const blip = ctx.createBufferSource();
    blip.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    blip.connect(ctx.destination);
    blip.start();
    const resumed = ctx.resume();
    keepAlive.play().catch(() => {});
    bindMediaSession();
    requestWakeLock();
    return resumed;
  }

  function bindMediaSession() {
    const session = navigator.mediaSession;
    if (!session) return;
    if (window.MediaMetadata) session.metadata = new window.MediaMetadata({ title: 'Khabari', artist: 'Voice assistant' });
    session.playbackState = 'playing';
    for (const action of ['play', 'pause', 'stop', 'nexttrack', 'previoustrack']) {
      try {
        session.setActionHandler(action, () => {
          keepAlive.play().catch(() => {});
          session.playbackState = 'playing';
          ctx.resume();
          onButton?.(action);
        });
      } catch { /* action unsupported on this browser */ }
    }
  }

  async function requestWakeLock() {
    wantWakeLock = true;
    if (!navigator.wakeLock || (wakeLock && !wakeLock.released)) return;
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch (err) { onError?.('wake-lock', err); }
  }

  function onVisible() {
    if (document.visibilityState !== 'visible') return;
    ctx.resume();
    keepAlive.play().catch(() => {});
    if (wantWakeLock) requestWakeLock();
  }

  async function startMic() {
    if (stream) return true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: MIC_CONSTRAINTS });
    } catch (err) {
      onError?.('mic-denied', err);
      return false;
    }
    stream.getAudioTracks()[0].onended = () => { stopMic(); onError?.('mic-lost'); };
    stream.source = ctx.createMediaStreamSource(stream);
    stream.source.connect(micGain);
    applyMute();
    gate.recalibrate();
    return true;
  }

  function stopMic() {
    stream?.source?.disconnect();
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
  }

  function applyMute() {
    if (!ctx) return;
    micGain.gain.value = micHolds || speaking ? 0 : 1;
    bus.gain.value = speaking ? 0 : 1; // half-duplex also blocks injected demo audio
    stream?.getAudioTracks().forEach((track) => { track.enabled = !speaking; });
  }

  // Silences only the real mic (used while demo audio is injected). Returns release().
  function holdMic() {
    micHolds++;
    applyMute();
    let held = true;
    return () => {
      if (!held) return;
      held = false;
      micHolds--;
      applyMute();
    };
  }

  function startClip(trigger) {
    capture = trigger;
    recorder.start();
    onState?.('capturing');
  }

  function endClip(discard = false) {
    const trigger = capture;
    capture = null;
    if (!trigger) {
      if (discard) recorder?.reset();
      return;
    }
    const clip = discard ? recorder.reset() : recorder.stop();
    onState?.('idle');
    if (clip) onClip?.(clip.blob, { mimeType: clip.blob.type, durationMs: clip.durationMs, trigger });
  }

  function resetDetectors() {
    endClip(true);
    gate.reset();
    whine.reset();
  }

  function tick() {
    if (mode === 'off' || speaking || ctx.state !== 'running') return;
    const now = performance.now();
    analyser.getFloatTimeDomainData(samples);
    analyser.getFloatFrequencyData(spectrum);
    const binHz = ctx.sampleRate / analyser.fftSize;

    if (mode === 'street' && whine.push(spectrum, binHz, now)) {
      endClip(true);
      gate.reset();
      onEvWhine?.();
      return;
    }

    let sum = 0;
    for (const s of samples) sum += s * s;
    const level = 10 * Math.log10(sum / samples.length + 1e-10);
    const tone = findTone(spectrum, binHz, 350, 1600);
    const event = gate.push({ level, toneHz: tone.prominence >= 30 ? tone.hz : null }, now);
    if (event?.type === 'start') startClip(event.trigger);
    else if (event?.type === 'stop') endClip();
  }

  function setMode(next) {
    if (next === mode) return;
    mode = next;
    resetDetectors();
  }

  function playSpeech(buffer) {
    return new Promise((resolve) => {
      speechSource = ctx.createBufferSource();
      speechSource.buffer = buffer;
      speechSource.connect(ctx.destination);
      speechSource.onended = resolve;
      speechSource.start();
    });
  }

  function haltSpeech() {
    try { speechSource?.stop(); } catch { /* already stopped */ }
    speechSource = null;
    window.speechSynthesis?.cancel();
  }

  // A new call interrupts the current one. urgent = vibrate and speak twice.
  // local = skip /api/tts and use the browser voice (for sub-second hazard warnings).
  async function speak(text, { language = 'hi', urgent = false, local = false } = {}) {
    if (!text || !ctx) return;
    const id = ++speechId;
    haltSpeech();
    speaking = true;
    applyMute();
    resetDetectors();
    onState?.('speaking');
    if (urgent) navigator.vibrate?.([300, 100, 300]);

    let buffer = null;
    if (!local && navigator.onLine !== false) {
      try { buffer = await fetchSpeech(ctx, text, language); } catch (err) { onError?.('tts-fallback', err); }
    }
    for (let i = 0; i < (urgent ? 2 : 1) && id === speechId; i++) {
      await (buffer ? playSpeech(buffer) : speakWithBrowser(text, language));
    }

    await sleep(TTS_TAIL_MS);
    if (id !== speechId) return; // a newer speak() owns the mute now
    speaking = false;
    applyMute();
    onState?.('idle');
  }

  function stopSpeaking() {
    speechId++;
    haltSpeech();
    speaking = false;
    applyMute();
  }

  async function destroy() {
    stopSpeaking();
    setMode('off');
    stopMic();
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
    wantWakeLock = false;
    await wakeLock?.release().catch(() => {});
    if (navigator.mediaSession) navigator.mediaSession.playbackState = 'none';
    keepAlive?.pause();
    await ctx?.close();
    ctx = null;
  }

  return {
    unlock, startMic, stopMic, setMode, speak, stopSpeaking, holdMic, destroy,
    get context() { return ctx; },
    get input() { return bus; },
    get isSpeaking() { return speaking; },
    get hasMic() { return !!stream; },
  };
}
