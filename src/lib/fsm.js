// src/lib/fsm.js
// Deterministic FSM for Khabari voice assistant.
// States: IDLE → ONBOARDING → CONFIRMING → PLATFORM_WATCH → JOURNEY_WATCH → STREET_WATCH → ENDED
// Owns local replies (hi/en/te/mr). PA announcement replies come from /api/extract.

import { MOCK_TRAINS, MOCK_ORDERS, findTrainById, findTrainByNumber } from '../data/mockData.js';
import { normLang, say, trainName } from './phrases.js';
import { hasWord, isYes, isNo, wordCount, wordsOf, normalizeSpeed, speedOf } from './words.js';

export const STATES = {
  IDLE:           'IDLE',
  ONBOARDING:     'ONBOARDING',
  CONFIRMING:     'CONFIRMING',
  PLATFORM_WATCH: 'PLATFORM_WATCH',
  JOURNEY_WATCH:  'JOURNEY_WATCH',
  STREET_WATCH:   'STREET_WATCH',
  ENDED:          'ENDED',
};

// ─── Phonetic fuzzy matcher ───────────────────────────────────────────────────
export function phoneticKey(str) {
  return String(str)
    .toLowerCase()
    .normalize('NFC')
    .replace(/\u200c|\u200d/g, '')
    .replace(/[^\p{L}\p{M}\p{N}_\s]/gu, ' ')
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/ph/g, 'f')
    .replace(/(\p{L})\1+/gu, '$1')
    .trim()
    .replace(/\s+/g, ' ');
}

function editDistance(a, b) {
  if (a === b) return 0;
  const la = a.length, lb = b.length;
  if (la === 0) return lb;
  if (lb === 0) return la;
  const dp = Array.from({ length: la + 1 }, (_, i) => i);
  for (let j = 1; j <= lb; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= la; i++) {
      const temp = dp[i];
      dp[i] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[i], dp[i - 1]);
      prev = temp;
    }
  }
  return dp[la];
}

function scoreAlias(qk, alias) {
  const ak = phoneticKey(alias);
  if (!qk || !ak) return 0;
  if (qk.includes(ak) || (qk.length >= 4 && ak.includes(qk))) return 0.95;
  return Math.max(0, 1 - editDistance(qk, ak) / Math.max(qk.length, ak.length));
}

const MATCH_THRESHOLD = 0.65;
export const CONFIDENT_SCORE = 0.8; // below this the pan-India resolver is asked

// Destinations that run both fast and slow locals
const SPLIT_DESTINATIONS = {
  borivali: ['borivali', 'borivli', 'बोरीवली', 'बोरिवली', 'బొరివలి', 'బొరీవలి', 'బోరివలి', 'బోరివలీ'],
  churchgate: ['churchgate', 'church gate', 'चर्चगेट', 'చర్చ్‌గేట్'],
  csmt: ['csmt', 'cst', 'सीएसएमटी', 'सीएसटी', 'సీఎస్ఎంటీ'],
};

// Words that describe a train but do not identify it
const TYPE_WORDS = ['express', 'exp', 'train', 'local', 'mail', 'एक्सप्रेस', 'एक्स', 'ट्रेन', 'गाड़ी', 'गाडी', 'लोकल',
  'ఎక్స్ప్రెస్', 'రైలు', 'ట్రైన్', 'எக்ஸ்பிரஸ்', 'விரைவு', 'ரயில்'];
const typeKeys = () => new Set(TYPE_WORDS.map(phoneticKey));
const coreOf = (key) => {
  const skip = typeKeys();
  return key.split(' ').filter((w) => !skip.has(w)).join(' ');
};

// ─── Trains outside the mock list ────────────────────────────────────────────
const clean = (list) => new Set(list.map((w) => w.normalize('NFC')));
const NOT_KINDS = clean(['train', 'ट्रेन', 'गाड़ी', 'गाडी', 'రైలు', 'ట్రైన్', 'ரயில்']);
const NAMED = clean(['rajdhani', 'shatabdi', 'duronto', 'राजधानी', 'शताब्दी', 'दुरंतो']);
const KINDS = clean([...TYPE_WORDS.filter((w) => !NOT_KINDS.has(w.normalize('NFC'))),
  'fast', 'slow', 'superfast', 'passenger', 'फास्ट', 'स्लो', 'मेल', 'ఫాస్ట్', 'స్లో']);
