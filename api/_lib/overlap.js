// api/_lib/overlap.js — deterministic guard: two distinct trains named in one clip

import { normalizeSpeed } from '../../src/lib/words.js';

const normalize = (s) => ` ${normalizeSpeed(s).toLowerCase().replace(/[\u200c\u200d]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;

// Sentences listing halts, skipped stations or a route name places, not other trains
const ROUTE_TALK = /थांब|रुक|ठहर|दरम्यान|के बीच|\b(stop|stops|halt|halts|between|skip|skipping|thambnar|thamnar|thambel|rukegi)\b|(^|\s)\S+ ते \S+|नில்|நிற்|ఆగ/i;

export function aliasesOf(train) {
  const a = train.aliases || [];
  const list = Array.isArray(a) ? a : Object.values(a).flat();
  return [train.name, train.number, ...list].filter(Boolean);
}

export function mentionedTrains(transcript, trains) {
  const text = String(transcript).split(/[.।!?]+/).filter((s) => !ROUTE_TALK.test(s)).map(normalize).join('|');
  // A resolved station or local trip has bare place names as aliases: leave it to the LLM
  return trains
    .filter((train) => !train.dynamic || train.number || train.kind === 'express' || !train.kind)
    .filter((train) => aliasesOf(train).some((alias) => text.includes(normalize(alias))));
}
