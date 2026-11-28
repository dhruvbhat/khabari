// scripts/verify-all.mjs — offline checks. Groq is mocked: this tests our code, not model accuracy.
import extractHandler from '../api/extract.js';
import { KhabariFSM, STATES, matchTrain } from '../src/lib/fsm.js';
import { runUtterance } from '../src/lib/resolver.js';
import { mentionsTarget, journeyDecision, isArrival } from '../src/lib/announcements.js';
import { createWhineDetector } from '../src/lib/audioEngine.js';
import { speedOf } from '../src/lib/words.js';
import { findTrainById, MOCK_TRAINS } from '../src/data/mockData.js';

process.env.GROQ_API_KEY = 'test-dummy';

let llm = null; // next mocked Groq reply
let llmCalls = 0;
globalThis.fetch = async (url) => {
  if (!String(url).includes('api.groq.com')) throw new Error(`unexpected fetch ${url}`);
  llmCalls++;
  return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(llm) } }] }) };
};

async function api(body) {
  let status, json;
  const res = { setHeader() {}, status(s) { status = s; return this; }, json(j) { json = j; return this; } };
  await extractHandler({ method: 'POST', body }, res);
  if (status !== 200) throw new Error(`API ${status} ${json.error}`);
  return json;
}

const facts = (over = {}) => ({
  train: 'x', destination: null, platform: null, time: null, delayMinutes: null, status: null,
  multipleTrainsDetected: false, matchesTarget: true, confidence: 0.9, ...over,
});

const pa = (transcript, id, { lang = 'hi', last = null, mock = {}, train } = {}) => {
  llm = facts(mock);
  return api({
    transcript, targetTrain: train?.id ?? id, userLanguage: lang, lastState: last,
    mockTrains: train ? [...MOCK_TRAINS, train] : MOCK_TRAINS,
  });
};

const results = [];
function check(group, name, ok) { results.push({ group, name, ok: !!ok }); }
async function group(name, fn) {
  try { await fn((label, ok) => check(name, label, ok)); }
  catch (err) { check(name, `threw: ${err.message}`, false); }
}

await group('Churchgate Fast PA', async (t) => {
  const target = findTrainById('churchgate_fast');
  const mr = 'प्रवाशांनी कृपया लक्ष द्या. फलाट क्रमांक चार वर येणारी लोकल चर्चगेट जलद लोकल आहे. ही गाडी बोरीवली ते अंधेरी, वांद्रे, दादर, मुंबई सेंट्रल दरम्यान इतर स्थानकांवर थांबणार नाही.';
  const hi = 'यात्रीगण ध्यान दें। प्लेटफॉर्म चार पर आ रही चर्चगेट फास्ट लोकल है। यह गाड़ी बोरीवली, अंधेरी, बांद्रा, दादर, मुंबई सेंट्रल पर रुकेगी।';
  for (const [label, text, lang] of [['Marathi', mr, 'mr'], ['Hindi', hi, 'hi']]) {
    const r = await pa(text, target.id, { lang, mock: { platform: 4, status: 'arriving' } });
    t(`${label}: relevant`, mentionsTarget(text, target));
    t(`${label}: no false overlap`, !r.multipleTrainsDetected && r.spokenReply?.includes('4'));
    t(`${label}: arrival -> Chadh gaye`, isArrival(text, r));
  }
  const skip = await pa('Churchgate fast local. Borivali fast ke beech Andheri nahi rukegi.', target.id, { mock: { platform: 4 } });
  t('skip clause naming another service ignored', !skip.multipleTrainsDetected);
  t('जलद/धीमी/साधी/jalad mapping', speedOf('जलद') === 'fast' && speedOf('jalad') === 'fast' && ['धीमी', 'साधी', 'dhimi'].every((w) => speedOf(w) === 'slow'));
  t('"जल्द" (soon) is not fast', speedOf('गाड़ी जल्द आएगी') === null);
  for (const [q, id] of [['चर्चगेट जलद', 'churchgate_fast'], ['CSMT fast', 'csmt_fast'], ['सीएसएमटी धीमी', 'csmt_slow'], ['cst slow', 'csmt_slow'], ['Borivali jalad', 'borivali_fast'], ['Borivli phast', 'borivali_fast']]) {
    t(`local match ${q}`, matchTrain(q)?.train.id === id && matchTrain(q).score >= 0.8);
  }
});

