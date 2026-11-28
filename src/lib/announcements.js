// src/lib/announcements.js
// On-device PA filtering: relevance gate before the LLM, and in-train station/platform parsing.

import { phoneticKey } from './fsm.js';
import { wordsOf } from './words.js';
import { say } from './phrases.js';

const GENERIC = new Set(['fast', 'slow', 'phast', 'express', 'train', 'local', 'naa', 'फास्ट', 'स्लो', 'साधारण', 'నా', 'mail', 'एक्सप्रेस', 'ఎక్స్‌ప్రెస్', 'எக்ஸ்பிரஸ்', 'விரைவு'].map((w) => phoneticKey(w)));

// Station-only part of a resolver alias ("Vandra slow local" -> "vandra")
const coreWords = (alias) => phoneticKey(alias).split(' ').filter((w) => !GENERIC.has(w)).join(' ');

// Whole words for Latin; other scripts may carry suffixes (चर्चगेटला)
function namesCore(text, alias) {
  const core = coreWords(alias);
  if (core.length < 3) return false;
  return ` ${text} `.includes(/^[a-z0-9 ]+$/.test(core) ? ` ${core} ` : ` ${core}`);
}

/** True when the transcript names the target's destination, name or number. */
export function mentionsTarget(transcript, train) {
  const text = phoneticKey(transcript);
  const aliases = [train.destination, train.number, ...Object.values(train.aliases).flat()].filter(Boolean);
  return aliases.some((alias) => {
    // Unlisted trains can have short names ("Sion", "Goa Express"): match the whole name
    if (train.dynamic) return namesCore(text, alias);
    const first = phoneticKey(alias).split(' ').find((w) => !GENERIC.has(w) && w.length >= 4);
    return first && text.includes(first);
  });
}

// Latin name -> Devanagari spellings. Includes off-route stations so they can be recognised.
const STATIONS = {
  Churchgate: ['चर्चगेट'], 'Marine Lines': ['मरीन लाइन्स'], 'Charni Road': ['चर्नी रोड'], 'Grant Road': ['ग्रांट रोड'],
  'Mumbai Central': ['मुंबई सेंट्रल'], Mahalaxmi: ['महालक्ष्मी'], 'Lower Parel': ['लोअर परेल'], 'Elphinstone Road': ['एलफिन्स्टन'],
  Dadar: ['दादर'], 'Matunga Road': ['माटुंगा'], Mahim: ['माहिम'], Bandra: ['बांद्रा', 'वांद्रे'], 'Khar Road': ['खार'],
  Santacruz: ['सांताक्रूज़', 'सांताक्रूझ'], 'Vile Parle': ['विले पार्ले'], Andheri: ['अंधेरी'], Jogeshwari: ['जोगेश्वरी'],
  'Ram Mandir': ['राम मंदिर'], Goregaon: ['गोरेगांव', 'गोरेगाव'], Aarey: ['आरे'], Malad: ['मालाड', 'मलाड'], Kandivali: ['कांदिवली'],
  Borivali: ['बोरीवली', 'बोरिवली'], 'Vasai Road': ['वसई'], Nallasopara: ['नालासोपारा'], Virar: ['विरार'],
  Kurla: ['कुर्ला'], Sion: ['सायन', 'शीव'], Ghatkopar: ['घाटकोपर'], Thane: ['ठाणे'], Kalyan: ['कल्याण'], Pune: ['पुणे'],
  CSMT: ['सीएसएमटी', 'सीएसटी'], Masjid: ['मस्जिद'], 'Sandhurst Road': ['सैंडहर्स्ट'], Byculla: ['भायखला'],
  Chinchpokli: ['चिंचपोकली'], 'Currey Road': ['करी रोड'], Parel: ['परेल'], Matunga: ['माटुंगा'], Vidyavihar: ['विद्याविहार'],
  Vikhroli: ['विक्रोळी', 'विक्रोली'], 'Kanjur Marg': ['कांजूर'], Bhandup: ['भांडुप'], Nahur: ['नाहूर'], Mulund: ['मुलुंड'],
  Kalwa: ['कळवा'], Mumbra: ['मुंब्रा'], Diva: ['दिवा'], Dombivli: ['डोंबिवली'], Thakurli: ['ठाकुर्ली'],
  Solapur: ['सोलापुर'], Secunderabad: ['सिकंदराबाद'], 'Nashik Road': ['नासिक', 'नाशिक'], Manmad: ['मनमाड'], Bhusaval: ['भुसावल'],
};

