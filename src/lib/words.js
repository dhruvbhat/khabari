// src/lib/words.js
// Script-aware word matching (\b does not work for Devanagari/Telugu).

const YES = ['haan', 'han', 'ha', 'ho', 'hoy', 'yes', 'yeah', 'avunu', 'sare', 'theek', 'sahi', 'bilkul', 'correct', 'ok', 'okay',
  'हाँ', 'हां', 'हा', 'हो', 'होय', 'ठीक', 'सही', 'बिल्कुल', 'बरोबर', 'यस', 'అవును', 'ఔను', 'సరే', 'హా'];
const NO = ['nahi', 'nahin', 'na', 'naa', 'no', 'nope', 'galat', 'wrong', 'mat', 'reject', 'nako',
  'नहीं', 'नही', 'ना', 'गलत', 'मत', 'नाही', 'नको', 'चूक', 'కాదు', 'వద్దు', 'లేదు'];

export const wordsOf = (text) => String(text).toLowerCase().normalize('NFC')
  .replace(/\u200c|\u200d/g, '')
  .split(/[^\p{L}\p{M}\p{N}]+/u)
  .filter(Boolean);

export const wordCount = (text) => wordsOf(text).length;

export function hasWord(text, list) {
  const wanted = new Set(list.map((w) => w.normalize('NFC')));
  return wordsOf(text).some((w) => wanted.has(w));
}

export const isYes = (text) => hasWord(text, YES);
export const isNo = (text) => hasWord(text, NO);

// Marathi/Hindi speed words -> "fast"/"slow" (Latin) or फास्ट/स्लो (Devanagari).
// "जल्द" (soon) is deliberately not mapped: PAs say it all the time.
const speedWord = (words) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${words})(?![\\p{L}\\p{M}])`, 'giu');
const SPEEDS = [
  [speedWord('jalad|jalada'), 'fast'],
  [speedWord('जलद'), 'फास्ट'],
  [speedWord('dhimi|dheemi|dhimee|dhima|dheema|dhimya|sadhi|saadhi'), 'slow'],
  [speedWord('धीमी|धिमी|धीमा|धीम्या|साधी'), 'स्लो'],
];

export const normalizeSpeed = (text) => SPEEDS.reduce(
  (out, [re, to]) => out.replace(re, to),
  String(text).normalize('NFC'),
);

export const FAST = /fast|phast|फास्ट|फ़ास्ट|ఫాస్ట్|ஃபாஸ்ட்/i;
export const SLOW = /slow|sadharan|ordinary|स्लो|साधारण|స్లో|ஸ்லோ/i;

export function speedOf(text) {
  const t = normalizeSpeed(text || '');
  return FAST.test(t) ? 'fast' : SLOW.test(t) ? 'slow' : null;
}
