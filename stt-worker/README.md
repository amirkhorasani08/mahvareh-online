# os-stt — server speech recognition (test)

Cloudflare Worker on the owner's account: `https://os-stt.5s45ut8udt.workers.dev`

`POST /stt?mode=subtitle|translate&target=fa|en|zh|ar|ru[&lang=xx]`, body = 16 kHz mono 16-bit WAV (≤ 512 KB).
Returns `{text, translated, lang, ms, stt_ms, model, tr_model}`.

- STT: `@cf/openai/whisper-large-v3-turbo` (auto language, VAD), fallback `@cf/openai/whisper`.
- Translate: `@cf/meta/m2m100-1.2b` (empty `translated` on failure → the app uses its Google/MyMemory chain).
- CORS: `https://amirkhorasani08.github.io` + localhost/127.0.0.1 only. ~40 req/min per IP (per isolate, best effort).
- Deploy: `npx wrangler deploy` (Workers AI binding `AI`).

Client: `docs/app/app.js` "Server speech recognition" — default engine; `?stt=device` switches back to on-device Whisper.
`node stt-worker/playwright-check.mjs docs/app` — Playwright check with the worker stubbed (needs `playwright`).
