// api/stt.js — POST audio (raw body or JSON { audioBase64, mimeType, language }) -> { transcript, language }
// Sarvam primary, Groq Whisper fallback. Audio is never stored.

import { HttpError, postOnly, requireEnv, fetchJson, normalizeLang } from './_lib/http.js';

const SARVAM_MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v4';
const GROQ_MODEL = 'whisper-large-v3-turbo';
const MAX_BYTES = 4 * 1024 * 1024;
const EXTENSIONS = { webm: 'webm', ogg: 'ogg', wav: 'wav', mpeg: 'mp3', mp3: 'mp3', mp4: 'm4a', m4a: 'm4a', aac: 'aac', flac: 'flac' };

async function readStream(req) {
  if (req.readableEnded) return Buffer.alloc(0);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new HttpError(413, 'Audio too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readAudio(req) {
  const contentType = req.headers['content-type'] || '';
  let body = req.body;
  let buffer;
  let mimeType = contentType;
  let language = req.query?.language;

  if (contentType.includes('application/json')) {
    body = typeof body === 'string' ? JSON.parse(body) : body || JSON.parse((await readStream(req)).toString() || '{}');
    const raw = String(body.audioBase64 || body.audio || '');
    const dataUrl = raw.match(/^data:([^,]*?);base64,/);
    buffer = Buffer.from(dataUrl ? raw.slice(dataUrl[0].length) : raw, 'base64');
    mimeType = body.mimeType || dataUrl?.[1] || 'audio/webm';
    language = body.language || language;
  } else {
    buffer = Buffer.isBuffer(body) ? body : await readStream(req);
  }

  if (!buffer.length) throw new HttpError(400, 'No audio received');
  if (buffer.length > MAX_BYTES) throw new HttpError(413, 'Audio too large');

  // Strip codec params: providers reject 'audio/webm;codecs=opus'
  const type = mimeType.split(';')[0].trim() || 'audio/webm';
  const ext = EXTENSIONS[type.split('/')[1]?.replace('x-', '')] || 'webm';
  return { blob: new Blob([buffer], { type }), filename: `clip.${ext}`, language: normalizeLang(language) };
}

async function sarvam({ blob, filename, language }) {
  const key = requireEnv('SARVAM_API_KEY');
  const form = new FormData();
  form.append('file', blob, filename);
  form.append('model', SARVAM_MODEL);
  form.append('language_code', language && language !== 'hinglish' ? `${language}-IN` : 'unknown');
  const data = await fetchJson('https://api.sarvam.ai/speech-to-text', {
    method: 'POST',
    headers: { 'api-subscription-key': key },
    body: form,
  });
  return { transcript: (data.transcript || '').trim(), language: normalizeLang(data.language_code) || language || 'hi' };
}

async function groq({ blob, filename, language }) {
  const key = requireEnv('GROQ_API_KEY');
  const form = new FormData();
  form.append('file', blob, filename);
  form.append('model', GROQ_MODEL);
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  if (language && language !== 'hinglish') form.append('language', language);
  const data = await fetchJson('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: form,
  });
  return { transcript: (data.text || '').trim(), language: normalizeLang(data.language) || language || 'hi' };
}

export default postOnly(async (req) => {
  const audio = await readAudio(req);
  try {
    return await sarvam(audio);
  } catch (err) {
    console.error(`Sarvam STT failed, using Groq: ${err.message}`);
    return groq(audio);
  }
});
