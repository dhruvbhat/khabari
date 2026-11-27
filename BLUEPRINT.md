# BLUEPRINT — Khabari (Scaler x Wispr Flow Hackathon)

## 1. Core Idea & Problem
- **Product:** Khabari (The Informer) — voice-only mobile web app (PWA) for Indian railway announcements & street EV safety via Bluetooth earphones.
- **Problem:** Indian railway loudspeaker announcements (2 crore+ daily passengers) echo under crowd noise in Hindi/English/local language only. Elderly/non-reading/migrant passengers (Lakshmi) and headphone commuters (Ravi) miss platform changes and delays. Cyclists with earphones also miss silent approaching EV bikes; EV riders need hands-free order acceptance.
- **Voice-First Rule:** Zero typing, zero keyboards, zero menus on the main screen. Auto-detect spoken language and reply in the same language.

## 2. Users & Languages
- **Ravi (30):** Mumbai local commuter & cyclist, Hinglish, earphones in, phone pocketed.
- **Lakshmi (64):** Long-distance passenger, Telugu-only, cannot read.
- **Arjun (25):** EV delivery rider, Hindi, hands on handlebars.
- **Supported Input/Output:** Hindi, Marathi, Telugu, English, Hinglish (regional accents).
- **Station Announcements:** Hindi, English, Marathi.

## 3. Exact Functional Spec (Submitted Prompt)
1. **Start:** Earphone button (Media Session API), full-screen tap, or station entry chimes -> asks "Kahan jaana hai?" (Returning user: "Roz wali Borivali fast?").
2. **Select:** User says "Borivali fast", "Naa train Telangana Express", or "Street mode". Match mock live train list (locals: destination + fast/slow; expresses: name/number). Missing fast/slow -> ask "Fast ya slow?".
3. **Confirm:** "Borivali fast. Sahi hai?" (Telugu: "Telangana Express. Sarena?"). Proceed only on yes (haan, ho, avunu, yes); else re-ask.
4. **Platform Mode:** Say "Theek hai, announcement aate hi bataunga." Play sample user media. Trigger clip on chime or sustained loud speech; stop on 1.5s loudness drop or 20s max. Transcribe finished clips only.
5. **Filter & Extract:** Skip LLM unless transcript is new and contains destination/train/number (drop hawkers/horns silently). Extract {train, destination, platform, time, delayMinutes, status, multipleTrainsDetected, confidence} strictly from the sentence naming the train (null if unheard).
6. **First Match:** Pause media, chime, within 3s speak "Borivali fast platform 3 par, do minute mein.", resume media.
7. **Repeats & Urgency:** Remember lastAnnouncedState. Identical facts or shorter countdown -> silent. Platform change, cancellation, or >=5 min delay jump -> vibrate, interrupt, speak twice: "Dhyan dijiye. Borivali fast ab platform 5 par."
8. **Journey Mode:** On arrival ask "Chadh gaye?". On yes or "Agla station", track stops. Speak only: 2 stops left ("Do station baad Borivali"), next stop ("Agla station Borivali"), arrival platform switch ("Borivali platform 4 par rukegi, 9 par nahi"), off-route ("Lagta hai yeh train Borivali nahi jaati, agle station par utar jaiye").
9. **Street Mode:** Cyclist -> on rising 1-4 kHz EV whine (on-device FFT, 5s cooldown, ignore steady traffic hum), pause media, vibrate, warn <1s: "Peeche se EV bike aa rahi hai." Rider -> read mock order aloud ("Andheri pickup, 2 km. Lena hai?") for voice "Haan"/"Nahi".
10. **Anytime Q&A (Button/tap overrides PA immediately):** "Kya bola?" (repeat last alert), "Kaun sa platform?" / "Kitni late?" / "Agli train?" (from PA else mock live list), "Train badlo" / "Street mode", "Band karo".
11. **End:** At destination or "Exit station", speak "Borivali fast ka destination Borivali aa gaya. Band ho raha hoon." and mute mic.

