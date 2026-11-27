// src/lib/controller.js
// Wires audioEngine + demoSynth + fsm + API. Framework-free; React subscribes to the view state.

import { MOCK_TRAINS, findTrainById } from '../data/mockData.js';
import { createAudioEngine } from './audioEngine.js';
import { createDemoSynth } from './demoSynth.js';
import { KhabariFSM, STATES, getListFallback } from './fsm.js';
import { mentionsTarget, findNextStation, parsePlatformSwitch } from './announcements.js';
import { say as phrase, normLang } from './phrases.js';
import { wordCount } from './words.js';
import { transcribe, extract } from './api.js';

const SILENCE_MS = 10000;
const BOARD_PROMPT_MS = 5000;
const ALERT_MS = 12000;
const PROBLEM_REPEAT_MS = 60000;
const IN_TRAIN = new Set(['train_next_stop', 'train_platform_change', 'off_route']);

const store = (key, value) => {
  try {
    if (value === undefined) return localStorage.getItem(`khabari.${key}`);
    localStorage.setItem(`khabari.${key}`, value);
  } catch { /* storage blocked */ }
  return null;
};

export function createController() {
  const fsm = new KhabariFSM();
  const listeners = new Set();
  let view = { color: 'idle', mode: 'Tap to start', trip: '', alert: '' };

  let engine = null;
  let demo = null;
  let language = normLang(store('language'));
  let epoch = 0;            // bumps on barge-in/restart so stale network results are dropped
  let sayId = 0;
  let asking = false;       // button pressed: next clip is the user, not the PA
  let speaking = false;
  let capturing = false;
  let alerting = false;
  let station = null;
  let orderIdx = 0;
  let lastProblem = -Infinity;
  let paQueue = Promise.resolve();
  const seen = new Set();
  const timers = {};

  const watching = () => [STATES.PLATFORM_WATCH, STATES.JOURNEY_WATCH, STATES.STREET_WATCH].includes(fsm.state);
  const active = () => fsm.state !== STATES.IDLE && fsm.state !== STATES.ENDED;
  const expectsAnswer = () => asking || fsm.state === STATES.ONBOARDING || fsm.state === STATES.CONFIRMING || !!fsm.pendingOrder;
  const engineMode = () => (!active() ? 'off' : fsm.state === STATES.STREET_WATCH ? 'street' : 'listen');

  function render(patch = {}) {
    const color = alerting ? 'alert'
      : !active() ? 'idle'
      : asking || !watching() ? 'listening'
      : 'watching';
    const mode = {
      IDLE: 'Tap to start', ONBOARDING: 'Listening', CONFIRMING: 'Confirm', PLATFORM_WATCH: 'Platform watch',
      JOURNEY_WATCH: 'Journey watch', STREET_WATCH: 'Street mode', ENDED: 'Ended · tap to restart',
    }[fsm.state];
    const train = fsm.state === STATES.STREET_WATCH ? null : fsm.selectedTrain;
    const trip = train ? `${train.name}${station ? ` · next: ${station}` : ''}` : '';
    view = { ...view, ...patch, color, mode: asking ? 'Listening' : speaking ? `${mode} · speaking` : mode, trip };
    listeners.forEach((fn) => fn());
  }

  function clearTimers() {
    Object.values(timers).forEach(clearTimeout);
    alerting = false;
  }

  // ─── Speaking ──────────────────────────────────────────────────────────────
  async function speak(text, { urgent = false, chime = false, local = false } = {}) {
    if (!text || !engine) return;
    const id = ++sayId;
    clearTimeout(timers.silence);
    speaking = true;
    if (urgent) {
      alerting = true;
      clearTimeout(timers.alert);
      timers.alert = setTimeout(() => { alerting = false; render(); }, ALERT_MS);
    }
    render({ alert: text });
    demo.pauseMusic();
    if (chime) {
      engine.setMode('off'); // our own chime must not be captured
      await demo.playChime();
      if (id !== sayId) return;
    }
    await engine.speak(text, { language, urgent, local });
    if (id !== sayId) return;
    speaking = false;
    settle();
  }

  // Put the pipeline into the state the FSM now expects.
  function settle() {
    if (fsm.state === STATES.ENDED) return shutdown();
    engine.setMode(engineMode());
    if (fsm.state === STATES.PLATFORM_WATCH) demo.startMusic();
    else if (fsm.state !== STATES.JOURNEY_WATCH) demo.stopMusic();
    demo.resumeMusic();
    armSilence();
    render();
  }

  function armSilence(attempt = 0) {
    clearTimeout(timers.silence);
    if (!expectsAnswer()) return;
    timers.silence = setTimeout(async () => {
      if (capturing || speaking || !expectsAnswer()) return;
      asking = false;
      if (attempt >= 1) return render();
      await speak(engine.hasMic ? phrase(language, 'silence') : phrase(language, 'micDead'));
      armSilence(attempt + 1);
    }, SILENCE_MS);
  }

  function shutdown() {
    clearTimers();
    asking = false;
    speaking = false;
    engine.setMode('off');
    engine.stopMic();
    demo.stopAll();
    render();
  }

  // Offline / server failure: say what is wrong and what to do, at most once a minute.
  function problem() {
    if (performance.now() - lastProblem < PROBLEM_REPEAT_MS) return;
    lastProblem = performance.now();
    const list = watching() && fsm.selectedTrain && fsm.state !== STATES.STREET_WATCH
      ? ` ${getListFallback(fsm.selectedTrain, language).text}` : '';
    speak(phrase(language, 'offline') + list);
  }

  // ─── Listening ─────────────────────────────────────────────────────────────
  async function onClip(blob) {
    const started = epoch;
    const direct = expectsAnswer();
    let result;
    try {
      result = await transcribe(blob);
    } catch {
      if (started === epoch) problem();
      return;
    }
    if (started !== epoch || !active()) return;
    const text = (result.transcript || '').trim();
    if (direct || fsm.isCommand(text)) handleUser(text, result.language);
    else if (text) queueAnnouncement(text);
  }

  function handleUser(text, detected) {
    // One-word answers are too short to switch the reply language on
    if (detected && wordCount(text) >= 2) {
      language = normLang(detected);
      store('language', language);
    }
    asking = false;
    const before = fsm.state;
    const { reply, urgent } = fsm.handleUtterance(text, language);
    if (before === STATES.CONFIRMING && fsm.state === STATES.PLATFORM_WATCH) store('train', fsm.selectedTrain.id);
    if (!fsm.selectedTrain) { seen.clear(); station = null; }
    speak(reply, { urgent });
  }

  function queueAnnouncement(text) {
    const started = epoch;
    paQueue = paQueue.then(() => (started === epoch ? announcement(text, started) : null)).catch(() => {});
  }

  async function announcement(text, started) {
    if (seen.has(text) || !fsm.selectedTrain) return;
    if (fsm.state === STATES.JOURNEY_WATCH) return journeyAnnouncement(text);
    if (fsm.state !== STATES.PLATFORM_WATCH || !mentionsTarget(text, fsm.selectedTrain)) return;

    let result;
    try {
      result = await extract({
        transcript: text, targetTrain: fsm.selectedTrain.id, mode: fsm.state,
        lastState: fsm.lastAnnouncedState, mockTrains: MOCK_TRAINS, language,
      });
    } catch {
      if (started === epoch) problem();
      return;
    }
    if (started !== epoch || fsm.state !== STATES.PLATFORM_WATCH) return;
    seen.add(text);
    if (!result.spokenReply) return;

    fsm.recordAnnouncement(result, result.spokenReply);
    const spoken = speak(result.spokenReply, { urgent: result.urgent, chime: !result.urgent });
    // Count the delay from the end of the speech so the prompt never cuts it off
    if (result.status === 'arriving' && !result.time) {
      spoken.then(() => { if (started === epoch) armBoardPrompt(); });
    }
  }

  function armBoardPrompt() {
    clearTimeout(timers.board);
    timers.board = setTimeout(() => {
      if (fsm.state !== STATES.PLATFORM_WATCH) return;
      if (speaking || capturing) return armBoardPrompt();
      asking = true;
      speak(fsm.askBoarded(language).reply);
    }, BOARD_PROMPT_MS);
  }

  // Speaks only: platform switch, off-route, two stops left, next stop is the destination.
  function journeyAnnouncement(text) {
    seen.add(text);
    const train = fsm.selectedTrain;
    const { destination, stops } = train;
    const next = findNextStation(text);

    if (!next) {
      const change = mentionsTarget(text, train) && parsePlatformSwitch(text);
      if (!change) return;
      const reply = phrase(language, 'platformSwitch', destination, change.platform, change.oldPlatform);
      fsm.recordAnnouncement({ platform: change.platform, status: 'platform_change' }, reply);
      return speak(reply, { urgent: true });
    }

    station = next;
    render();
    const index = stops.indexOf(next);
    if (index < 0) return speak(phrase(language, 'offRoute', destination), { urgent: true });
    fsm.currentStopIdx = index;
    const remaining = stops.length - 1 - index;
    if (remaining === 0) return speak(phrase(language, 'nextStop', destination), { chime: true });
    if (remaining === 2) return speak(phrase(language, 'stopsLeft', remaining, destination), { chime: true });
  }

  // ─── Setup and user actions ────────────────────────────────────────────────
  // Must be called synchronously from a tap (iOS audio unlock).
  function wake() {
    if (!engine) {
      engine = createAudioEngine({
        onClip,
        onEvWhine: () => {
          const alert = fsm.handleEvAlert(language);
          // Browser voice: no network round trip, so the warning is immediate
          if (alert) speak(alert.reply, { urgent: true, local: true });
        },
        onButton: () => tap(),
        onError: (code) => { if (code === 'mic-lost' || code === 'no-recorder') speak(phrase(language, 'micDead'), { urgent: true }); },
        onState: (state) => {
          capturing = state === 'capturing';
          if (capturing) clearTimeout(timers.silence);
          render();
        },
      });
      demo = createDemoSynth(engine, { onTranscript: (text) => queueAnnouncement(text) });
    }
    engine.unlock();
  }

  function interrupt() {
    epoch++;
    sayId++;
    clearTimers();
    speaking = false;
    demo.stopScenario();
    engine.stopSpeaking();
    engine.setMode('off'); // drops any half-recorded PA clip
  }

  async function start({ chime = false } = {}) {
    wake();
    interrupt();
    demo.stopAll();
    fsm.reset();
    seen.clear();
    station = null;
    asking = false;
    const routine = findTrainById(store('train'));
    const question = routine
      ? fsm.offer(routine, language, 'routine').reply
      : phrase(language, 'whereTo');
    if (!routine) fsm.state = STATES.ONBOARDING;
    render();
    const started = epoch;
    const micOk = await engine.startMic();
    if (started !== epoch) return;
    if (chime) await demo.playChime();
    if (started !== epoch) return;
    speak(micOk ? question : phrase(language, 'micDead'), { urgent: !micOk });
  }

  // Full-screen tap or earphone button: start, or barge in and listen.
  async function tap() {
    wake();
    if (!active()) return start();
    interrupt();
    asking = true;
    demo.pauseMusic();
    render();
    navigator.vibrate?.(60);
    const started = epoch;
    const micOk = await engine.startMic();
    if (started !== epoch) return;
    if (!micOk) {
      asking = false;
      return speak(phrase(language, 'micDead'), { urgent: true });
    }
    if (navigator.onLine === false) {
      asking = false;
      lastProblem = -Infinity;
      return problem();
    }
    engine.setMode(engineMode());
    armSilence();
  }

  // ─── Demo drawer ───────────────────────────────────────────────────────────
  function exitStation() {
    wake();
    if (!active()) return;
    interrupt();
    demo.stopAll();
    asking = false;
    speak(fsm.end(language).reply);
  }

  // Demo PA needs a trip: keep the chosen train, else use Borivali Fast.
  function playAnnouncement(id) {
    wake();
    interrupt();
    asking = false;
    const train = fsm.selectedTrain || findTrainById('borivali_fast');
    const inTrain = IN_TRAIN.has(id);
    if (!inTrain) fsm.watch(train);
    else if (fsm.state !== STATES.JOURNEY_WATCH) { fsm.watch(train); fsm.board(); }
    settle();
    demo.playScenario(id);
  }

  function ensureStreet() {
    wake();
    interrupt();
    asking = false;
    if (fsm.state !== STATES.STREET_WATCH) fsm.enterStreet(language);
    fsm.pendingOrder = null;
    settle();
  }

  function playEv() {
    ensureStreet();
    demo.playEvWhine();
  }

  let humming = false;
  function toggleTraffic() {
    if (humming && fsm.state === STATES.STREET_WATCH) {
      humming = false;
      return demo.stopTraffic();
    }
    ensureStreet();
    humming = true;
    demo.startTraffic();
  }

  async function newOrder() {
    ensureStreet();
    const order = fsm.handleNewOrder(orderIdx++, language);
    const started = epoch;
    await engine.startMic();
    if (started === epoch) speak(order.reply, { chime: true });
  }

  const onOffline = () => { if (active()) { lastProblem = -Infinity; problem(); } };

  return {
    subscribe: (fn) => {
      listeners.add(fn);
      window.addEventListener('offline', onOffline);
      return () => listeners.delete(fn);
    },
    getView: () => view,
    tap,
    enterStation: () => start({ chime: true }),
    exitStation,
    playAnnouncement,
    playEv,
    toggleTraffic,
    newOrder,
  };
}
