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
