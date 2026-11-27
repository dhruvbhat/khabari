// api/tts.js — POST { text, language } -> { audioBase64, mimeType } (Sarvam Bulbul)
// On any error the client should fall back to speechSynthesis.

import { HttpError, postOnly, requireEnv, fetchJson, normalizeLang } from './_lib/http.js';

const MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
const SPEAKER = process.env.SARVAM_TTS_SPEAKER || 'priya';

export default postOnly(async (req) => {
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) throw new HttpError(400, 'text is required');
  if (text.length > 500) throw new HttpError(413, 'text too long');

  const language = normalizeLang(body.language) || 'hi';
  const data = await fetchJson('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'api-subscription-key': requireEnv('SARVAM_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      language_code: `${language === 'hinglish' ? 'hi' : language}-IN`,
      model: MODEL,
      speaker: SPEAKER,
      output_audio_codec: 'mp3',
    }),
  });

  const audioBase64 = data.audios?.[0];
  if (!audioBase64) throw new Error('Sarvam TTS returned no audio');
  return { audioBase64, mimeType: 'audio/mpeg' };
});