const FILLER = clean([...NOT_KINDS, 'my', 'i', 'am', 'is', 'in', 'on', 'the', 'a', 'it', 'its', 'want', 'to', 'go', 'taking', 'track',
  'meri', 'mera', 'mujhe', 'hai', 'ka', 'ki', 'se', 'jaana', 'jana', 'naa', 'gaadi', 'number',
  'मेरी', 'मेरा', 'मुझे', 'है', 'माझी', 'आहे', 'నా', 'என்']);

/** Build a trackable train from a spoken name or number that is not in mockData, else null. */
export function dynamicTrain(query) {
  const words = wordsOf(query).filter((w) => !FILLER.has(w));
  const number = words.find((w) => /^\d{5}$/.test(w)) ?? null;
  const named = words.some((w) => NAMED.has(w))
    || (words.some((w) => KINDS.has(w)) && words.some((w) => !KINDS.has(w)));
  if ((!named && !number) || words.length > 6) return null;

  const name = words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  const skip = typeKeys();
  const core = words.filter((w) => !skip.has(phoneticKey(w))).join(' ');
  return {
    id: `custom:${name}`, dynamic: true, name, number, destination: name,
    type: words.some((w) => ['local', 'fast', 'slow', 'लोकल'].includes(w)) ? 'local' : 'express',
    platform: null, delayMinutes: null, stops: [],
    aliases: { latin: [name, core].filter(Boolean), devanagari: [], telugu: [] },
  };
}

/** matchTrain(query) -> { train, score, tie } | null */
export function matchTrain(query) {
  if (!query || typeof query !== 'string') return null;
  const numMatch = query.match(/\b\d{5}\b/);
  if (numMatch) {
    const t = findTrainByNumber(numMatch[0]);
    return t ? { train: t, score: 1.0, tie: false } : null;
  }

  const speed = speedOf(query);
  const qk = phoneticKey(normalizeSpeed(query));
  const results = MOCK_TRAINS.filter((train) => !speed || !train.subtype || train.subtype === speed).map((train) => {
    const aliases = [...Object.values(train.aliases).flat(), train.name, train.number].filter(Boolean);
    // Compare identifying words only, so "Pune Express" cannot match "Chennai Express"
    return { train, score: Math.max(...aliases.map((a) => scoreAlias(coreOf(qk), coreOf(phoneticKey(a))))) };
  }).sort((a, b) => b.score - a.score);

  const [top, second] = results;
  if (!top || top.score < MATCH_THRESHOLD) return null;
  return { train: top.train, score: top.score, tie: !!second && top.score - second.score < 0.05 };
}

/** Destination key when it is named without saying fast or slow, else null. */
export function needsFastSlowClarification(query) {
  if (!query || speedOf(query) || /\d{5}|express|एक्सप्रेस/i.test(query)) return null;
  const q = ` ${phoneticKey(query)} `;
  return Object.keys(SPLIT_DESTINATIONS).find((key) =>
    SPLIT_DESTINATIONS[key].some((d) => q.includes(` ${phoneticKey(d)} `))) ?? null;
}

// ─── Trips built from the pan-India resolver ─────────────────────────────────
const SCRIPTS = { devanagari: /\p{Script=Devanagari}/u, telugu: /\p{Script=Telugu}/u, tamil: /\p{Script=Tamil}/u };
const SPEED_LABEL = { fast: ['Fast', 'फास्ट', 'ఫాస్ట్'], slow: ['Slow', 'स्लो', 'స్లో'] };

/** Mock train that the resolver result refers to, if any. */
function mockFor(res, subtype) {
  if (res.trainNumber) return findTrainByNumber(res.trainNumber);
  if (!subtype) return null;
  const names = [res.canonicalName, res.stationCode].filter(Boolean).map(phoneticKey);
  return MOCK_TRAINS.find((t) => t.subtype === subtype && names.includes(phoneticKey(t.destination))) ?? null;
}

