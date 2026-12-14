// Live subtitles worker — created ONLY after the user taps
// «زیرنویس زنده». Importing this module is what pulls
// transformers.js from the CDN; the model itself is downloaded by
// pipeline() below and cached by the browser (transformers.js
// browser cache), never by the app service worker.
//
// Prototype choices (2026-12-12): whisper-base, q8, WASM device.
// Language/task come per request from the subtitle settings
// (2026-12-14): language 'auto' omits the option so Whisper
// detects it; task 'translate' outputs English (Whisper cannot
// translate into Persian). The q8 files are ~79 MB in total (encoder
// 23.2 MB + merged decoder 53.7 MB + tokenizer/config ~2.5 MB).
import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';

env.allowLocalModels = false;
env.useBrowserCache = true;

const MODEL_ID = 'onnx-community/whisper-base';
let transcriber = null;
let loading = null;
let busy = false;
let pending = null; // latest audio window only — stale captions are dropped

function post(msg, transfer) {
  self.postMessage(msg, transfer || []);
}

async function loadModel() {
  if (transcriber) { post({ type: 'ready' }); return; }
  if (loading) return loading;
  loading = (async () => {
    try {
      transcriber = await pipeline('automatic-speech-recognition', MODEL_ID, {
        device: 'wasm',
        dtype: 'q8',
        progress_callback: (p) => {
          if (!p) return;
          post({
            type: 'progress',
            status: p.status || '',
            file: p.file || '',
            loaded: typeof p.loaded === 'number' ? p.loaded : null,
            total: typeof p.total === 'number' ? p.total : null,
            progress: typeof p.progress === 'number' ? p.progress : null,
          });
        },
      });
      post({ type: 'ready' });
    } catch (e) {
      transcriber = null;
      post({ type: 'error', stage: 'load', message: String((e && e.message) || e || 'model load failed') });
    } finally {
      loading = null;
    }
  })();
  return loading;
}

async function transcribe(job) {
  if (!transcriber) {
    post({ type: 'error', stage: 'inference', id: job.id, message: 'model is not loaded' });
    return;
  }
  busy = true;
  const started = Date.now();
  try {
    const opts = {
      task: job.task === 'translate' ? 'translate' : 'transcribe',
      return_timestamps: false,
    };
    if (job.language && job.language !== 'auto') opts.language = job.language;
    const out = await transcriber(job.audio, opts);
    const text = out && typeof out.text === 'string' ? out.text.trim() : '';
    post({ type: 'result', id: job.id, text, ms: Date.now() - started });
  } catch (e) {
    post({
      type: 'error',
      stage: 'inference',
      id: job.id,
      message: String((e && e.message) || e || 'transcription failed'),
    });
  } finally {
    busy = false;
    if (pending) {
      const next = pending;
      pending = null;
      transcribe(next);
    }
  }
}

self.onmessage = (event) => {
  const msg = event.data || {};
  if (msg.type === 'load') {
    loadModel();
  } else if (msg.type === 'transcribe') {
    const job = { id: msg.id, audio: msg.audio, language: msg.language, task: msg.task };
    if (busy) pending = job; // replace, never queue stale windows
    else transcribe(job);
  }
};
