// src/lib/controller.js
// Wires audioEngine + demoSynth + fsm + API. Framework-free; React subscribes to the view state.

import { MOCK_TRAINS, findTrainById } from '../data/mockData.js';
import { createAudioEngine } from './audioEngine.js';
import { createDemoSynth, SCENARIOS } from './demoSynth.js';
import { KhabariFSM, STATES, getListFallback } from './fsm.js';
import { mentionsTarget, journeyDecision, isArrival } from './announcements.js';
import { runUtterance } from './resolver.js';
import { say as phrase, normLang } from './phrases.js';
import { wordCount } from './words.js';
import { transcribe, extract, resolveStation } from './api.js';

const SILENCE_MS = 10000;
const BOARD_PROMPT_MS = 5000;
const ALERT_MS = 12000;
const PROBLEM_REPEAT_MS = 60000;
const LIST_STALE_MS = 60000;
const USER_LANGS = new Set(['hi', 'mr', 'te', 'en', 'hinglish']);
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
  let view = { color: 'idle', mode: 'Tap to start', trip: '', alert: '', heard: '', music: false };

  let engine = null;
  let demo = null;
  let userLanguage = normLang(store('language'));
  let epoch = 0;            // bumps on barge-in/restart so stale network results are dropped
  let sayId = 0;
  let turnId = 0;           // newest user utterance wins while the resolver is in flight
  let asking = false;       // button pressed: next clip is the user, not the PA
  let speaking = false;
  let capturing = false;
  let alerting = false;
  let station = null;
  let orderIdx = 0;
  let lastProblem = -Infinity;
  let paQueue = Promise.resolve();
  let silenceAttempt = 0;
  let musicPref = null;     // drawer toggle; null = automatic
  let list = { trainId: null, since: 0, read: false };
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
    view = { ...view, ...patch, music: !!demo?.isMusicPlaying, color, mode: asking ? 'Listening' : speaking ? `${mode} · speaking` : mode, trip };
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
    render();
    if (chime) {
      engine.setMode('off'); // our own chime must not be captured
      await demo.playChime();
      if (id !== sayId) return;
    }
    try {
      await engine.speak(text, { language: userLanguage, urgent, local });
    } catch { /* settle() must still run so music and mic recover */ }
    if (id !== sayId) return;
    speaking = false;
    settle();
  }

  // Put the pipeline into the state the FSM now expects.
  function settle() {
    if (fsm.state === STATES.ENDED) return shutdown();
    engine.setMode(engineMode());
    applyMusic();
    trackList();
    armSilence();
    render();
  }

  function applyMusic() {
    if (speaking || musicPref === false) return demo.pauseMusic();
    if (musicPref || fsm.state === STATES.PLATFORM_WATCH) demo.startMusic();
    else if (fsm.state !== STATES.JOURNEY_WATCH) demo.stopMusic();
    demo.resumeMusic();
  }

  // Restart the staleness clock whenever a different trip starts being watched
  function trackList() {
    const trainId = fsm.state === STATES.PLATFORM_WATCH ? fsm.selectedTrain.id : null;
    if (trainId !== list.trainId) list = { trainId, since: performance.now(), read: false };
  }

  // No PA about the train for 60s: read the mock list once. A heard PA always overrides it.
  function checkList() {
    if (fsm.state !== STATES.PLATFORM_WATCH || list.trainId !== fsm.selectedTrain.id) return;
    if (speaking || capturing || asking || list.read || fsm.lastAnnouncedState) return;
    if (performance.now() - list.since < LIST_STALE_MS) return;
    const { text, trains } = getListFallback(fsm.selectedTrain, userLanguage);
    list.read = true;
    if (trains.length) speak(text);
  }

  function armSilence(attempt = 0) {
    silenceAttempt = attempt;
    clearTimeout(timers.silence);
    if (!expectsAnswer()) return;
    timers.silence = setTimeout(async () => {
      if (capturing || speaking || !expectsAnswer()) return;
      asking = false;
      if (attempt >= 1) return render();
      await speak(engine.hasMic ? phrase(userLanguage, 'silence') : phrase(userLanguage, 'micDead'));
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
    musicPref = null;
    render();
  }

  // Offline / server failure: say what is wrong and what to do, at most once a minute.
  function problem() {
    if (performance.now() - lastProblem < PROBLEM_REPEAT_MS) return;
    lastProblem = performance.now();
    const list = watching() && fsm.selectedTrain && fsm.state !== STATES.STREET_WATCH
      ? ` ${getListFallback(fsm.selectedTrain, userLanguage).text}` : '';
    speak(phrase(userLanguage, 'offline') + list);
  }

  // ─── Listening ─────────────────────────────────────────────────────────────
  async function onClip(blob) {
    const started = epoch;
    const direct = expectsAnswer();
    let result;
    try {
      result = await transcribe(blob);
    } catch (err) {
      render({ heard: `STT error: ${err.message}` });
      if (started === epoch) problem();
      return;
    }
    const text = (result.transcript || '').trim();
    render({ heard: `[${result.language || '?'}] ${text || '(empty)'}` });
    if (started !== epoch || !active()) return;
    // A noise-only clip is not an answer: keep listening instead of asking again
    if (!text) return armSilence(silenceAttempt);
    if (direct || fsm.isCommand(text)) handleUser(text, result.language);
    else queueAnnouncement(text);
  }

  async function handleUser(text, detected) {
    // One-word answers are too short to switch the reply language on
    const sentence = wordCount(text) >= 2;
    const heard = USER_LANGS.has(detected) && sentence;
    if (heard) {
      userLanguage = normLang(detected);
      store('language', userLanguage);
    }
    asking = false;
    const started = epoch;
    const turn = ++turnId;
    const before = fsm.state;
    const resolve = async (utterance) => {
      const result = await resolveStation(utterance, userLanguage);
      // STT gave no usable language: trust the resolver's
      if (!heard && sentence && USER_LANGS.has(result.detectedLanguage)) userLanguage = normLang(result.detectedLanguage);
      return result;
    };
    const answer = await runUtterance(fsm, text, () => userLanguage, resolve, {
      isStale: () => started !== epoch || turn !== turnId,
      onWait: () => { clearTimeout(timers.silence); engine.setMode('off'); },
    });
    if (!answer) return;
    if (before === STATES.CONFIRMING && fsm.state === STATES.PLATFORM_WATCH && !fsm.selectedTrain.dynamic) store('train', fsm.selectedTrain.id);
    if (!fsm.selectedTrain) { seen.clear(); station = null; }
    speak(answer.reply, { urgent: answer.urgent });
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
        lastState: fsm.lastAnnouncedState, userLanguage,
        mockTrains: fsm.selectedTrain.dynamic ? [...MOCK_TRAINS, fsm.selectedTrain] : MOCK_TRAINS,
      });
    } catch {
      if (started === epoch) problem();
      return;
    }
    if (started !== epoch || fsm.state !== STATES.PLATFORM_WATCH) return;
    seen.add(text);

    let spoken = Promise.resolve();
    if (result.spokenReply) {
      fsm.recordAnnouncement(result, result.spokenReply);
      spoken = speak(result.spokenReply, { urgent: result.urgent, chime: !result.urgent });
    }
    // A repeat stays silent but still counts as an arrival.
    // The delay starts after the speech so the prompt never cuts it off.
    if (isArrival(text, result)) spoken.then(() => { if (started === epoch) armBoardPrompt(); });
  }

  function armBoardPrompt() {
    clearTimeout(timers.board);
    timers.board = setTimeout(() => {
      if (fsm.state !== STATES.PLATFORM_WATCH || fsm.awaitingBoard) return;
      if (speaking || capturing) return armBoardPrompt();
      asking = true;
      speak(fsm.askBoarded(userLanguage).reply);
    }, BOARD_PROMPT_MS);
  }

  function journeyAnnouncement(text) {
    seen.add(text);
    const decision = journeyDecision(text, fsm.selectedTrain, userLanguage);
    if (decision.station) {
      station = decision.station;
      render();
    }
    if (decision.index >= 0) fsm.currentStopIdx = decision.index;
    if (decision.record) fsm.recordAnnouncement(decision.record, decision.reply);
    if (decision.reply) speak(decision.reply, { urgent: decision.urgent, chime: decision.chime });
  }

  // ─── Setup and user actions ────────────────────────────────────────────────
  // Must be called synchronously from a tap (iOS audio unlock).
  function wake() {
    if (!engine) {
      engine = createAudioEngine({
        onClip,
        onEvWhine: () => {
          const alert = fsm.handleEvAlert(userLanguage);
          // Browser voice: no network round trip, so the warning is immediate
          if (alert) speak(alert.reply, { urgent: true, local: true });
        },
        onButton: () => tap(),
        onError: (code) => { if (code === 'mic-lost') speak(phrase(userLanguage, 'micDead'), { urgent: true }); },
        onState: (state) => {
          capturing = state === 'capturing';
          if (capturing) clearTimeout(timers.silence);
          render();
        },
      });
      demo = createDemoSynth(engine, {
        onTranscript: (text) => {
          render({ heard: `[script] ${text}` });
          queueAnnouncement(text);
        },
      });
      setInterval(checkList, 5000);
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
    musicPref = null;
    fsm.reset();
    seen.clear();
    station = null;
    asking = false;
    const routine = findTrainById(store('train'));
    const question = routine
      ? fsm.offer(routine, userLanguage, 'routine').reply
      : phrase(userLanguage, 'whereTo');
    if (!routine) fsm.state = STATES.ONBOARDING;
    render();
    const started = epoch;
    const micOk = await engine.startMic();
    if (started !== epoch) return;
    if (chime) await demo.playChime();
    if (started !== epoch) return;
    speak(micOk ? question : phrase(userLanguage, 'micDead'), { urgent: !micOk });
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
      return speak(phrase(userLanguage, 'micDead'), { urgent: true });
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
    speak(fsm.end(userLanguage).reply);
  }

  // Demo PA needs a trip: keep the chosen train, else use Borivali Fast.
  function playAnnouncement(id) {
    wake();
    interrupt();
    asking = false;
    seen.clear(); // replaying a drawer clip must be processed again
    const { trainId } = SCENARIOS.find((s) => s.id === id);
    const train = trainId ? findTrainById(trainId) : fsm.selectedTrain || findTrainById('borivali_fast');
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
    if (fsm.state !== STATES.STREET_WATCH) fsm.enterStreet(userLanguage);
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
    const order = fsm.handleNewOrder(orderIdx++, userLanguage);
    const started = epoch;
    await engine.startMic();
    if (started === epoch) speak(order.reply, { chime: true });
  }

  function toggleMusic() {
    wake();
    musicPref = !demo.isMusicPlaying;
    applyMusic();
    render();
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
    toggleMusic,
  };
}