export function tripFromResolution(res, subtype = res.subtype) {
  const [latinSpeed, devSpeed, teSpeed] = SPEED_LABEL[subtype] ?? [];
  const name = latinSpeed && !speedOf(res.canonicalName) ? `${res.canonicalName} ${latinSpeed}` : res.canonicalName;
  const all = [res.canonicalName, ...(res.aliases || [])].filter(Boolean);
  const aliases = { latin: [], devanagari: [], telugu: [], tamil: [], other: [] };
  for (const alias of all) {
    const script = Object.keys(SCRIPTS).find((k) => SCRIPTS[k].test(alias))
      ?? (/\p{Script=Latin}|\d/u.test(alias) ? 'latin' : 'other');
    aliases[script].push(alias);
  }
  // The first alias of a script is what gets spoken, so it carries the speed too
  for (const [script, label] of [['devanagari', devSpeed], ['telugu', teSpeed]]) {
    const first = aliases[script][0];
    if (label && first && !speedOf(first)) aliases[script].unshift(`${first} ${label}`);
  }
  return {
    id: `resolved:${name}`, dynamic: true, kind: res.kind, name, subtype: subtype ?? null,
    type: res.kind === 'local' ? 'local' : 'express',
    number: res.trainNumber ?? null, stationCode: res.stationCode ?? null,
    destination: res.canonicalName, platform: null, delayMinutes: null, stops: [], aliases,
  };
}

// ─── "List ke hisaab se" fallback ────────────────────────────────────────────
export function getListFallback(targetTrain, language = 'hi') {
  const trains = targetTrain
    ? MOCK_TRAINS.filter((t) => t.id === targetTrain.id || t.destination === targetTrain.destination)
    : MOCK_TRAINS;
  if (!trains.length) return { text: say(language, 'noAnnouncement'), trains };
  const lines = trains.map((t) => {
    const name = trainName(t, language);
    const late = t.delayMinutes > 0 ? say(language, 'listLate', t.delayMinutes) : '';
    return `${say(language, 'listItem', name, t.platform)}${late}`;
  });
  return { text: `${say(language, 'listPrefix')} ${lines.join('; ')}.`, trains };
}

// ─── Commands (BLUEPRINT §10) ────────────────────────────────────────────────
const COMMANDS = {
  repeat: /kya bola|kya hua|dobara bolo|repeat|phir se bolo|what did (you|they) say|क्या बोला|क्या हुआ|दोबारा|फिर से बोलो|काय म्हण|काय झाल|पुन्हा सांगा|ఏమన్నారు|ఏమి చెప్పారు|మళ్ళీ చెప్పు/i,
  platform: /kaun\s*sa platform|platform kya|which platform|what platform|platform batao|कौन\s*सा प्ल|प्लेटफ़?ॉर्म क्या|कोणत(ा|्या) (प्लॅटफॉर्म|फलाट)|कुठला (प्लॅटफॉर्म|फलाट)|ఏ ప్లాట్/i,
  late: /kitni late|kitna late|how late|delay kya|delay hai|कितनी लेट|कितना लेट|किती (उशीर|उशिरा|लेट)|ఎంత ఆలస్యం|ఎంత లేట్/i,
  nextTrain: /agli train|next train|agle train|अगली (ट्रेन|गाड़ी)|पुढची (ट्रेन|गाडी)|తదుపరి రైలు|తర్వాతి (రైలు|ట్రైన్)/i,
  change: /train badlo|change train|doosri train|gaadi badlo|ट्रेन बदलो|गाड़ी बदलो|दूसरी ट्रेन|(ट्रेन|गाडी) बदला|రైలు మార్చు|ట్రైన్ మార్చు/i,
  street: /street mode|cycle mode|saadak|cyclist|स्ट्रीट मोड|साइकिल मोड|सायकल मोड|స్ట్రీట్ మోడ్/i,
  stop: /band karo|band kar\b|\bexit\b|stop listening|\bbye\b|\bquit\b|बंद करो|बंद कर$|बंद करा|ఆపేయ్|ఆపు|బంద్/i,
};
const BOARDED = /chadh gaye|chadh gaya|i boarded|got on|on board|चढ़ गय|चढ गय|चढ़ गई|चढलो|चढले|ఎక్కాను/i;
const NEXT_STOP = /agla station|next (stop|station)|aage kya|अगला स्टेशन|पुढचे स्टेशन|पुढील स्टेशन|తదుపరి స్టేషన్/i;