## 4. UI & Failure Rules
- **Replies:** Standard = 1 sentence (~12 words) naming train/hazard; urgent changes repeat twice.
- **Screen:** Wake Lock ON. Full-screen state-colored mic button (grey idle, blue listening, green watching, orange alert) + active trip/mode + large last-alert text. No keyboards or main menus.
- **Failures:**
  - Unclear input -> "Shor zyada hai, phir se boliye." After 2 fails -> "Borivali fast ya Borivali slow? Pehli ya doosri?"
  - Accents -> phonetic fuzzy match (Borivli, Tilangana, phast); ask on tie.
  - Overlapping PA (two trains) -> stay silent, wait for repeat. Never merge attributes.
  - Unclear platform -> "Borivali fast ka announcement hua, platform saaf nahi suna."
  - Missed/2x unclear -> read mock live list prefixed "List ke hisaab se" (check every 60s; PA overrides list).
  - Dead mic / offline / silence -> announce issue + action aloud.
- **Audio Rules:** noiseSuppression: false, echoCancellation: false, autoGainControl: false. Mute mic while TTS speaks (+350ms tail). Never store audio.

## 5. Accounts, Stack & Single-Repo Architecture
- **Ready Accounts:** Groq (GROQ_API_KEY), Sarvam AI (SARVAM_API_KEY), GitHub, Vercel, Claude Code, VS Code.
- **Stack (100% Free Deployment on Vercel):**
  - Frontend: React + Vite + Tailwind CSS + vite-plugin-pwa (Web Audio API, Media Session API, Wake Lock API).
  - Backend: Vercel Serverless Functions (/api/*.js Node.js) — zero separate server required.
  - STT: Sarvam AI (saarika:v2) primary; Groq (whisper-large-v3-turbo) fallback.
  - LLM: Groq (llama-3.3-70b-versatile) JSON mode.
  - TTS: Sarvam AI (bulbul:v2) primary; Web Speech API (speechSynthesis) offline fallback.
- **Mock Data (src/data/mockData.js):**
  - Trains (type, name, number, Latin/Devanagari/Telugu aliases, stops, platform, delay): Borivali Fast, Borivali Slow, Virar Fast, Churchgate Slow, Telangana Express (12723), Dakshin Express (12721).
  - Mock delivery orders: 3 Mumbai pickups (Andheri, Dadar, Bandra).
- **Collapsible Bottom Demo Drawer:**
  - Buttons: Enter station, Exit station, Play announcement (synthesized in-browser with PA chime + crowd noise in Hindi/English/Marathi: other train, 3x shrinking countdown, platform change, 2 overlapping trains, in-train next stop, in-train platform change, off-route stop) + Street triggers (Approaching EV whine, Steady traffic hum, New order).
  - Demo clips play aloud AND route directly into the listener pipeline (bypasses iOS Bluetooth HFP degradation).

## 6. Repo Structure & API Contracts
- api/stt.js — POST audio base64/blob -> returns { transcript, language }.
- api/extract.js — POST { transcript, targetTrain, mode, lastState, mockTrains } -> returns strict JSON { train, destination, platform, time, delayMinutes, status, multipleTrainsDetected, confidence, spokenReply, urgent, nextMode }.
- api/tts.js — POST { text, language } -> returns { audioBase64 } (Sarvam Bulbul MP3/WAV).
- src/lib/audioEngine.js — Edge chime/loudness gate, 1-4 kHz EV slope detector, half-duplex TTS mute, iOS audio unlock.
- src/lib/fsm.js — Deterministic state machine (IDLE, ONBOARDING, CONFIRMING, PLATFORM_WATCH, JOURNEY_WATCH, STREET_WATCH, ENDED) + fuzzy matcher + repeat suppression.
- src/lib/demoSynth.js — Web Audio synthesizer for chime, crowd noise, sample music, and rising EV whine.
- src/components/DemoDrawer.jsx — Collapsible bottom drawer.
- src/App.jsx — Full-screen voice-only passenger interface.
