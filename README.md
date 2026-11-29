# Khabari

Indian railway platforms are loud, and the one announcement that matters is buried among dozens that don't. Khabari listens to the station PA for you, picks out *your* train, and tells you the platform, delay or change through your Bluetooth earphones, in your language. No typing, no staring at boards.

- **Platform watch:** say where you're going; hear only what concerns that train. Repeats stay silent, platform changes interrupt.
- **Journey watch:** next-station, platform-switch, off-route and two-stops-left alerts.
- **Street mode:** warns about the rising whine of an approaching EV that you might not hear over traffic or music.

Live: https://khabari-eight.vercel.app

## Run it

```bash
docker compose up --build
```

Open http://localhost:3000. No `.env` file and no API keys needed.

Without Docker (Node 20.19+):

```bash
npm ci && npm run build && node server.js
```

## Try it with zero keys

Open the **Demo** drawer at the bottom of the screen. It synthesises the sounds in the browser.

| Button | Without keys |
|---|---|
| Approaching EV, Traffic hum, New order | Works on-device. The EV warning fires; steady traffic hum doesn't trigger it. |
| In-train announcements | Parsed on-device. |
| Other train | Ignored on-device, as it should be. |
| Platform PA clips (countdown, platform change, Tamil) | Need the LLM to read the facts. You get the offline fallback: a spoken notice and the built-in train list. |
| Enter station, Play music | Work. Answering by voice needs speech-to-text. |

Keyless speech uses your browser's built-in voices, so quality and language coverage depend on your device. API routes that need a missing key answer `503` with `API key not set — running in local fallback mode`.

## Full voice mode

```bash
cp .env.example .env   # then put real keys in
docker compose up --build
```

Remove any line you don't have a key for; don't leave the placeholder. `node server.js` doesn't read `.env`, so export the variables or use `node --env-file=.env server.js`.

Microphone access needs `localhost` or HTTPS. To test on a phone, use the live link.

## Architecture

| Choice | Why |
|---|---|
| PWA (React + Vite + Tailwind) | Opens from a link, installs to the home screen, no app store. |
| Web Audio API | Clip detection and EV detection run on the phone: instant, and nothing is uploaded until something is worth hearing. |
| Deterministic state machine | Conversation flow and local replies are predictable, testable and work offline. |
| Sarvam (STT, TTS) | Built for Indian languages. Groq Whisper is the STT fallback. |
| Groq LLM with strict JSON schema | Fast extraction of train, platform and delay from noisy multilingual text. |
| Templated replies | The model extracts facts; it never writes what you hear. |
| Serverless handlers + `server.js` | The same `api/` files run on Vercel and in Docker. The server uses only Node built-ins. |

Audio is never stored. The train list and delivery orders are mock data.

## Layout

```
src/lib/    audio pipeline, state machine, controller
src/data/   mock trains
api/        stt, extract, tts
server.js   production server
```

`/api/*` has no auth or rate limiting. Add both before exposing a deployment that holds real keys.