// Two-way choice offered after two unclear inputs while selecting a train
const FIRST = ['pehli', 'pehla', 'pahli', 'first', 'पहली', 'पहला', 'पहिली', 'మొదటిది', 'మొదటిదా', 'మొదటి'];
const SECOND = ['doosri', 'dusri', 'doosra', 'dusra', 'second', 'दूसरी', 'दूसरा', 'दुसरी', 'రెండోది', 'రెండవది', 'రెండో'];
const CHOICES = { local: ['borivali_fast', 'borivali_slow'], express: ['telangana_express', 'dakshin_express'] };

export class KhabariFSM {
  constructor() {
    this.reset();
  }

  reset() {
    this.state              = STATES.IDLE;
    this.selectedTrain      = null;
    this.lastAnnouncedState = null;
    this.failCount          = 0;
    this.currentStopIdx     = null;
    this.pendingOrder       = null;
    this.pendingDestination = null;
    this.pendingResolution  = null;
    this.awaitingBoard      = false;
    this.choices            = null;
  }

  _go(newState) { this.state = newState; }

  _reply(lang, key, ...args) {
    return { reply: say(lang, key, ...args), urgent: false, nextMode: this.state };
  }

  _name(lang) {
    return this.selectedTrain ? trainName(this.selectedTrain, lang) : 'Khabari';
  }

  /** Short command that may be acted on without a button press. */
  isCommand(transcript) {
    const t = (transcript || '').trim();
    if (!t || wordCount(t) > 5) return false;
    if (this.awaitingBoard && (isYes(t) || isNo(t))) return true;
    return BOARDED.test(t) || Object.values(COMMANDS).some((re) => re.test(t));
  }

  /** handleUtterance(transcript, language) -> { reply, urgent, nextMode } */
  handleUtterance(transcript, language = 'hi') {
    const lang = normLang(language);
    const t = (transcript || '').trim();
    if (!t) return this.unclear(lang);

    if (this.choices && this.state === STATES.ONBOARDING) {
      const pick = hasWord(t, FIRST) ? 0 : hasWord(t, SECOND) ? 1 : -1;
      if (pick >= 0) return this.offer(this.choices[pick], lang);
    }

    const anytime = this._handleAnytime(t, lang);
    if (anytime) return anytime;

    switch (this.state) {
      case STATES.IDLE:           this._go(STATES.ONBOARDING); return this._handleOnboarding(t, lang);
      case STATES.ONBOARDING:     return this._handleOnboarding(t, lang);
      case STATES.CONFIRMING:     return this._handleConfirming(t, lang);
      case STATES.PLATFORM_WATCH: return this._handlePlatformWatch(t, lang);
      case STATES.JOURNEY_WATCH:  return NEXT_STOP.test(t) ? this._nextStopReply(lang) : this.unclear(lang);
      case STATES.STREET_WATCH:   return this._handleStreetWatch(t, lang);
      default:                    return this.end(lang);
    }
  }

  _handleAnytime(t, lang) {
    const train = this.selectedTrain;
    const last = this.lastAnnouncedState;

    if (COMMANDS.repeat.test(t)) {
      return last?.spokenReply
        ? { reply: last.spokenReply, urgent: false, nextMode: this.state }
        : this._reply(lang, 'noAnnouncement');
    }
    if (train && COMMANDS.platform.test(t)) {
      if ((last?.platform ?? train.platform) == null) return this._reply(lang, 'noAnnouncement');
      return this._reply(lang, 'platformIs', this._name(lang), last?.platform ?? train.platform);
    }
    if (train && COMMANDS.late.test(t)) {
      const delay = last?.delayMinutes ?? train.delayMinutes;
      if (delay == null) return this._reply(lang, 'noAnnouncement');
      return this._reply(lang, delay > 0 ? 'lateBy' : 'onTime', this._name(lang), delay);
    }
    if (COMMANDS.nextTrain.test(t)) {
      return { reply: getListFallback(train, lang).text, urgent: false, nextMode: this.state };
    }
    if (COMMANDS.change.test(t)) {
      this.reset();
      this._go(STATES.ONBOARDING);
      return this._reply(lang, 'whichTrain');
    }
    if (COMMANDS.street.test(t)) return this.enterStreet(lang);
    if (COMMANDS.stop.test(t)) {
      const reply = say(lang, 'bye', this._name(lang));
      this._go(STATES.ENDED);
      return { reply, urgent: false, nextMode: this.state };
    }
    return null;
  }