const RES = {
  Vandra: { kind: 'local', canonicalName: 'Bandra', stationCode: 'BA', aliases: ['Bandra', 'बांद्रा', 'वांद्रे', 'Vandre'], detectedLanguage: 'mr' },
  Sayan: { kind: 'local', canonicalName: 'Sion', stationCode: 'SIN', aliases: ['Sion', 'सायन', 'शीव'], needsFastSlow: true },
  Bengaluru: { kind: 'station', canonicalName: 'Bengaluru', stationCode: 'SBC', aliases: ['Bangalore', 'बेंगलुरु', 'ಬೆಂಗಳೂರು'] },
  Bhatkal: { kind: 'station', canonicalName: 'Bhatkal', stationCode: 'BTJL', aliases: ['भटकल', 'ಭಟ್ಕಳ'] },
  Nagpur: { kind: 'station', canonicalName: 'Nagpur', stationCode: 'NGP', aliases: ['नागपुर', 'नागपूर'] },
};
const viaApi = async (utterance) => {
  const key = Object.keys(RES).find((k) => utterance.includes(k));
  llm = { recognized: !!key, kind: null, canonicalName: null, stationCode: null, trainNumber: null, subtype: null, aliases: [], needsFastSlow: false, detectedLanguage: null, ...RES[key] };
  return api({ action: 'resolve', utterance });
};
const fresh = () => { const f = new KhabariFSM(); f.state = STATES.ONBOARDING; return f; };

await group('Dynamic resolver (mocked)', async (t) => {
  const contract = await viaApi('Vandra slow');
  t('contract keys', ['recognized', 'kind', 'canonicalName', 'stationCode', 'trainNumber', 'subtype', 'aliases', 'needsFastSlow', 'detectedLanguage'].every((k) => k in contract));
  t('original utterance in aliases', contract.aliases.includes('Vandra slow'));

  let f = fresh();
  let r = await runUtterance(f, 'Vandra slow', 'mr', viaApi);
  t('Vandra slow -> Marathi confirm', f.state === STATES.CONFIRMING && f.selectedTrain.name === 'Bandra Slow' && r.reply.includes('बरोबर'));
  await runUtterance(f, 'हो', 'mr', viaApi);
  t('yes -> watching dynamic trip', f.state === STATES.PLATFORM_WATCH && f.selectedTrain.dynamic);
  const text = 'वांद्रे धीमी लोकल फलाट क्रमांक एक वर येत आहे.';
  const reply = await pa(text, null, { lang: 'mr', train: f.selectedTrain, mock: { platform: 1 } });
  t('PA matched via returned alias', mentionsTarget(text, f.selectedTrain) && reply.spokenReply?.includes('प्लॅटफॉर्म 1'));

  f = fresh();
  r = await runUtterance(f, 'Sayan', 'hi', viaApi);
  t('Sayan -> asks fast/slow', r.reply === 'Fast ya slow?');
  await runUtterance(f, 'जलद', 'hi', viaApi);
  t('जलद -> Sion Fast', f.selectedTrain?.name === 'Sion Fast');

  for (const name of ['Bengaluru', 'Bhatkal', 'Nagpur']) {
    f = fresh();
    r = await runUtterance(f, name, 'hi', viaApi);
    t(`${name} tracked`, f.selectedTrain?.destination === name && r.reply.includes('Sahi hai'));
  }
  f = fresh();
  const before = llmCalls;
  r = await runUtterance(f, 'CSMT', 'hi', viaApi);
  await runUtterance(f, 'fast', 'hi', viaApi);
  t('CSMT -> fast/slow -> CSMT Fast, no LLM', r.reply === 'Fast ya slow?' && f.selectedTrain?.id === 'csmt_fast' && llmCalls === before);
  for (const [q, id] of [['Chennai Express', 'chennai_express'], ['12723', 'telangana_express']]) {
    f = fresh();
    await runUtterance(f, q, 'en', viaApi);
    t(`${q} stays local`, f.selectedTrain?.id === id && llmCalls === before);
  }
  f = fresh();
  r = await runUtterance(f, 'kuch bhi bakwas', 'hi', viaApi);
  t('unrecognized -> too noisy', r.reply.startsWith('Shor') && !f.selectedTrain);
  f = fresh();
  r = await runUtterance(f, 'Goa Express', 'hi', async () => { throw new Error('offline'); });
  t('resolver down -> on-device fallback', f.selectedTrain?.name === 'Goa Express');
  f = fresh();
  r = await runUtterance(f, 'Bhatkal', 'hi', viaApi, { isStale: () => true });
  t('stale result dropped', r === null && !f.selectedTrain);
});

