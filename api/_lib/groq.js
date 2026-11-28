// api/_lib/groq.js — one strict-JSON chat completion

import { requireEnv, fetchJson } from './http.js';

// llama-3.3-70b-versatile was shut down for free/developer tiers on 2026-08-16.
const MODEL = process.env.GROQ_LLM_MODEL || 'openai/gpt-oss-120b';

export async function groqJson(name, properties, system, payload) {
  const data = await fetchJson('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${requireEnv('GROQ_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      ...(MODEL.startsWith('openai/gpt-oss') && { reasoning_effort: 'low' }),
      response_format: {
        type: 'json_schema',
        json_schema: {
          name,
          strict: true,
          schema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
        },
      },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify(payload) },
      ],
    }),
  });
  return JSON.parse(data.choices[0].message.content);
}