  // A miss returns { resolve, fallback }: the caller asks the resolver, then applyResolution().
  _needResolve(query) {
    const fuzzy = matchTrain(query);
    const fallback = dynamicTrain(query) ?? (fuzzy && !fuzzy.tie ? fuzzy.train : null);
    return { reply: null, urgent: false, nextMode: this.state, resolve: query, fallback };
  }

  _handleOnboarding(t, lang) {
    const speed = speedOf(t);
    if (this.pendingResolution && speed && wordCount(t) <= 2) {
      return this.applyResolution({ ...this.pendingResolution, subtype: speed }, t, lang);
    }
    const query = this.pendingDestination && speed && wordCount(t) <= 3 ? `${this.pendingDestination} ${speed}` : t;

    const split = needsFastSlowClarification(query);
    if (split) {
      this.pendingDestination = split;
      this.pendingResolution = null;
      return this._reply(lang, 'fastOrSlow');
    }

    const result = matchTrain(query);
    if (result && result.score >= CONFIDENT_SCORE) {
      if (result.tie) return this._reply(lang, 'whichRepeat');
      return this.offer(result.train, lang);
    }
    if (wordCount(query) <= 1 && (isYes(query) || isNo(query))) return this.unclear(lang);
    return this._needResolve(query);
  }

  /** Act on a resolver result for `query` (ONBOARDING or CONFIRMING). */
  applyResolution(res, query, language = 'hi') {
    const lang = normLang(language);
    if (!res?.recognized || !res.canonicalName) return this.rejectUtterance(lang);

    const subtype = speedOf(query) ?? res.subtype ?? null;
    const mock = mockFor(res, subtype);
    if (mock) return this.offer(mock, lang);

    if (res.needsFastSlow && !subtype) {
      this.pendingResolution = res;
      this.pendingDestination = null;
      this.selectedTrain = null;
      this._go(STATES.ONBOARDING);
      return this._reply(lang, 'fastOrSlow');
    }
    return this.offer(tripFromResolution(res, res.kind === 'express' ? null : subtype), lang);
  }

  /** Nothing usable was heard. While confirming, the first one re-asks. */
  rejectUtterance(language = 'hi') {
    const lang = normLang(language);
    if (this.state !== STATES.CONFIRMING || this.failCount >= 1) return this.unclear(lang);
    this.failCount += 1;
    return this._reply(lang, 'confirm', this._name(lang));
  }

  /** Ask the user to confirm a train. */
  offer(train, language = 'hi', key = 'confirm') {
    this.selectedTrain = train;
    this.failCount = 0;
    this.choices = null;
    this.pendingDestination = null;
    this.pendingResolution = null;
    this._go(STATES.CONFIRMING);
    return this._reply(normLang(language), key, trainName(train, normLang(language)));
  }

  _handleConfirming(t, lang) {
    if (isNo(t)) {
      this.selectedTrain = null;
      this.failCount = 0;
      this._go(STATES.ONBOARDING);
      return this._reply(lang, 'whichTrain');
    }
    if (isYes(t)) {
      this.watch(this.selectedTrain);
      return this._reply(lang, 'watching');
    }
    const retry = matchTrain(t);
    if (retry && !retry.tie && retry.score >= CONFIDENT_SCORE) return this.offer(retry.train, lang);
    return this._needResolve(t);
  }

  /** Start (or resume) platform watch for a train. */
  watch(train) {
    if (this.selectedTrain?.id !== train.id) this.lastAnnouncedState = null;
    this.selectedTrain = train;
    this.failCount = 0;
    this.currentStopIdx = null;
    this.awaitingBoard = false;
    this.pendingOrder = null;
    this._go(STATES.PLATFORM_WATCH);
  }

  askBoarded(language = 'hi') {
    this.awaitingBoard = true;
    return this._reply(normLang(language), 'boardedQ');
  }

  board() {
    this.awaitingBoard = false;
    this.currentStopIdx = 0;
    this._go(STATES.JOURNEY_WATCH);
  }