await group('Borivali Fast PA', async (t) => {
  const id = 'borivali_fast';
  const say = 'बोरीवली फास्ट लोकल प्लेटफॉर्म नंबर दो पर आएगी।';
  const first = await pa(say, id, { mock: { platform: 2, time: '5 min' } });
  t('first countdown spoken', first.spokenReply?.includes('5 मिनट'));
  const last = { platform: 2, status: null, delayMinutes: null, time: '5 min' };
  const shorter = await pa(say, id, { last, mock: { platform: 2, time: '3 min' } });
  const one = await pa(say, id, { last, mock: { platform: 2, time: '1 min' } });
  t('shrinking countdown silent', shorter.spokenReply === null && one.spokenReply === null);
  t('arrival only at 1 min', !isArrival(say, shorter) && isArrival(say, one));
  const moved = await pa('बोरीवली फास्ट लोकल अब प्लेटफॉर्म पाँच पर आएगी।', id, { last, mock: { platform: 5 } });
  t('platform change urgent', moved.urgent && moved.spokenReply.includes('5'));
  llmCalls = 0;
  const two = await pa('बोरीवली फास्ट लोकल प्लेटफॉर्म दो पर आ रही है। Virar fast local is arriving on platform four.', id);
  t('true 2-train overlap silent', two.multipleTrainsDetected && two.spokenReply === null && llmCalls === 0);
});

await group('Tamil PA -> Marathi', async (t) => {
  const text = 'வண்டி எண் 12163 சென்னை எக்ஸ்பிரஸ் நடைமேடை எண் மூன்றுக்கு வருகிறது.';
  const r = await pa(text, 'chennai_express', { lang: 'mr', mock: { platform: 3, status: 'arriving' } });
  t('relevant', mentionsTarget(text, findTrainById('chennai_express')));
  t('Marathi reply', r.spokenReply?.includes('चेन्नई एक्सप्रेस प्लॅटफॉर्म 3 वर'));
  t('arrival', isArrival(text, r));
});

await group('In-train', async (t) => {
  const train = findTrainById('borivali_fast');
  const virar = findTrainById('virar_fast');
  t('next stop is destination', journeyDecision('Next station, Borivali.', virar, 'en').index === 5);
  t('two stops left spoken', journeyDecision('अगला स्टेशन कांदिवली।', { ...train, stops: ['Kandivali', 'x', 'Borivali'] }, 'hi').reply?.includes('Do station baad'));
  t('next stop silent mid-route', journeyDecision('Next station, Andheri.', train, 'en').reply === null);
  const sw = journeyDecision('At Borivali, this train will halt on platform number four instead of nine.', train, 'en');
  t('platform switch', sw.urgent && sw.reply === 'At Borivali, platform 4, not 9.');
  const off = journeyDecision('अगला स्टेशन कुर्ला।', train, 'hi');
  t('off-route', off.urgent && off.reply.includes('utar'));
});

await group('Street mode', async (t) => {
  const binHz = 48000 / 4096;
  const run = (hzAt) => {
    const detector = createWhineDetector();
    let hits = 0;
    for (let now = 0; now <= 3000; now += 50) {
      const spectrum = new Float32Array(2048).fill(-100);
      spectrum[Math.round(hzAt(now) / binHz)] = -30;
      if (detector.push(spectrum, binHz, now)) hits++;
    }
    return hits;
  };
  t('rising EV whine fires once', run((ms) => 1100 + ms * 0.8) === 1);
  t('steady hum silent', run(() => 1500) === 0);
  const f = new KhabariFSM();
  f.enterStreet('hi');
  t('EV alert', f.handleEvAlert('hi')?.urgent);
  t('order read', f.handleNewOrder(0, 'hi').reply.includes('Lena hai'));
  t('order accepted', f.handleUtterance('haan', 'hi').reply.includes('accept'));
});

const width = Math.max(...results.map((r) => r.group.length));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.group.padEnd(width)}  ${r.name}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exitCode = failed ? 1 : 0;
