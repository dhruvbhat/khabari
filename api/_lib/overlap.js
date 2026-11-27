// api/_lib/overlap.js — deterministic guard: two distinct trains named in one clip

const normalize = (s) => ` ${String(s).toLowerCase().normalize('NFC').replace(/[‌‍]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `;

export function aliasesOf(train) {
  const a = train.aliases || [];
  const list = Array.isArray(a) ? a : Object.values(a).flat();
  return [train.name, train.number, ...list].filter(Boolean);
}

export function mentionedTrains(transcript, trains) {
  const text = normalize(transcript);
  return trains.filter((train) => aliasesOf(train).some((alias) => text.includes(normalize(alias))));
}