const NEXT_MARKER = /(next station|next stop|अगला स्टेशन|पुढील स्टेशन|पुढचे स्टेशन)[\s,:-]*/i;

/** Station named right after "next station", or null if none is recognised. */
export function findNextStation(transcript) {
  const match = NEXT_MARKER.exec(transcript);
  if (!match) return null;
  const after = transcript.slice(match.index + match[0].length).toLowerCase().normalize('NFC');
  return Object.entries(STATIONS).find(([name, local]) =>
    [name, ...local].some((s) => after.startsWith(s.toLowerCase().normalize('NFC'))))?.[0] ?? null;
}

const NUMBERS = [
  ['one', 'एक'], ['two', 'दो', 'दोन'], ['three', 'तीन'], ['four', 'चार'], ['five', 'पाँच', 'पांच', 'पाच'], ['six', 'छह', 'छः', 'सहा'],
  ['seven', 'सात'], ['eight', 'आठ'], ['nine', 'नौ', 'नऊ'], ['ten', 'दस', 'दहा'], ['eleven', 'ग्यारह', 'अकरा'], ['twelve', 'बारह', 'बारा'],
];
const NUMBER_OF = new Map(NUMBERS.flatMap((words, i) => [String(i + 1), ...words].map((w) => [w.normalize('NFC'), i + 1])));
const PLATFORM = /platform|प्ल[ेॅ]टफ़?ॉर्म|फलाट/i;

/** "platform four instead of nine" -> { platform: 4, oldPlatform: 9 }, else null. */
export function parsePlatformSwitch(transcript) {
  if (!PLATFORM.test(transcript)) return null;
  const words = wordsOf(transcript);
  const numberAt = (i) => NUMBER_OF.get(words[i]) ?? null;
  let oldPlatform = null;
  words.forEach((w, i) => {
    if (w === 'instead') oldPlatform ??= numberAt(i + 2) ?? numberAt(i + 4);
    if (w === 'बजाय') oldPlatform ??= numberAt(i - 2);
    if (w === 'ऐवजी') oldPlatform ??= numberAt(i - 1);
  });
  const platform = words.map((_, i) => numberAt(i)).find((n) => n && n !== oldPlatform);
  return platform ? { platform, oldPlatform } : null;
}

/** In-train speech: platform switch, off-route, two stops left, next stop is the destination. */
export function journeyDecision(text, train, language) {
  const { destination, stops } = train;
  const station = findNextStation(text);

  if (!station) {
    const change = mentionsTarget(text, train) && parsePlatformSwitch(text);
    if (!change) return { station, reply: null };
    return {
      station, urgent: true,
      reply: say(language, 'platformSwitch', destination, change.platform, change.oldPlatform),
      record: { platform: change.platform, status: 'platform_change' },
    };
  }

  const index = stops.indexOf(station);
  if (!stops.length) return { station, reply: null }; // unlisted train: no route to compare against
  if (index < 0) return { station, urgent: true, reply: say(language, 'offRoute', destination) };
  const remaining = stops.length - 1 - index;
  const reply = remaining === 0 ? say(language, 'nextStop', destination)
    : remaining === 2 ? say(language, 'stopsLeft', remaining, destination) : null;
  return { station, index, reply, chime: true };
}

const ARRIVING = /\b(is arriving|arriving (on|at)|has arrived)\b|आ रही है|आ चुकी|येत आहे|आली आहे|வருகிறது|వస్తోంది|వచ్చింది/i;

/** Is the watched train pulling in now (so "Chadh gaye?" should follow)? */
export function isArrival(transcript, result) {
  if (!result?.matchesTarget || result.status === 'cancelled' || result.status === 'departed') return false;
  const minutes = result.time?.match(/^(\d+)\s*min/i)?.[1];
  if (minutes !== undefined) return Number(minutes) <= 1;
  if (result.time) return false;
  return result.status === 'arriving' || ARRIVING.test(transcript.normalize('NFC'));
}
