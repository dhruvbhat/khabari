// src/lib/announcements.js
// On-device PA filtering: relevance gate before the LLM, and in-train station/platform parsing.

import { phoneticKey } from './fsm.js';
import { wordsOf } from './words.js';

const GENERIC = new Set(['fast', 'slow', 'phast', 'express', 'train', 'local', 'naa', 'फास्ट', 'स्लो', 'साधारण', 'నా', 'mail', 'एक्सप्रेस', 'ఎక్స్‌ప్రెస్', 'எக்ஸ்பிரஸ்', 'விரைவு'].map((w) => phoneticKey(w)));

/** True when the transcript names the target's destination, name or number. */
export function mentionsTarget(transcript, train) {
  const text = phoneticKey(transcript);
  const aliases = [train.destination, train.number, ...Object.values(train.aliases).flat()].filter(Boolean);
  return aliases.some((alias) => {
    // Unlisted trains can have short names ("Goa Express"): match the whole name too
    if (train.dynamic && text.includes(phoneticKey(alias))) return true;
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
