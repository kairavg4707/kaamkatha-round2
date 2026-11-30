# API and Integration Dependencies

## Required runtime path

The local Round 2 prototype starts in Demo Mode without external services. Browser speech or manual transcript fallback, browser speech synthesis or visible text fallback, the application service, SQLite, and Docker Compose are the required path.

## Gemini

GEMINI_API_KEY and GEMINI_MODEL are optional. Gemini may return a validated structured draft. It never writes directly to SQLite. When the key is missing or the request fails, the deterministic local parser remains active.

## ElevenLabs

ELEVENLABS_API_KEY is permitted only for a build-time prerecorded demonstration asset. It is never required for startup, browser speech input, or runtime text-to-speech.

The key must remain in process memory or an ignored local environment. It must never be committed, logged, embedded in browser code, or copied into the submission package.

## SMTP

SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, and SMTP_FROM are optional. Local support and feedback submissions show a local reference and explicitly state that no external email was sent.

## Status states

Settings reports browser recognition, speech synthesis voices, Gemini, ElevenLabs build-time status, and SMTP status. Missing optional integrations never block the dashboard or core workflow.

