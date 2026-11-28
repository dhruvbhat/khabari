// src/lib/resolver.js — FSM turn that falls back to the pan-India resolver on a local miss.

/** Returns the FSM reply, or null if the turn became stale while resolving. */
export async function runUtterance(fsm, text, language, resolve, { isStale = () => false, onWait } = {}) {
  const lang = () => (typeof language === 'function' ? language() : language);
  const turn = fsm.handleUtterance(text, lang());
  if (!turn.resolve) return turn;

  onWait?.();
  let result = null;
  let failed = false;
  try {
    result = await resolve(turn.resolve, lang());
  } catch {
    failed = true;
  }
  if (isStale()) return null;
  // Resolver unreachable: use the on-device guess; the user still has to confirm it
  if (failed) return turn.fallback ? fsm.offer(turn.fallback, lang()) : fsm.rejectUtterance(lang());
  return fsm.applyResolution(result, turn.resolve, lang());
}
