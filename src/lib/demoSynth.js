// src/lib/demoSynth.js
// In-browser demo audio: background track, PA chime, crowd bed, EV whine, traffic hum and
// 7 scripted PA scenarios. Demo sounds play aloud AND feed engine.input (the listener).
// Speech comes from /api/tts; if that fails it is spoken by the browser and the script text
// is handed to onTranscript, because speechSynthesis output cannot be captured.

import { fetchSpeech, speakWithBrowser } from './audioEngine.js';

const say = (language, text) => ({ language, text });

// Each scenario is a list of rounds; each round becomes one captured clip.
export const SCENARIOS = [
  {
    id: 'tamil_chennai',
    label: 'Tamil PA (Chennai)',
    trainId: 'chennai_express',
    rounds: [[
      say('ta', 'பயணிகளின் கவனத்திற்கு. வண்டி எண் 12163 சென்னை எக்ஸ்பிரஸ் நடைமேடை எண் மூன்றுக்கு வருகிறது.'),
    ]],
  },
  {
    id: 'other_train',
    label: 'Other train',
    rounds: [[
      say('hi', 'यात्रीगण ध्यान दें। विरार फास्ट लोकल प्लेटफॉर्म नंबर चार पर आ रही है।'),
      say('en', 'Virar fast local is arriving on platform number four.'),
      say('mr', 'विरार फास्ट लोकल फलाट क्रमांक चार वर येत आहे.'),
    ]],
  },
  {
    id: 'countdown',
    label: 'Shrinking countdown (3x)',
    rounds: [
      [say('hi', 'बोरीवली फास्ट लोकल प्लेटफॉर्म नंबर दो पर पाँच मिनट में आएगी।')],
      [say('en', 'Borivali fast local will arrive on platform number two in three minutes.')],
      [say('mr', 'बोरीवली फास्ट लोकल फलाट क्रमांक दोन वर एक मिनिटात येईल.')],
    ],
  },
  {
    id: 'platform_change',
    label: 'Platform change',
    rounds: [[
      say('hi', 'कृपया ध्यान दें। बोरीवली फास्ट लोकल अब प्लेटफॉर्म नंबर पाँच पर आएगी।'),
      say('en', 'Borivali fast local will now arrive on platform number five.'),
      say('mr', 'बोरीवली फास्ट लोकल आता फलाट क्रमांक पाच वर येईल.'),
    ]],
  },
  {
    id: 'overlap',
    label: 'Two overlapping trains',
    overlap: true,
    rounds: [[
      say('hi', 'बोरीवली फास्ट लोकल प्लेटफॉर्म नंबर दो पर आ रही है।'),
      say('en', 'Virar fast local is arriving on platform number four.'),
    ]],
  },
  {
    id: 'train_next_stop',
    label: 'In-train: next stop',
    rounds: [[
      say('hi', 'अगला स्टेशन अंधेरी।'),
      say('en', 'Next station, Andheri.'),
      say('mr', 'पुढील स्टेशन अंधेरी.'),
    ]],
  },
  {
    id: 'train_platform_change',
    label: 'In-train: platform change',
    rounds: [[
      say('hi', 'यह गाड़ी बोरीवली में प्लेटफॉर्म नंबर नौ के बजाय प्लेटफॉर्म नंबर चार पर रुकेगी।'),
      say('en', 'At Borivali, this train will halt on platform number four instead of nine.'),
    ]],
  },
  {
    id: 'off_route',
    label: 'Off-route stop',
    rounds: [[
      say('hi', 'अगला स्टेशन कुर्ला।'),
      say('en', 'Next station, Kurla.'),
      say('mr', 'पुढील स्टेशन कुर्ला.'),
    ]],
  },
];

