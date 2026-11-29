// Production server: static dist/ plus the same /api handlers Vercel runs.

import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import extract from './api/extract.js';
import stt from './api/stt.js';
import tts from './api/tts.js';

const PORT = process.env.PORT || 3000;
const DIST = resolve(import.meta.dirname, 'dist');
const MAX_BODY = 6 * 1024 * 1024; // 4 MB of audio, with room for base64
const ROUTES = { '/api/extract': extract, '/api/stt': stt, '/api/tts': tts };
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// The subset of Vercel's response helpers the handlers use
function shim(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(data));
    return res;
  };
  return res;
}

// JSON is parsed, anything else stays a Buffer (same as Vercel)
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk); // keep draining so the 413 reaches the client
  }
  if (size > MAX_BODY) throw Object.assign(new Error('Request body too large'), { status: 413 });
  const body = Buffer.concat(chunks);
  if (!req.headers['content-type']?.includes('application/json')) return body;
  try {
    return JSON.parse(body.toString() || '{}') ?? {};
  } catch {
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
}

const isFile = (path) => stat(path).then((s) => s.isFile(), () => false);

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).json({ error: 'Method not allowed' });

  let file = join(DIST, decodeURIComponent(pathname));
  if (!file.startsWith(DIST + sep) || !(await isFile(file))) {
    // A missing asset is a 404; any other path is the app
    if (pathname.startsWith('/assets/')) return res.status(404).json({ error: 'Not found' });
    file = join(DIST, 'index.html');
    if (!(await isFile(file))) return res.status(404).json({ error: 'dist/ not found, run npm run build' });
  }

  res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
  // Hashed assets never change; the shell and service worker must revalidate
  res.setHeader('Cache-Control', pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

const server = createServer(async (req, res) => {
  shim(res);
  try {
    const [pathname] = req.url.split('?');
    if (!pathname.startsWith('/api/')) return await serveStatic(req, res, pathname);
    const handler = ROUTES[pathname];
    if (!handler) return res.status(404).json({ error: 'Not found' });
    req.body = await readBody(req);
    await handler(req, res);
  } catch (err) {
    const status = err instanceof URIError ? 400 : err.status || 500;
    if (status === 500) console.error(err);
    if (!res.headersSent) res.status(status).json({ error: status === 500 ? 'Server error' : err.message });
  }
});

server.listen(PORT, () => {
  console.log(`Khabari on http://localhost:${PORT}`);
  if (!process.env.GROQ_API_KEY || !process.env.SARVAM_API_KEY) console.log('Missing API key(s): local fallback where needed');
});

// Node as PID 1 ignores these by default, which makes `docker stop` hang
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(0));
