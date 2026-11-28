// api/_lib/http.js — shared helpers (underscore folder: not exposed as a route)

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function postOnly(handler) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    try {
      return res.status(200).json(await handler(req));
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 502;
      console.error(err.message);
      return res.status(status).json({ error: status < 500 ? err.message : 'Upstream service failed' });
    }
  };
}

export function requireEnv(name) {
  const value = process.env[name];
  if (!value) throw new HttpError(500, `${name} is not set`);
  return value;
}

export async function fetchJson(url, options, timeoutMs = 8000) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) {
    throw new Error(`${new URL(url).host} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return res.json();
}

const LANGS = {
  hi: 'hi', hin: 'hi', hindi: 'hi',
  mr: 'mr', mar: 'mr', marathi: 'mr',
  te: 'te', tel: 'te', telugu: 'te',
  en: 'en', eng: 'en', english: 'en',
  ta: 'ta', tam: 'ta', tamil: 'ta',
  hinglish: 'hinglish',
};

// 'hi-IN' | 'hindi' | 'hi' -> 'hi'; unknown -> null
export function normalizeLang(value) {
  return LANGS[String(value || '').toLowerCase().split('-')[0]] || null;
}
