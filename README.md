# KaamKatha

## Your Work Deserves More Than Your Memory.

**Apni Awaaz. Apna Kaam. Apna Hisaab.**

KaamKatha is a voice-first work and payment assistant prototype for independent Indian service professionals. It turns a natural Hindi, Hinglish, or English description of a completed job into a reviewable customer, work, materials, labour, payment, balance, and reminder record.

This Round 2 prototype is prepared for **India Runs on Voice — Scaler × Wispr Flow**, under **Small Business / Livelihoods**. This is a solo submission by **Kairav Gauba**, BCA student at Symbiosis Institute of Computer Studies and Research (SICSR), Pune. This project does not claim endorsement by Scaler or Wispr Flow.

## Core workflow

**SPEAK → UNDERSTAND → REVIEW → CONFIRM → RECORD**

The Sharma ji demonstration uses material ₹250, labour ₹650, total ₹900, received ₹500, outstanding ₹400, and a Friday follow-up reminder. The server recalculates monetary values after confirmation; raw speech does not write directly to the database.

## Run locally

Install Docker Desktop or Docker Engine with Docker Compose, then run:

```bash
docker compose up
```

Open **http://localhost:8000**. The local demo is designed to start without a `.env` file or external API credentials.

## Demo access

- Email / demo ID: `demo@kaamkatha.local`
- Password: `KaamKathaDemo26!`

This is local demonstration authentication, not a production account. Demo data is for evaluation only.

## Browser requirements

Chrome or Edge is recommended for browser speech recognition. Microphone access requires browser permission and support from the current browser/device. If recognition is unavailable or permission is denied, use manual transcript entry or the prepared sample. Speech synthesis uses voices installed on the device.

## Optional integrations

Gemini, ElevenLabs build-time sample audio and SMTP are optional. The application must remain usable when they are not configured. A configured key alone does not prove that a provider is connected or active. See [`docs/API_DEPENDENCIES.md`](docs/API_DEPENDENCIES.md) for the current provider policy and limitations.

## Technical overview

- Frontend: React, Vite and TypeScript
- Backend: Node.js and Express
- Database: SQLite
- Speech: browser SpeechRecognition and SpeechSynthesis where supported
- Runtime: Dockerfile and Docker Compose

## Known limitations

This is a working hackathon prototype, not a completed commercial accounting platform. Speech accuracy varies by browser, microphone, background noise, language and accent. The local extraction fallback is deterministic and supports the demonstration workflow; it should not be described as general-purpose Hindi/Hinglish understanding. No payment gateway or tax-invoicing capability is provided. Local support/feedback does not claim external email delivery unless SMTP is configured and verified.

## Founder

**Kairav Gauba** — BCA Student, SICSR, Pune. The initial concept emerged through AI-assisted brainstorming with ChatGPT. The product workflows, calculations, user journey and implementation direction were developed through independent work, using AI-assisted tools where useful.

- GitHub: https://github.com/kairavg4707
- LinkedIn: https://www.linkedin.com/in/kairav-gauba-b72490205/
- SICSR: https://www.sicsr.ac.in/
- Existing main product website (separate from this Round 2 prototype): https://kaamkatha.online/

## Hackathon

**India Runs on Voice — Scaler × Wispr Flow**  
Theme: **Small Business / Livelihoods**  
Submission: **Solo prototype**

## License

No open-source license has been selected for this repository. Unless a license file is added by the owner, all rights are reserved by the copyright holder.