  _handlePlatformWatch(t, lang) {
    if (BOARDED.test(t) || (this.awaitingBoard && isYes(t) && !isNo(t))) {
      this.board();
      return this._reply(lang, 'journeyStarted');
    }
    if (this.awaitingBoard && isNo(t)) {
      this.awaitingBoard = false;
      return this._reply(lang, 'watching');
    }
    if (NEXT_STOP.test(t)) {
      this.board();
      return this._nextStopReply(lang);
    }
    return this.unclear(lang);
  }

  _nextStopReply(lang) {
    const { stops, destination } = this.selectedTrain;
    if (!stops.length) return this._reply(lang, 'noAnnouncement');
    const nextIdx = Math.min((this.currentStopIdx ?? 0) + 1, stops.length - 1);
    const remaining = stops.length - 1 - nextIdx;
    if (remaining === 0) return this._reply(lang, 'nextStop', destination);
    if (remaining <= 2) return this._reply(lang, 'stopsLeft', remaining, destination);
    return this._reply(lang, 'nextStop', stops[nextIdx]);
  }

  /** Remember what was actually spoken; unheard (null) facts keep their previous value. */
  recordAnnouncement(extract, spokenReply) {
    const prev = this.lastAnnouncedState || {};
    this.lastAnnouncedState = {
      platform:     extract.platform ?? prev.platform ?? null,
      status:       extract.status ?? prev.status ?? null,
      delayMinutes: extract.delayMinutes ?? prev.delayMinutes ?? null,
      time:         extract.time ?? prev.time ?? null,
      spokenReply,
    };
  }

  enterStreet(language = 'hi') {
    this.pendingOrder = null;
    this.awaitingBoard = false;
    this._go(STATES.STREET_WATCH);
    return this._reply(normLang(language), 'streetOn');
  }

  _handleStreetWatch(t, lang) {
    if (this.pendingOrder && isNo(t)) {
      this.pendingOrder = null;
      return this._reply(lang, 'orderNo');
    }
    if (this.pendingOrder && (isYes(t) || hasWord(t, ['lena', 'accept', 'लेना', 'घेतो']))) {
      const { pickup } = this.pendingOrder;
      this.pendingOrder = null;
      return this._reply(lang, 'orderYes', pickup);
    }
    return this.unclear(lang);
  }

  handleEvAlert(language = 'hi') {
    if (this.state !== STATES.STREET_WATCH) return null;
    return { ...this._reply(normLang(language), 'ev'), urgent: true };
  }

  handleNewOrder(orderIdx = 0, language = 'hi') {
    if (this.state !== STATES.STREET_WATCH) return null;
    const lang = normLang(language);
    const order = MOCK_ORDERS[orderIdx % MOCK_ORDERS.length];
    this.pendingOrder = order;
    if (lang === 'hi') return { reply: order.spokenHindi, urgent: false, nextMode: this.state };
    return this._reply(lang, 'order', order.pickup, order.distanceKm);
  }

  /** Unclear input. 2nd failure while selecting offers two trains; otherwise reads the mock list. */
  unclear(language = 'hi') {
    const lang = normLang(language);
    this.failCount += 1;
    if (this.failCount >= 2) {
      this.failCount = 0;
      const selecting = this.state === STATES.ONBOARDING || this.state === STATES.CONFIRMING;
      if (selecting && !this.choices) {
        this.choices = CHOICES[this.selectedTrain?.type ?? 'local'].map(findTrainById);
        this.selectedTrain = null;
        this._go(STATES.ONBOARDING);
        return this._reply(lang, 'choose', ...this.choices.map((train) => trainName(train, lang)));
      }
      return { reply: getListFallback(this.selectedTrain, lang).text, urgent: false, nextMode: this.state };
    }
    return this._reply(lang, 'unclear');
  }

  /** Destination reached or station exited. */
  end(language = 'hi') {
    const lang = normLang(language);
    const train = this.selectedTrain;
    const reply = train && !train.dynamic ? say(lang, 'arrived', this._name(lang), train.destination) : say(lang, 'bye', 'Khabari');
    this._go(STATES.ENDED);
    return { reply, urgent: false, nextMode: this.state };
  }
}