export function createDemoSynth(engine, { onTranscript } = {}) {
  let noise = null;
  let music = null;
  let traffic = null;
  let run = null; // current scenario: AbortController
  const live = new Set(); // all running sources, for stopAll()
  const voices = new Set(); // PA speech sources, for stopScenario()

  const ctx = () => engine.context;

  function noiseBuffer() {
    if (noise?.sampleRate === ctx().sampleRate) return noise;
    noise = ctx().createBuffer(1, ctx().sampleRate * 3, ctx().sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return noise;
  }

  // Output node heard by the user and, unless local, by the listener.
  function channel(level = 1, { local = false } = {}) {
    const out = ctx().createGain();
    out.gain.value = level;
    out.connect(ctx().destination);
    if (!local) out.connect(engine.input);
    return out;
  }

  function track(source, onDone) {
    live.add(source);
    source.onended = () => { live.delete(source); onDone?.(); };
    return source;
  }

  function tone(out, { type = 'sine', from, to = from, at = 0, dur, peak, attack = 0.02 }) {
    const t = ctx().currentTime + at;
    const osc = track(ctx().createOscillator());
    const gain = ctx().createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + attack);
    gain.gain.setValueAtTime(peak, t + dur * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + dur);
    return osc;
  }

  function loopNoise(out, type, frequency, q = 0.7) {
    const src = track(ctx().createBufferSource());
    const filter = ctx().createBiquadFilter();
    src.buffer = noiseBuffer();
    src.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    src.connect(filter).connect(out);
    src.start();
    return src;
  }

  // Four-note railway PA chime; resolves when it has finished.
  function playChime() {
    const out = channel();
    const release = engine.holdMic();
    [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) => {
      tone(out, { from: hz, at: i * 0.35, dur: 0.5, peak: 0.35 });
    });
    return new Promise((resolve) => setTimeout(() => { release(); resolve(); }, 1600));
  }

  function startCrowd(level = 0.05) {
    const out = channel(level);
    const sources = [loopNoise(out, 'bandpass', 500), loopNoise(out, 'bandpass', 1200, 1.5)];
    return () => {
      sources.forEach((s) => { try { s.stop(); } catch { /* stopped */ } });
      out.disconnect();
    };
  }

  // Sample "user media" the app pauses for alerts. Not fed to the listener.
  function startMusic() {
    if (music) return;
    const out = channel(0.12, { local: true });
    const notes = [261.63, 329.63, 392, 523.25, 440, 349.23, 392, 329.63];
    let step = 0;
    const next = () => {
      tone(out, { type: 'triangle', from: notes[step % notes.length], dur: 0.4, peak: 0.5 });
      if (step % 4 === 0) tone(out, { from: notes[step % notes.length] / 2, dur: 1.2, peak: 0.4 });
      step++;
    };
    music = { out, next, timer: setInterval(next, 350) };
  }

  function pauseMusic() {
    if (!music?.timer) return;
    clearInterval(music.timer);
    music.timer = null;
    music.out.gain.value = 0;
  }

  function resumeMusic() {
    if (!music || music.timer) return;
    music.out.gain.value = 0.12;
    music.timer = setInterval(music.next, 350);
  }

  function stopMusic() {
    pauseMusic();
    music?.out.disconnect();
    music = null;
  }

  // EV motor whine: 1.1 -> 3.6 kHz while getting louder.
  function playEvWhine(seconds = 3) {
    const out = channel(0.0001);
    const t = ctx().currentTime;
    out.gain.exponentialRampToValueAtTime(0.1, t + 0.2);
    out.gain.exponentialRampToValueAtTime(0.5, t + seconds);
    const release = engine.holdMic();
    const main = tone(out, { from: 1100, to: 3600, dur: seconds, peak: 0.6 });
    tone(out, { from: 2200, to: 7200, dur: seconds, peak: 0.05 });
    main.onended = () => { live.delete(main); release(); };
  }

  // Constant low rumble that must NOT trigger the EV detector.
  function startTraffic() {
    if (traffic) return;
    const out = channel(0.25);
    const release = engine.holdMic();
    const sources = [loopNoise(out, 'lowpass', 250)];
    for (const hz of [78, 117]) sources.push(tone(out, { type: 'sawtooth', from: hz, dur: 600, peak: 0.15 }));
    traffic = { out, sources, release };
  }

  function stopTraffic() {
    if (!traffic) return;
    traffic.sources.forEach((s) => { try { s.stop(); } catch { /* stopped */ } });
    traffic.out.disconnect();
    traffic.release();
    traffic = null;
  }

  // Horn-loudspeaker colouring: band-limited with a short echo.
  function paSpeaker() {
    const input = ctx().createBiquadFilter();
    input.type = 'bandpass';
    input.frequency.value = 1400;
    input.Q.value = 0.5;
    const out = channel(1.4);
    const delay = ctx().createDelay();
    const echo = ctx().createGain();
    delay.delayTime.value = 0.11;
    echo.gain.value = 0.25;
    input.connect(out);
    input.connect(delay).connect(echo).connect(out);
    echo.connect(delay);
    return { input, close: () => { echo.disconnect(); out.disconnect(); } };
  }

  const wait = (ms, signal) => new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });

  function playBuffer(buffer, out, at = 0) {
    return new Promise((resolve) => {
      const src = track(ctx().createBufferSource(), () => { voices.delete(src); resolve(); });
      voices.add(src);
      src.buffer = buffer;
      src.connect(out);
      src.start(ctx().currentTime + at);
    });
  }

  async function playRound(parts, overlap, signal) {
    // Fetch before the chime so no silent gap splits the clip
    const buffers = await Promise.all(
      parts.map((p) => fetchSpeech(ctx(), p.text, p.language).catch(() => null)),
    );
    if (signal.aborted) return false;

    const routed = buffers.every(Boolean);
    const release = engine.holdMic();
    const stopCrowd = startCrowd();
    const pa = paSpeaker();
    try {
      await playChime();
      if (routed && overlap) {
        await Promise.all(buffers.map((b, i) => playBuffer(b, pa.input, i * 0.4)));
      } else {
        for (let i = 0; i < parts.length && !signal.aborted; i++) {
          if (routed) await playBuffer(buffers[i], pa.input);
          else await speakWithBrowser(parts[i].text, parts[i].language);
          await wait(300, signal);
        }
        if (!routed && !signal.aborted) {
          onTranscript?.(parts.map((p) => p.text).join(' '), parts[0].language);
        }
      }
      await wait(500, signal);
    } finally {
      stopCrowd();
      pa.close();
      release();
    }
    return routed;
  }

  // Resolves { id, routed }: routed=false means onTranscript carried the text instead.
  async function playScenario(id, { gapMs = 7000 } = {}) {
    const scenario = SCENARIOS.find((s) => s.id === id);
    if (!scenario) throw new Error(`Unknown scenario: ${id}`);
    stopScenario();
    const controller = new AbortController();
    run = controller;
    let routed = true;
    for (let i = 0; i < scenario.rounds.length && !controller.signal.aborted; i++) {
      if (i) await wait(gapMs, controller.signal);
      if (controller.signal.aborted) break;
      routed = (await playRound(scenario.rounds[i], scenario.overlap, controller.signal)) && routed;
    }
    return { id, routed };
  }

  function stopScenario() {
    if (!run) return;
    run.abort();
    run = null;
    window.speechSynthesis?.cancel();
    voices.forEach((s) => { try { s.stop(); } catch { /* stopped */ } });
  }

  function stopAll() {
    stopScenario();
    stopMusic();
    stopTraffic();
    live.forEach((s) => { try { s.stop(); } catch { /* stopped */ } });
  }

  return {
    playChime, startCrowd, startMusic, pauseMusic, resumeMusic, stopMusic,
    get isMusicPlaying() { return !!music?.timer; },
    playEvWhine, startTraffic, stopTraffic, playScenario, stopScenario, stopAll,
  };
}
