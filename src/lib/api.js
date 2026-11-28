// src/lib/api.js — client for /api/stt and /api/extract (/api/tts lives in audioEngine)

async function post(url, options) {
  const res = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(12000), ...options });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

export const transcribe = (blob) => post('/api/stt', {
  headers: { 'Content-Type': blob.type || 'audio/webm' },
  body: blob,
});

export const extract = (payload) => post('/api/extract', {
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
});

export const resolveStation = (utterance, userLanguage) => extract({ action: 'resolve', utterance, userLanguage });
